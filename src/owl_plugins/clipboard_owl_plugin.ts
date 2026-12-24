import { signal, usePlugin } from "@odoo/owl";
import { ClipboardHandler } from "../clipboard_handlers/abstract_clipboard_handler";
import { CellClipboardHandler } from "../clipboard_handlers/cell_clipboard";
import { isCoreCommand } from "../command_registry";
import { convertImageToPng } from "../components/helpers/convert_image_to_png";
import { cellStyleToCss, cssPropertiesToCss } from "../components/helpers/css";
import { SELECTION_BORDER_COLOR } from "../constants";
import {
  applyClipboardHandlersPaste,
  expandHandlerData,
  getClipboardDataPositions,
  getPasteTargetFromHandlers,
  selectPastedZone,
} from "../helpers/clipboard/clipboard_helpers";
import { getMaxFigureSize } from "../helpers/figures/figure/figure";
import { UuidGenerator } from "../helpers/uuid";
import { isZoneValid } from "../helpers/zones";
import { getCurrentVersion } from "../migrations/data";
import { clipboardHandlersRegistries } from "../registries/clipboard_handlers_registries";
import { _t } from "../translation";
import {
  ClipboardCopyOptions,
  ClipboardData,
  ClipboardMIMEType,
  ClipboardOptions,
  CompactCellHandlerData,
  MinimalClipboardData,
  OSClipboardContent,
  SpreadsheetClipboardData,
} from "../types/clipboard";
import { Command, CommandResult, DispatchResult } from "../types/commands";
import { ClipboardCell, Dimension, HeaderIndex, UID, Zone } from "../types/misc";
import { GridRenderingContext } from "../types/rendering";
import { xmlEscape } from "../xlsx/helpers/xml_helpers";
import { NotificationPlugin } from "./notification_owl_plugin";
import { OwlPluginWithModel } from "./owl_plugin_with_model";

export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

interface InsertDeleteCellsTargets {
  cut: Zone[];
  paste: Zone[];
}

/**
 * Clipboard Plugin
 *
 * This clipboard manages all cut/copy/paste interactions internal to the
 * application, and with the OS clipboard as well.
 */
export class ClipboardPlugin extends OwlPluginWithModel {
  private status = signal<"visible" | "invisible">("invisible");
  private originSheetId = signal<UID | undefined>(undefined);
  private copiedData = signal<MinimalClipboardData | undefined>(undefined);
  private _isCutOperation = signal<boolean>(false);
  private clipboardId = UuidGenerator.uuidv4();

  private notificationPlugin = usePlugin(NotificationPlugin);

  get renderingLayers() {
    return ["Clipboard"] as const;
  }

  // ---------------------------------------------------------------------------
  // Command Handling
  // ---------------------------------------------------------------------------

  isCommandValid(cmd: Command): DispatchResult {
    return new DispatchResult(this.getCommandResult(cmd));
  }

  canPasteChartsOrUniqueZone(targetFigureId: UID): boolean {
    const pastedFigures = this.copiedData()?.figureIds;
    const pastingCharts =
      pastedFigures &&
      pastedFigures.every((figureId) => {
        const figureSheetId = this.model().getters.getFigureSheetId(figureId);
        return (
          !!figureSheetId &&
          this.model().getters.getFigure(figureSheetId, figureId)?.tag === "chart"
        );
      });
    const pastingUniqueZone = !pastedFigures && this.copiedData()?.zones?.length === 1;
    const sheetStillExists = !!this.model().getters.tryGetSheet(this.copiedData()?.sheetId ?? "");
    return (
      (pastingCharts && !pastedFigures?.includes(targetFigureId)) ||
      (pastingUniqueZone && sheetStillExists && !this._isCutOperation())
    );
  }

  private getPasteTargetFigureId(): UID | undefined {
    const selectedFigures = this.model().getters.getSelectedFigureIds();
    if (selectedFigures.length !== 1) {
      return undefined;
    }
    const targetFigureId = selectedFigures[0];
    const targetFigure = this.model().getters.getFigure(
      this.model().getters.getActiveSheetId(),
      targetFigureId
    );
    if (
      (targetFigure?.tag === "carousel" || targetFigure?.tag === "chart") &&
      this.canPasteChartsOrUniqueZone(targetFigureId)
    ) {
      return targetFigureId;
    }
    return undefined;
  }

