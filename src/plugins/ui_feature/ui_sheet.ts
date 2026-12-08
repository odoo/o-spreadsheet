import {
  DATA_VALIDATION_CHIP_MARGIN,
  DEFAULT_CELL_HEIGHT,
  DEFAULT_VERTICAL_ALIGN,
  MAX_HEADER_SIZE,
  MIN_CELL_TEXT_MARGIN,
  PADDING_AUTORESIZE_HORIZONTAL,
} from "../../constants";
import { isColorValid } from "../../helpers/color";
import { formatValue } from "../../helpers/format/format";
import { localizeFormula } from "../../helpers/locale";
import { deepCopy, groupConsecutive, largeMax, range } from "../../helpers/misc";
import { recomputeZones } from "../../helpers/recompute_zones";
import {
  computeMultilineTextSize,
  computeTextLinesHeight,
  computeTextWidth,
  getCanvas,
  getCellContentHeight,
  splitTextToWidth,
} from "../../helpers/text_helper";
import { isEqual, isZoneInside, overlap, positions } from "../../helpers/zones";
import { CellValueType } from "../../types/cells";
import {
  AutoresizeColumnsCommand,
  AutoresizeRowsCommand,
  ClearAllStylingCommand,
  ColorAllCellsBackground,
  Command,
  CommandResult,
  DeleteUnfilteredContentCommand,
  LocalCommand,
} from "../../types/commands";
import {
  CellPosition,
  HeaderIndex,
  Pixel,
  Style,
  UID,
  VerticalAlign,
  Zone,
} from "../../types/misc";
import { Rect } from "../../types/rendering";
import { UIPlugin } from "../ui_plugin";

export class SheetUIPlugin extends UIPlugin {
  static getters = [
    "getCellWidth",
    "getTextWidth",
    "getCellText",
    "getCellMultiLineText",
    "getMultilineTextSize",
    "getContiguousZone",
    "computeTextYCoordinate",
    "getZoneMaxWidth",
  ] as const;

  private ctx = getCanvas();

  validators = {
    "*allCommands": this.checkSheetAndZonesExist,
    SET_BACKGROUND_FOR_ALL_CELLS: this.chainValidations(
      this.checkBackgroundColorIsValid,
      this.checkSheetAndZonesExist
    ),
  };

  handlers = {
    AUTORESIZE_COLUMNS: this.onAutoresizeColumns,
    AUTORESIZE_ROWS: this.onAutoresizeRows,
    DELETE_UNFILTERED_CONTENT: this.onDeleteUnfilteredContent,
    SET_BACKGROUND_FOR_ALL_CELLS: this.onSetBackgroundForAllCells,
    CLEAR_ALL_STYLING: this.onClearAllStyling,
  };

  private onSetBackgroundForAllCells(cmd: ColorAllCellsBackground) {
    this.dispatch("SET_FORMATTING", {
      sheetId: cmd.sheetId,
      target: [this.getters.getSheetZone(cmd.sheetId)],
      style: { fillColor: undefined },
    });
    this.dispatch("SET_SHEET_BACKGROUND_COLOR", { sheetId: cmd.sheetId, color: cmd.color });
  }

  private onDeleteUnfilteredContent(cmd: DeleteUnfilteredContentCommand) {
    const newTarget: Zone[] = [];
    for (const target of cmd.target) {
      const nonFilteredRows = range(target.top, target.bottom + 1).filter(
        (row) => !this.getters.isRowFiltered(cmd.sheetId, row)
      );
      const consecutiveRows = groupConsecutive(nonFilteredRows);
      for (const group of consecutiveRows) {
        newTarget.push({ ...target, top: group[0], bottom: group[group.length - 1] });
      }
    }
    this.dispatch("DELETE_CONTENT", { sheetId: cmd.sheetId, target: newTarget });
  }

  private onAutoresizeRows(cmd: AutoresizeRowsCommand) {
    this.autoResizeRows(cmd.sheetId, cmd.rows);
  }