  private getCommandResult(cmd: Command): CommandResult {
    switch (cmd.type) {
      case "CUT":
        const zones = this.model().getters.getSelectedZones();
        return this.isCutAllowedOn(zones);
      case "PASTE_FROM_OS_CLIPBOARD": {
        if (
          !cmd.clipboardContent.text &&
          !cmd.clipboardContent.data &&
          !cmd.clipboardContent.imageData
        ) {
          return CommandResult.EmptyClipboard;
        }
        const copiedData = this.convertTextToClipboardData(cmd.clipboardContent.text ?? "");
        const pasteOption = cmd.pasteOption;
        return this.isPasteAllowed(cmd.target, copiedData, { pasteOption, isCutOperation: false });
      }
      case "PASTE": {
        const copiedData = this.copiedData();
        if (!copiedData) {
          return CommandResult.EmptyClipboard;
        }
        const pasteOption = cmd.pasteOption;
        return this.isPasteAllowed(cmd.target, copiedData, {
          pasteOption,
          isCutOperation: this._isCutOperation(),
          targetFigureId: this.getPasteTargetFigureId(),
        });
      }
      case "COPY_PASTE_CELLS_ABOVE": {
        const zones = this.model().getters.getSelectedZones();
        if (zones.length > 1 || (zones[0].top === 0 && zones[0].bottom === 0)) {
          return CommandResult.InvalidCopyPasteSelection;
        }
        const zone = this.model().getters.getSelectedZone();
        const copiedData = this.getCopiedDataAbove(zone);
        return this.isPasteAllowed(zones, copiedData, {
          isCutOperation: false,
        });
      }
      case "COPY_PASTE_CELLS_ON_LEFT": {
        const zones = this.model().getters.getSelectedZones();
        if (zones.length > 1 || (zones[0].left === 0 && zones[0].right === 0)) {
          return CommandResult.InvalidCopyPasteSelection;
        }
        const zone = this.model().getters.getSelectedZone();
        const copiedData = this.getCopiedDataOnLeft(zone);
        return this.isPasteAllowed(zones, copiedData, {
          isCutOperation: false,
        });
      }
      case "COPY_PASTE_CELLS_ON_ZONE": {
        const zones = this.model().getters.getSelectedZones();
        if (zones.length > 1) {
          return CommandResult.InvalidCopyPasteSelection;
        }
        const zone = this.model().getters.getSelectedZone();
        const copiedData = this.getCopiedDataOnLeft(zone);
        return this.isPasteAllowed(zones, copiedData, {
          isCutOperation: false,
        });
      }
      case "INSERT_CELL": {
        const { cut, paste } = this.getInsertCellsTargets(cmd.zone, cmd.shiftDimension);
        const copiedData = this.copy(cut, "shiftCells");
        return this.isPasteAllowed(paste, copiedData, { isCutOperation: true });
      }
      case "DELETE_CELL": {
        const { cut, paste } = this.getDeleteCellsTargets(cmd.zone, cmd.shiftDimension);
        const copiedData = this.copy(cut, "shiftCells");
        return this.isPasteAllowed(paste, copiedData, { isCutOperation: true });
      }
    }
    return CommandResult.Success;
  }

  handle(cmd: Command) {
    if (!this.isCommandValid(cmd).isSuccessful) {
      return;
    }
    switch (cmd.type) {
      case "COPY":
      case "CUT":
        const zones = this.model().getters.getSelectedZones();
        this.status.set("visible");
        this.originSheetId.set(this.model().getters.getActiveSheetId());
        this._isCutOperation.set(cmd.type === "CUT");
        this.copiedData.set(this.copy(zones));
        break;
      case "PASTE_FROM_OS_CLIPBOARD": {
        this._isCutOperation.set(false);

        let contentToPaste = cmd.clipboardContent;

        // Only paste the spreadsheet data in the clipboard if the versions match
        if (contentToPaste.data?.version !== getCurrentVersion()) {
          contentToPaste = { ...contentToPaste };
          delete contentToPaste.data;
        }

        // TODO: support multiple image import
        if (contentToPaste.imageData) {
          const sheetId = this.model().getters.getActiveSheetId();
          const figureId = UuidGenerator.uuidv4();
          const definition = contentToPaste.imageData;

          const size = getMaxFigureSize(definition.size);
          this.model().dispatch("CREATE_IMAGE", {
            definition,
            size,
            col: cmd.target[0].left,
            row: cmd.target[0].top,
            offset: { x: 0, y: 0 },
            sheetId,
            figureId,
          });
        }
        if (contentToPaste.data) {
          this.copiedData.set(contentToPaste.data);
        } else {
          this.copiedData.set(this.convertTextToClipboardData(contentToPaste.text ?? ""));
        }
        const pasteOption = cmd.pasteOption;
        const targetFigureId = this.getPasteTargetFigureId();
        this.paste(cmd.target, this.copiedData(), {
          pasteOption,
          selectTarget: !targetFigureId,
          isCutOperation: false,
          targetFigureId,
        });
        this.status.set("invisible");
        this.copiedData.set(undefined);
        break;
      }
      case "PASTE": {
        const pasteOption = cmd.pasteOption;
        const targetFigureId = this.getPasteTargetFigureId();
        this.paste(cmd.target, this.copiedData(), {
          pasteOption,
          selectTarget: !targetFigureId,
          isCutOperation: this._isCutOperation(),
          targetFigureId,
        });
        this.status.set("invisible");
        if (this._isCutOperation()) {
          this.copiedData.set(undefined);
          this._isCutOperation.set(false);
        }
        break;
      }
      case "COPY_PASTE_CELLS_ABOVE":
        {
          const zone = this.model().getters.getSelectedZone();
          this.originSheetId.set(this.model().getters.getActiveSheetId());
          const copiedData = this.getCopiedDataAbove(zone);
          this.paste([zone], copiedData, {
            isCutOperation: false,
            selectTarget: true,
          });
        }
        break;
      case "COPY_PASTE_CELLS_ON_LEFT":
        {
          const zone = this.model().getters.getSelectedZone();
          this.originSheetId.set(this.model().getters.getActiveSheetId());
          const copiedData = this.getCopiedDataOnLeft(zone);
          this.paste([zone], copiedData, {
            isCutOperation: false,
            selectTarget: true,
          });
        }
        break;
      case "COPY_PASTE_CELLS_ON_ZONE":
        {
          const zone = this.model().getters.getSelectedZone();
          this.originSheetId.set(this.model().getters.getActiveSheetId());
          const copiedData = this.getCopiedDataAboveOnLeft(zone);
          this.paste([zone], copiedData, {
            isCutOperation: false,
            selectTarget: true,
          });
        }
        break;
      case "DELETE_CELL": {
        const { cut, paste } = this.getDeleteCellsTargets(cmd.zone, cmd.shiftDimension);
        if (!isZoneValid(cut[0])) {
          this.model().dispatch("CLEAR_CELLS", {
            target: [cmd.zone],
            sheetId: this.model().getters.getActiveSheetId(),
          });
          break;
        }
        const copiedData = this.copy(cut, "shiftCells");
        this.paste(paste, copiedData, { isCutOperation: true });
        break;
      }
      case "INSERT_CELL": {
        const { cut, paste } = this.getInsertCellsTargets(cmd.zone, cmd.shiftDimension);
        const copiedData = this.copy(cut, "shiftCells");
        this.paste(paste, copiedData, { isCutOperation: true });
        break;
      }
      case "ADD_COLUMNS_ROWS": {
        this.status.set("invisible");

        // If we add a col/row inside or before the cut area, we invalidate the clipboard
        if (!this._isCutOperation() || cmd.sheetId !== this.copiedData()?.sheetId) {
          return;
        }
        const isClipboardDirty = this.isColRowDirtyingClipboard(
          cmd.position === "before" ? cmd.base : cmd.base + 1,
          cmd.dimension
        );
        if (isClipboardDirty) {
          this.copiedData.set(undefined);
        }
        break;
      }
      case "REMOVE_COLUMNS_ROWS": {
        this.status.set("invisible");

        // If we remove a col/row inside or before the cut area, we invalidate the clipboard
        if (!this._isCutOperation() || cmd.sheetId !== this.copiedData()?.sheetId) {
          return;
        }
        for (const el of cmd.elements) {
          const isClipboardDirty = this.isColRowDirtyingClipboard(el, cmd.dimension);
          if (isClipboardDirty) {
            this.copiedData.set(undefined);
            break;
          }
        }
        this.status.set("invisible");
        break;
      }
      case "REPEAT_PASTE": {
        const targetFigureId = this.getPasteTargetFigureId();
        this.paste(cmd.target, this.copiedData(), {
          isCutOperation: false,
          pasteOption: cmd.pasteOption,
          selectTarget: !targetFigureId,
          targetFigureId,
        });
        break;
      }
      case "DELETE_SHEET":
        if (!this._isCutOperation()) {
          return;
        }
        if (this.originSheetId() === cmd.sheetId) {
          this.copiedData.set(undefined);
          this.status.set("invisible");
        }
        break;
      default:
        if (isCoreCommand(cmd)) {
          this.status.set("invisible");
        }
    }
  }