  private onAutoresizeColumns(cmd: AutoresizeColumnsCommand) {
    for (const col of cmd.cols) {
      const size = Math.min(this.getColMaxWidth(cmd.sheetId, col), MAX_HEADER_SIZE);
      if (size !== 0) {
        this.dispatch("RESIZE_COLUMNS_ROWS", {
          elements: [col],
          dimension: "COL",
          size,
          sheetId: cmd.sheetId,
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Command Handling
  // ---------------------------------------------------------------------------

  private checkSheetAndZonesExist(cmd: LocalCommand) {
    return this.chainValidations(this.checkSheetExists, this.checkRangesAreInSheet)(cmd);
  }

  private checkBackgroundColorIsValid(cmd: ColorAllCellsBackground) {
    return cmd.color && !isColorValid(cmd.color)
      ? CommandResult.InvalidColor
      : CommandResult.Success;
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  getCellWidth(position: CellPosition): number {
    const style = this.getters.getCellComputedStyle(position);

    let contentWidth = 0;

    const content = this.getters.getEvaluatedCell(position).formattedValue;
    if (content) {
      const multiLineText = splitTextToWidth(this.ctx, content, style, undefined);
      contentWidth += computeMultilineTextSize(this.ctx, multiLineText, style).width;
    }

    for (const icon of this.getters.getCellIcons(position)) {
      contentWidth += icon.margin + icon.size;
    }
    if (this.getters.getDataValidationChipStyle(position)) {
      contentWidth += DATA_VALIDATION_CHIP_MARGIN * 2;
    }

    if (contentWidth === 0) {
      return 0;
    }

    contentWidth += 2 * PADDING_AUTORESIZE_HORIZONTAL;
    if (style.wrapping === "wrap") {
      const colWidth = this.getters.getColSize(position.sheetId, position.col);
      return Math.min(colWidth, contentWidth);
    }

    return contentWidth;
  }

  getTextWidth(text: string, style: Style): Pixel {
    return computeTextWidth(this.ctx, text, style);
  }

  getMultilineTextSize(text: string[], style: Style) {
    return computeMultilineTextSize(this.ctx, text, style);
  }

  getCellText(
    position: CellPosition,
    args?: { showFormula?: boolean; availableWidth?: number }
  ): string {
    const cell = this.getters.getCell(position);
    const locale = this.getters.getLocale();
    if (args?.showFormula) {
      if (cell?.isFormula) {
        return localizeFormula(cell.compiledFormula.toFormulaString(this.getters), locale);
      } else if (!cell?.content) {
        return "";
      }
    }
    const evaluatedCell = this.getters.getEvaluatedCell(position);
    const formatWidth = args?.availableWidth
      ? {
          availableWidth: args.availableWidth,
          measureText: (text: string) => computeTextWidth(this.ctx, text, cell?.style || {}),
        }
      : undefined;
    return formatValue(evaluatedCell.value, {
      format: evaluatedCell.format,
      locale,
      formatWidth,
    });
  }

  /**
   * Return the text of a cell, split in multiple lines if needed. The text will be split in multiple
   * line if it contains NEWLINE characters, or if it's longer than the given width.
   */
  getCellMultiLineText(
    position: CellPosition,
    args: { maxWidth: number; wrapWidth?: number }
  ): string[] {
    const style = this.getters.getCellStyle(position);
    const text = this.getters.getCellText(position, {
      showFormula: this.getters.shouldShowFormulas(),
      availableWidth: args.maxWidth,
    });
    return splitTextToWidth(this.ctx, text, style, args.wrapWidth);
  }

  /** Computes the vertical start point from which a text line should be draw in a cell.
   *
   * Note that in case the cell does not have enough spaces to display its text lines,
   * (wrapping cell case) then the vertical align should be at the top.
   * */
  computeTextYCoordinate(
    cellRect: Rect,
    textLineHeight: number,
    verticalAlign: VerticalAlign = DEFAULT_VERTICAL_ALIGN,
    numberOfLines: number = 1
  ): number {
    const y = cellRect.y + 1; // +1 to skip the cell grid line at the top
    const textHeight = computeTextLinesHeight(textLineHeight, numberOfLines);
    const hasEnoughSpaces = cellRect.height > textHeight + MIN_CELL_TEXT_MARGIN * 2;

    if (hasEnoughSpaces) {
      if (verticalAlign === "middle") {
        return Math.ceil(y + (cellRect.height - textHeight) / 2);
      }
      if (verticalAlign === "bottom") {
        return y + cellRect.height - textHeight - MIN_CELL_TEXT_MARGIN;
      }
    }
    return y + MIN_CELL_TEXT_MARGIN;
  }

  /**
   * Expands the given zone until bordered by empty cells or reached the sheet boundaries.
   */
  getContiguousZone(
    sheetId: UID,
    zoneToExpand: Zone,
    direction: "COL" | "ROW" | "ALL" = "ALL"
  ): Zone {
    /** Try to expand the zone by one col/row in any direction to include a new non-empty cell */
    const expandZone = (zone: Zone): Zone => {
      if (["COL", "ALL"].includes(direction)) {
        for (const col of range(zone.left, zone.right + 1)) {
          if (!this.isCellEmpty({ sheetId, col, row: zone.top - 1 })) {
            return { ...zone, top: zone.top - 1 };
          }
          if (!this.isCellEmpty({ sheetId, col, row: zone.bottom + 1 })) {
            return { ...zone, bottom: zone.bottom + 1 };
          }
        }
      }
      if (["ROW", "ALL"].includes(direction)) {
        for (const row of range(zone.top, zone.bottom + 1)) {
          if (!this.isCellEmpty({ sheetId, col: zone.left - 1, row })) {
            return { ...zone, left: zone.left - 1 };
          }
          if (!this.isCellEmpty({ sheetId, col: zone.right + 1, row })) {
            return { ...zone, right: zone.right + 1 };
          }
        }
      }
      return zone;
    };

    let hasExpanded = false;
    let zone = zoneToExpand;
    do {
      hasExpanded = false;
      const newZone = expandZone(zone);
      if (!isEqual(zone, newZone)) {
        hasExpanded = true;
        zone = newZone;
      }
    } while (hasExpanded);

    return zone;
  }

  /**
   * Checks if a cell is empty (i.e. does not have a content or a formula does not spread over it).
   * If the cell is part of a merge, the check applies to the main cell of the merge.
   */
  private isCellEmpty(position: CellPosition): boolean {
    const mainPosition = this.getters.getMainCellPosition(position);
    return this.getters.getEvaluatedCell(mainPosition).type === CellValueType.empty;
  }

  getZoneMaxWidth(sheetId: UID, zone: Zone): number {
    const cellsPositions = positions(zone);
    const sizes = cellsPositions.map((position) => this.getCellWidth({ sheetId, ...position }));
    return Math.max(0, largeMax(sizes));
  }

  private getColMaxWidth(sheetId: UID, index: HeaderIndex): number {
    return this.getZoneMaxWidth(sheetId, this.getters.getColsZone(sheetId, index, index));
  }

  /**
   * Check that any "sheetId" in the command matches an existing
   * sheet.
   */
  private checkSheetExists(cmd: Command): CommandResult {
    if (
      "sheetId" in cmd &&
      this.getters.tryGetSheet(cmd.sheetId) === undefined &&
      cmd.type !== "CREATE_SHEET"
    ) {
      return CommandResult.InvalidSheetId;
    }
    return CommandResult.Success;
  }

  /**
   * Check if zones in the command are well formed and
   * not outside the sheet.
   */
  private checkRangesAreInSheet(cmd: Command): CommandResult {
    const sheetId = "sheetId" in cmd ? cmd.sheetId : this.getters.tryGetActiveSheetId();
    if (
      "ranges" in cmd &&
      cmd.ranges.some((rangeData) => !this.getters.tryGetSheet(rangeData._sheetId))
    ) {
      return CommandResult.InvalidSheetId;
    }
    const ranges = this.getters.getCommandBoundedRange(sheetId || "", cmd);
    if (!sheetId && ranges.length > 0) {
      return CommandResult.NoActiveSheet;
    }
    if (sheetId && ranges.length > 0) {
      return this.getters.checkRangesExistInSheet(ranges);
    }
    return CommandResult.Success;
  }

  private autoResizeRows(sheetId: UID, rows: HeaderIndex[]) {
    const rowSizes: (number | null)[] = [];
    for (const row of rows) {
      let evaluatedRowSize = 0;
      for (const cellId of this.getters.getRowCellIds(sheetId, row)) {
        const cell = this.getters.getCellById(cellId);
        if (!cell) {
          continue;
        }
        const position = this.getters.getCellPosition(cell.id);
        const colSize = this.getters.getColSize(sheetId, position.col);

        if (cell.isFormula || this.getters.getArrayFormulaSpreadingOn(position)) {
          const content = this.getters.getEvaluatedCell(position).formattedValue;
          const evaluatedSize = getCellContentHeight(this.ctx, content, cell?.style, colSize);
          if (evaluatedSize > evaluatedRowSize && evaluatedSize > DEFAULT_CELL_HEIGHT) {
            evaluatedRowSize = evaluatedSize;
          }
        } else {
          const content = cell.content;
          const dynamicRowSize = getCellContentHeight(this.ctx, content, cell?.style, colSize);
          // Only keep the size of evaluated cells if it's bigger than the dynamic row size
          if (dynamicRowSize >= evaluatedRowSize && dynamicRowSize > DEFAULT_CELL_HEIGHT) {
            evaluatedRowSize = 0;
          }
        }
      }
      rowSizes.push(evaluatedRowSize ? Math.min(evaluatedRowSize, MAX_HEADER_SIZE) : null);
    }

    const groupedSizes = new Map<number | null, HeaderIndex[]>(rowSizes.map((size) => [size, []]));
    for (let i = 0; i < rowSizes.length; i++) {
      groupedSizes.get(rowSizes[i])?.push(rows[i]);
    }
    for (const [size, rows] of groupedSizes) {
      this.dispatch("RESIZE_COLUMNS_ROWS", {
        elements: rows,
        dimension: "ROW",
        size,
        sheetId,
      });
    }
  }

  private onClearAllStyling(cmd: ClearAllStylingCommand) {
    const { sheetId, target } = cmd;
    const tables = this.getters.getTables(sheetId);
    for (const table of tables) {
      if (target.some((zone) => isZoneInside(table.range.zone, zone))) {
        if (table.isPivotTable) {
          const position = { sheetId, col: table.range.zone.left, row: table.range.zone.top };
          const pivotId = this.getters.getPivotIdFromPosition(position);
          if (pivotId) {
            const definition = deepCopy(this.getters.getPivotCoreDefinition(pivotId));
            definition.style = { ...definition.style, tableStyleId: "None" };
            this.dispatch("UPDATE_PIVOT", { pivotId, pivot: definition });
          }
        } else {
          this.dispatch("UPDATE_TABLE", {
            sheetId,
            zone: table.range.zone,
            config: { ...table.config, styleId: "None" },
          });
        }
      }
    }

    this.dispatch("CLEAR_FORMATTING", { sheetId, target });

    const merges = this.getters.getMerges(sheetId);
    const mergesInsideTarget = merges.filter((merge) =>
      target.some((zone) => isZoneInside(merge, zone))
    );
    if (mergesInsideTarget.length > 0) {
      this.dispatch("REMOVE_MERGE", { sheetId, target: mergesInsideTarget });
    }

    const conditionalFormats = this.getters.getConditionalFormats(sheetId);
    // Make the target ranges unbounded (if they take the whole sheet) so unbounded CF zones are properly cropped
    const unboundedTarget = target.map((zone) =>
      this.getters.getUnboundedZone(sheetId, zone, true)
    );

    for (const cf of conditionalFormats) {
      const cfRanges = cf.ranges.map((range) => this.getters.getRangeFromSheetXC(sheetId, range));
      const hasOverlap = target.some((zone) =>
        cfRanges
          .map((range) => range.zone)
          .some((cfZone) => isZoneInside(cfZone, zone) || overlap(cfZone, zone))
      );
      if (!hasOverlap) {
        continue;
      }

      const newZones = recomputeZones(
        cfRanges.map((range) => range.unboundedZone),
        unboundedTarget
      );
      if (newZones.length === 0) {
        this.dispatch("REMOVE_CONDITIONAL_FORMAT", { sheetId, id: cf.id });
      } else {
        this.dispatch("ADD_CONDITIONAL_FORMAT", {
          sheetId,
          cf,
          ranges: newZones.map((zone) => this.getters.getRangeDataFromZone(sheetId, zone)),
        });
      }
    }
  }
}