  clearClipboardHighlight() {
    this.status.set("invisible");
  }

  private getCopiedDataAbove(zone: Zone) {
    const multipleRowsInSelection = zone.top !== zone.bottom;
    const copyTarget = {
      ...zone,
      bottom: multipleRowsInSelection ? zone.top : zone.top - 1,
      top: multipleRowsInSelection ? zone.top : zone.top - 1,
    };
    return this.copy([copyTarget]);
  }

  private getCopiedDataOnLeft(zone: Zone) {
    const multipleColsInSelection = zone.left !== zone.right;
    const copyTarget = {
      ...zone,
      right: multipleColsInSelection ? zone.left : zone.left - 1,
      left: multipleColsInSelection ? zone.left : zone.left - 1,
    };
    return this.copy([copyTarget]);
  }

  private getCopiedDataAboveOnLeft(zone: Zone) {
    const copyTarget = {
      ...zone,
      right: zone.left,
      bottom: zone.top,
    };
    return this.copy([copyTarget]);
  }

  private convertTextToClipboardData(clipboardData: string): MinimalClipboardData {
    const handlers = this.selectClipboardHandlers({ figureId: true }).concat(
      this.selectClipboardHandlers({})
    );
    const copiedData: MinimalClipboardData = {
      sheetId: "",
      zones: [{ left: 0, right: 0, top: 0, bottom: 0 }],
    };
    for (const { handlerName, handler } of handlers) {
      const data = handler.convertTextToClipboardData(clipboardData);
      copiedData[handlerName] = data;
      const minimalKeys = ["figureId"];
      for (const key of minimalKeys) {
        if (data && key in data) {
          copiedData[key] = data[key];
        }
      }
    }
    return copiedData;
  }

  private selectClipboardHandlers(data: {}): {
    handlerName: string;
    handler: ClipboardHandler<any>;
  }[] {
    if ("figureIds" in data) {
      return clipboardHandlersRegistries.figureHandlers.getKeys().map((handlerName) => {
        const Handler = clipboardHandlersRegistries.figureHandlers.get(handlerName);
        return { handlerName, handler: new Handler(this.model().getters, this.model().dispatch) };
      });
    }
    const sheetEntries = clipboardHandlersRegistries.sheetHandlers.getKeys().map((handlerName) => {
      const Handler = clipboardHandlersRegistries.sheetHandlers.get(handlerName);
      return { handlerName, handler: new Handler(this.model().getters, this.model().dispatch) };
    });
    const cellEntries = clipboardHandlersRegistries.cellHandlers.getKeys().map((handlerName) => {
      const Handler = clipboardHandlersRegistries.cellHandlers.get(handlerName);
      return { handlerName, handler: new Handler(this.model().getters, this.model().dispatch) };
    });
    const rangeEntries = clipboardHandlersRegistries.rangeHandlers.getKeys().map((handlerName) => {
      const Handler = clipboardHandlersRegistries.rangeHandlers.get(handlerName);
      return { handlerName, handler: new Handler(this.model().getters, this.model().dispatch) };
    });
    return [...sheetEntries, ...cellEntries, ...rangeEntries];
  }

  private isCutAllowedOn(zones: Zone[]) {
    const clipboardData = this.getClipboardData(zones);
    for (const { handler } of this.selectClipboardHandlers(clipboardData)) {
      const result = handler.isCutAllowed(clipboardData);
      if (result !== CommandResult.Success) {
        return result;
      }
    }
    return CommandResult.Success;
  }

  private isPasteAllowed(target: Zone[], copiedData: {}, options: ClipboardOptions) {
    const handlers = this.selectClipboardHandlers(copiedData);
    for (const { handlerName, handler } of handlers) {
      const handlerData = (copiedData as MinimalClipboardData)[handlerName];
      if (!handlerData) {
        continue;
      }
      const expandedData = handler.expand(handlerData);
      const result = handler.isPasteAllowed(
        this.model().getters.getActiveSheetId(),
        target,
        expandedData,
        {
          ...options,
        }
      );
      if (result !== CommandResult.Success) {
        return result;
      }
    }
    return CommandResult.Success;
  }

  private isColRowDirtyingClipboard(position: HeaderIndex, dimension: Dimension): boolean {
    const copiedData = this.copiedData();
    if (!copiedData || !copiedData?.zones) {
      return false;
    }
    const zones = copiedData.zones as Zone[];
    for (const zone of zones) {
      if (dimension === "COL" && position <= zone.right) {
        return true;
      }
      if (dimension === "ROW" && position <= zone.bottom) {
        return true;
      }
    }
    return false;
  }

  private copy(zones: Zone[], mode: ClipboardCopyOptions = "copyPaste"): MinimalClipboardData {
    const copiedData: MinimalClipboardData = {
      zones,
      sheetId: this.model().getters.getActiveSheetId(),
    };
    const clipboardData = this.getClipboardData(zones);
    if ("sheetId" in clipboardData) {
      copiedData["sheetId"] = clipboardData.sheetId;
    }
    if ("zones" in clipboardData) {
      copiedData["zones"] = clipboardData.zones;
    }
    for (const { handlerName, handler } of this.selectClipboardHandlers(clipboardData)) {
      copiedData[handlerName] = handler.copy(clipboardData, this._isCutOperation(), mode);
    }
    if ("figureIds" in clipboardData) {
      copiedData["figureIds"] = clipboardData.figureIds;
    }
    if ("rowsIndexes" in clipboardData) {
      copiedData["rowsIndexes"] = clipboardData.rowsIndexes;
      copiedData["columnsIndexes"] = clipboardData.columnsIndexes;
    }
    return copiedData;
  }

  private paste(
    zones: Zone[],
    copiedData: MinimalClipboardData | undefined,
    options: ClipboardOptions
  ) {
    if (!copiedData) {
      return;
    }
    const sheetId = this.model().getters.getActiveSheetId();
    const handlers = this.selectClipboardHandlers(copiedData);
    const expandedData = expandHandlerData(handlers, copiedData);
    const { target, zone, selectedZones } = getPasteTargetFromHandlers(
      sheetId,
      zones,
      handlers,
      expandedData,
      options
    );
    if (zone !== undefined && !options.targetFigureId) {
      this.addMissingDimensions(
        sheetId,
        zone.right - zone.left + 1,
        zone.bottom - zone.top + 1,
        zone.left,
        zone.top
      );
    }
    if (copiedData.figureIds) {
      // Deselect current figure before adding new figure to selection
      this.model().dispatch("SELECT_FIGURE", { figureId: null });
    }
    applyClipboardHandlersPaste(handlers, expandedData, target, options, {
      sheetId: copiedData.sheetId,
      zones: copiedData.zones,
      rowsIndexes: copiedData.rowsIndexes,
      columnsIndexes: copiedData.columnsIndexes,
    });
    if (options.selectTarget) {
      selectPastedZone(this.model().selection, zones, selectedZones);
    }
  }

  /**
   * Add columns and/or rows to ensure that col + width and row + height are still
   * in the sheet
   */
  private addMissingDimensions(
    sheetId: UID,
    width: number,
    height: number,
    col: number,
    row: number
  ) {
    const missingRows = height + row - this.model().getters.getNumberRows(sheetId);
    if (missingRows > 0) {
      this.model().dispatch("ADD_COLUMNS_ROWS", {
        dimension: "ROW",
        base: this.model().getters.getNumberRows(sheetId) - 1,
        sheetId,
        sheetName: this.model().getters.getSheetName(sheetId),
        quantity: missingRows,
        position: "after",
      });
    }
    const missingCols = width + col - this.model().getters.getNumberCols(sheetId);
    if (missingCols > 0) {
      this.model().dispatch("ADD_COLUMNS_ROWS", {
        dimension: "COL",
        base: this.model().getters.getNumberCols(sheetId) - 1,
        sheetId,
        sheetName: this.model().getters.getSheetName(sheetId),
        quantity: missingCols,
        position: "after",
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  /**
   * Format the current clipboard to a string suitable for being pasted in other
   * programs.
   *
   * - add a tab character between each consecutive cells
   * - add a newline character between each line
   *
   * Note that it returns \t if the clipboard is empty. This is necessary for the
   * clipboard copy event to add it as data, otherwise an empty string is not
   * considered as a copy content.
   */
  getClipboardTextContent(): string {
    return this.getPlainTextContent();
  }

  getClipboardId(): string {
    return this.clipboardId;
  }

  async getClipboardTextAndImageContent(): Promise<OSClipboardContent> {
    const file = await this.getImageContent();
    const mime = file?.type;
    const content: OSClipboardContent = {
      [ClipboardMIMEType.PlainText]: "",
      [ClipboardMIMEType.Html]: "",
    };
    try {
      content[ClipboardMIMEType.PlainText] = this.getPlainTextContent();
      content[ClipboardMIMEType.Html] = await this.getHTMLContent();
    } catch (error) {
      this.notificationPlugin.notifyUser({
        type: "danger",
        text: "Your selection was too large for the browser to copy it.\nPlease select a smaller zone.",
        sticky: true,
      });
    }
    if (mime && file) {
      content[mime] = file;
    }
    return content;
  }

  private getSheetData(): SpreadsheetClipboardData {
    const data: SpreadsheetClipboardData = {
      version: getCurrentVersion(),
      sheetId: this.model().getters.getActiveSheetId(),
      zones: [{ left: 0, right: 0, top: 0, bottom: 0 }],
    };
    const copiedData = this.copiedData();
    if (copiedData && "figureIds" in copiedData) {
      return data;
    }
    // copiedData is already compacted by each handler at copy-time; pass through directly.
    return { ...data, ...copiedData };
  }

  private getPlainTextContent(): string {
    const raw = this.copiedData()?.cell;
    if (!raw) {
      return "\t";
    }
    const handler = this.getCellHandler();
    let cells: (ClipboardCell | null)[][] = handler
      ? handler.expand(raw as CompactCellHandlerData)
      : (raw as ClipboardCell[][]);
    if (this.model().getters.shouldShowFormulas() && handler) {
      cells = handler.unsquishClipboardCells(cells, this.copiedData()!.sheetId);
    }
    return (
      cells
        .map((row) => {
          return row
            .map((c) => {
              if (
                this.model().getters.shouldShowFormulas() &&
                typeof c?.content === "string" &&
                c.content.startsWith("=")
              ) {
                return c.content;
              }
              return c?.evaluatedCell?.formattedValue || "";
            })
            .join("\t");
        })
        .join("\n") || "\t"
    );
  }

  private getCellHandler(): CellClipboardHandler | undefined {
    const entry = clipboardHandlersRegistries.cellHandlers.getKeys().find((k) => k === "cell");
    if (!entry) {
      return undefined;
    }
    const Handler = clipboardHandlersRegistries.cellHandlers.get(entry);
    return new Handler(this.model().getters, this.model().dispatch) as CellClipboardHandler;
  }

  private async getHTMLContent(): Promise<string> {
    let innerHTML: string = "";
    const rawCell = this.copiedData()?.cell;
    const handler = this.getCellHandler();
    const copiedData = this.copiedData();
    const cells = rawCell
      ? handler
        ? (handler.expand(rawCell as CompactCellHandlerData) as ClipboardCell[][])
        : (rawCell as ClipboardCell[][])
      : undefined;
    if (!cells) {
      if (copiedData?.figureIds && copiedData.figureIds.length) {
        const figureId = copiedData.figureIds[0];
        const figureSheetId = this.model().getters.getFigureSheetId(figureId)!;
        const figure = this.model().getters.getFigure(figureSheetId, figureId)!;
        if (figure.tag === "image") {
          innerHTML = await this.craftImageHTML(figureId);
        } else {
          innerHTML = "\t";
        }
      } else {
        innerHTML = "\t";
      }
    } else if (cells.length === 1 && cells[0].length === 1) {
      const zone = (copiedData!.zones as Zone[])[0];
      const pos = {
        sheetId: copiedData!.sheetId!,
        col: copiedData?.columnsIndexes?.[0] ?? zone.left,
        row: copiedData?.rowsIndexes?.[0] ?? zone.top,
      };
      innerHTML = xmlEscape(`${this.model().getters.getCellText(pos)}`);
    } else {
      const originZone = (copiedData!.zones as Zone[])[0];
      const originSheetId = copiedData!.sheetId!;
      let htmlTable = `<table border="1" style="border-collapse:collapse">`;
      for (const [r, row] of cells.entries()) {
        htmlTable += "<tr>";
        for (const [c, cell] of row.entries()) {
          const position = {
            sheetId: originSheetId,
            col: copiedData?.columnsIndexes?.[c] ?? originZone.left + c,
            row: copiedData?.rowsIndexes?.[r] ?? originZone.top + r,
          };
          if (!cell) {
            htmlTable += `<td style=""></td>`;
            continue;
          }
          const cssStyle = cssPropertiesToCss(
            cellStyleToCss(this.model().getters.getCellComputedStyle(position))
          );
          const cellText = this.model().getters.getCellText(position);
          htmlTable += `<td style=\"${cssStyle}\">` + xmlEscape(cellText) + "</td>";
        }
        htmlTable += "</tr>";
      }
      htmlTable += "</table>";
      innerHTML = htmlTable;
    }
    const serializedData = JSON.stringify(this.getSheetData());
    return `<div data-osheet-clipboard-id='${this.clipboardId}' data-osheet-clipboard='${xmlEscape(
      serializedData
    )}'>${innerHTML}</div>`;
  }

  private readFileAsDataURL(blob: Blob) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  }

  private async craftImageHTML(figureId: UID): Promise<string> {
    const file = (await this.model().getters.getImageFile(figureId)) || null;

    if (file) {
      const imageUrl = (await this.readFileAsDataURL(file)) as string;
      return `<img src="${xmlEscape(imageUrl)}" />`;
    } else {
      return "\t";
    }
  }

  private async getImageContent(): Promise<File | undefined> {
    const copiedData = this.copiedData();
    const figureId = copiedData?.figureIds && copiedData.figureIds[0];
    if (!figureId) {
      return;
    }

    const figureSheetId = this.model().getters.getFigureSheetId(figureId)!;
    const figure = this.model().getters.getFigure(figureSheetId, figureId)!;
    let file: File | Blob | null | undefined;
    if (figure.tag === "image") {
      const imageUrl = this.model().getters.getImage(figureId).path;
      file = await this.model().getters.getImageFile(figureId);
      if (!file) {
        return;
      }

      // we can only write on image/png format in the clipboard
      // So we convert the image to png if it's not already
      if (file.type !== "image/png") {
        if (file.size > MAX_FILE_SIZE) {
          this.notificationPlugin.notifyUser({
            text: _t(
              "The file you are trying to copy is too large (>%sMB).\nIt will not be added to your OS clipboard.\nYou can download it directly instead.",
              Math.round(MAX_FILE_SIZE / (1024 * 1024))
            ),
            sticky: false,
            type: "warning",
          });
          return undefined;
        }
        file = await convertImageToPng(imageUrl);
      }
    }
    if (!file) {
      return undefined;
    } else {
      return file instanceof File ? file : new File([file], "image.png", { type: "image/png" });
    }
  }

  isCutOperation(): boolean {
    return this._isCutOperation() ?? false;
  }

  showFigureAsCopied(figureId: UID): boolean {
    return this.status() === "visible" && !!this.copiedData()?.figureIds?.includes(figureId);
  }

  // ---------------------------------------------------------------------------
  // Private methods
  // ---------------------------------------------------------------------------

  private getDeleteCellsTargets(zone: Zone, dimension: Dimension): InsertDeleteCellsTargets {
    const sheetId = this.model().getters.getActiveSheetId();
    let cut: Zone;
    if (dimension === "COL") {
      cut = {
        ...zone,
        left: zone.right + 1,
        right: this.model().getters.getNumberCols(sheetId) - 1,
      };
    } else {
      cut = {
        ...zone,
        top: zone.bottom + 1,
        bottom: this.model().getters.getNumberRows(sheetId) - 1,
      };
    }
    return { cut: [cut], paste: [zone] };
  }

  private getInsertCellsTargets(zone: Zone, dimension: Dimension): InsertDeleteCellsTargets {
    const sheetId = this.model().getters.getActiveSheetId();
    let cut: Zone;
    let paste: Zone;
    if (dimension === "COL") {
      cut = {
        ...zone,
        right: this.model().getters.getNumberCols(sheetId) - 1,
      };
      paste = {
        ...zone,
        left: zone.right + 1,
        right: zone.right + 1,
      };
    } else {
      cut = {
        ...zone,
        bottom: this.model().getters.getNumberRows(sheetId) - 1,
      };
      paste = {
        ...zone,
        top: zone.bottom + 1,
        bottom: this.model().getters.getNumberRows(sheetId) - 1,
      };
    }
    return { cut: [cut], paste: [paste] };
  }

  private getClipboardData(zones: Zone[]): ClipboardData {
    const sheetId = this.model().getters.getActiveSheetId();
    const selectedFiguresIds = this.model().getters.getSelectedFigureIds();
    if (selectedFiguresIds.length) {
      return { figureIds: selectedFiguresIds, sheetId };
    }
    const data = getClipboardDataPositions(sheetId, zones);
    if (!this._isCutOperation()) {
      data.rowsIndexes = data.rowsIndexes.filter(
        (r) => !this.model().getters.isRowFiltered(sheetId, r)
      );
    }
    return data;
  }

  // ---------------------------------------------------------------------------
  // Grid rendering
  // ---------------------------------------------------------------------------

  drawLayer(renderingContext: GridRenderingContext) {
    const copiedData = this.copiedData();
    if (this.status() !== "visible" || !copiedData || "figureIds" in copiedData) {
      return;
    }
    const { sheetId: copiedSheetId, zones } = copiedData;
    const { ctx, thinLineWidth, viewports, sheetId } = renderingContext;
    if (sheetId !== copiedSheetId || !zones || !(zones as Zone[]).length) {
      return;
    }
    ctx.setLineDash([8, 5]);
    ctx.strokeStyle = SELECTION_BORDER_COLOR;
    ctx.lineWidth = 3.3 * thinLineWidth;
    for (const zone of zones as Zone[]) {
      const { x, y, width, height } = viewports.getVisibleRect(sheetId, zone);
      if (width > 0 && height > 0) {
        ctx.strokeRect(x, y, width, height);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Clipboard data helpers
// ---------------------------------------------------------------------------
