import { DEFAULT_BORDER_DESC } from "../../constants";
import {
  getItemId,
  groupItemIdsByZones,
  iterateItemIdsPositions,
  mapToId,
} from "../../helpers/data_normalization";
import { BorderDescrInternal, EMPTY_BORDER, HeaderBorders } from "../../helpers/header_borders";
import {
  deepCopy,
  deepEquals,
  groupConsecutive,
  isDefined,
  isObjectEmptyRecursive,
  range,
  rangeIterator,
} from "../../helpers/misc";
import { recomputeZones } from "../../helpers/recompute_zones";
import { cellPositions, extendZone, getZoneArea, isZoneOrdered, toZone } from "../../helpers/zones";
import {
  AddColumnsRowsCommand,
  AddMergeCommand,
  ClearFormattingCommand,
  CommandResult,
  RemoveColumnsRowsCommand,
  SetBorderCommand,
  SetBorderTargetCommand,
  SetZoneBordersCommand,
} from "../../types/commands";
import {
  Border,
  BorderDescr,
  BorderOrNull,
  BorderPosition,
  CellPosition,
  Color,
  Column,
  Dimension,
  HeaderIndex,
  UID,
  Zone,
} from "../../types/misc";
import { ExcelWorkbookData, WorkbookData } from "../../types/workbook_data";
import { CorePlugin } from "../core_plugin";
import { defaultValue } from "./default";
import { MergePlugin } from "./merge";

interface BordersPluginState {
  readonly bordersTop: Record<UID, Column<BorderDescrInternal>[] | undefined>;
  readonly bordersLeft: Record<UID, Column<BorderDescrInternal>[] | undefined>;
  readonly defaultTop: Record<UID, defaultValue<BorderDescrInternal> | undefined>;
  readonly defaultLeft: Record<UID, defaultValue<BorderDescrInternal> | undefined>;
}

// Private helpers
function internal(
  border: BorderDescrInternal | BorderDescr | undefined | null
): BorderDescrInternal {
  if (!border) {
    return EMPTY_BORDER;
  }
  return { ...border, internal: "internal" };
}

function external(
  border: BorderDescrInternal | BorderDescr | undefined | null
): BorderDescrInternal {
  if (!border) {
    return EMPTY_BORDER;
  }
  return { ...border, internal: "external" };
}

function both(border: BorderDescrInternal | BorderDescr | undefined | null): BorderDescrInternal {
  if (!border) {
    return EMPTY_BORDER;
  }
  return { ...border, internal: "both" };
}

function keepsExisting(
  side: BorderDescr | null,
  existing: BorderDescrInternal | undefined
): boolean {
  return side === null && existing !== undefined && existing.style !== "empty";
}

function sideToRemove(index: HeaderIndex, start: HeaderIndex, end: HeaderIndex) {
  return index === start ? "internal" : index === end ? "external" : undefined;
}

function removeSide(
  border: BorderDescrInternal | undefined,
  side: "internal" | "external",
  empty: BorderDescrInternal | undefined
): BorderDescrInternal | undefined {
  if (!border || border.internal === side) {
    return empty;
  }
  if (border.internal === "both") {
    return { ...border, internal: side === "internal" ? "external" : "internal" };
  }
  return border;
}

function mergeSides(
  ext: BorderDescrInternal | undefined,
  int: BorderDescrInternal | undefined
): BorderDescrInternal | undefined {
  const hasExt = ext && ext.internal !== "internal";
  const hasInt = int && int.internal !== "external";
  const tag = (border: BorderDescrInternal, side: "internal" | "external") =>
    border.style === "empty" ? border : { ...border, internal: side };
  if (hasExt && hasInt) {
    if (ext.style === int.style && ext.color === int.color) {
      return both(int);
    }
    return int.style === "empty" ? tag(ext, "external") : tag(int, "internal");
  }
  return hasExt ? ext : int;
}

export function toDescr(
  border: BorderDescrInternal | undefined,
  options?: {
    undefinedIf?: "external" | "internal";
    nullOnEmpty?: boolean;
  }
): BorderDescr | undefined | null {
  if (!border || border.internal === options?.undefinedIf) {
    return undefined;
  }
  if (border.style === "empty") {
    return options?.nullOnEmpty ? null : undefined;
  }
  return { color: border.color, style: border.style };
}

const undefinedIfExternal = { undefinedIf: "external" } as const;
const undefinedIfInternal = { undefinedIf: "internal" } as const;
const nullOnEmpty = { nullOnEmpty: true } as const;

function keepSide(
  border: BorderDescrInternal | undefined,
  side: "internal" | "external"
): BorderDescrInternal | undefined {
  if (!border || (border.internal !== side && border.internal !== "both")) {
    return undefined;
  }
  return { ...border, internal: side };
}

/**
 * Border between two headers: the right (or bottom) border of the previous one
 * and the left (or top) border of the next one.
 */
function joinBorders(
  previous: BorderDescrInternal | undefined,
  next: BorderDescrInternal | undefined
): BorderDescrInternal | undefined {
  return mergeSides(keepSide(previous, "external"), keepSide(next, "internal"));
}

/**
 * The left border of a column is also the right border of the previous one, and
 * the top border of a row is also the bottom border of the previous one.
 */
function isBetweenHeaders(borderType: "LEFT" | "TOP", dimension: Dimension): boolean {
  return borderType === (dimension === "COL" ? "LEFT" : "TOP");
}

function leftCol(zone: Zone): Zone {
  return { left: zone.left, right: zone.left, top: zone.top, bottom: zone.bottom };
}
function rightCol(zone: Zone): Zone {
  return { left: zone.right + 1, right: zone.right + 1, top: zone.top, bottom: zone.bottom };
}
function topRow(zone: Zone): Zone {
  return { left: zone.left, right: zone.right, top: zone.top, bottom: zone.top };
}
function bottomRow(zone: Zone): Zone {
  return { left: zone.left, right: zone.right, top: zone.bottom + 1, bottom: zone.bottom + 1 };
}

/**
 *
 * This plugin manages all things related to cells borders
 */
export class BordersPlugin
  extends CorePlugin<typeof BordersPlugin, BordersPluginState>
  implements BordersPluginState
{
  static readonly dependencies = [MergePlugin] as const;
  static getters = ["getCellBorder", "getBordersColors", "getBorderClipboardData"] as const;

  public readonly bordersTop: BordersPluginState["bordersTop"] = {};
  public readonly bordersLeft: BordersPluginState["bordersLeft"] = {};
  public readonly defaultTop: BordersPluginState["defaultTop"] = {};
  public readonly defaultLeft: BordersPluginState["defaultLeft"] = {};

  validators = {
    SET_BORDER: this.checkBordersUnchanged,
  };

  handlers = {
    CLEAR_FORMATTING: this.onClearFormatting,
    SET_BORDER: this.onSetBorder,
    SET_ZONE_BORDERS: this.onSetZoneBorders,
    SET_BORDERS_ON_TARGET: this.onSetBordersOnTarget,
    ADD_MERGE: this.onAddMerge,
    DUPLICATE_SHEET: this.onDuplicateSheet,
    DELETE_SHEET: this.onDeleteSheet,
    ADD_COLUMNS_ROWS: this.onAddColumnsRows,
    REMOVE_COLUMNS_ROWS: this.onRemoveColumnsRows,
  };

  private onRemoveColumnsRows(cmd: RemoveColumnsRowsCommand) {
    const { sheetId, dimension, elements } = cmd;
    // Start from the end: removing headers moves the following ones
    const groups = groupConsecutive([...elements].sort((a, b) => b - a));
    for (const borderType of ["LEFT", "TOP"] as const) {
      const borders = this.copyBorders(borderType, sheetId, dimension);
      if (!borders) {
        continue;
      }
      const lines = this.getLines(borderType, sheetId, dimension);
      for (const group of groups) {
        const start = group[group.length - 1];
        const next = group[0] + 1;
        if (start > 0 && isBetweenHeaders(borderType, dimension)) {
          // `next` now follows the header before `start`: they share the same border
          const joinedBorders = lines.map((line) =>
            joinBorders(borders.get(start, line), borders.get(next, line))
          );
          lines.forEach((line, i) => borders.set(next, line, joinedBorders[i]));
        }
        borders.remove(start, group.length);
      }
      this.saveBorders(borderType, sheetId, borders);
    }
  }

  private onAddColumnsRows(cmd: AddColumnsRowsCommand) {
    if (cmd.dimension === "COL") {
      this.handleAddColumns(cmd);
    } else {
      this.handleAddRows(cmd);
    }
  }

  private copyBorders(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    dimension: Dimension
  ): HeaderBorders | undefined {
    const cells = this[borderType === "LEFT" ? "bordersLeft" : "bordersTop"][sheetId];
    const defaults = this[borderType === "LEFT" ? "defaultLeft" : "defaultTop"][sheetId];
    if (!cells && !defaults) {
      return undefined;
    }
    return new HeaderBorders(dimension, cells, defaults);
  }

  private saveBorders(borderType: "LEFT" | "TOP", sheetId: UID, borders: HeaderBorders) {
    const { cells, sheetDefault, colDefault, rowDefault } = borders;
    this.history.update(borderType === "LEFT" ? "bordersLeft" : "bordersTop", sheetId, cells);
    this.history.update(borderType === "LEFT" ? "defaultLeft" : "defaultTop", sheetId, {
      sheetDefault,
      colDefault,
      rowDefault,
    });
  }

  /**
   * Get the rows when columns are added or removed, the columns otherwise.
   * The default borders come first, as the other ones are compared to them.
   */
  private getLines(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    dimension: Dimension
  ): (HeaderIndex | "default")[] {
    const size = this.getters.getNumberHeaders(sheetId, dimension === "COL" ? "ROW" : "COL");
    // The bottom (or right) borders of the sheet are stored in one more line
    const numberOfLines = isBetweenHeaders(borderType, dimension) ? size : size + 1;
    return ["default", ...range(0, numberOfLines)];
  }

  private onDeleteSheet(cmd: { sheetId: UID }) {
    this.history.update("bordersTop", cmd.sheetId, undefined);
    this.history.update("bordersLeft", cmd.sheetId, undefined);
    this.history.update("defaultTop", cmd.sheetId, undefined);
    this.history.update("defaultLeft", cmd.sheetId, undefined);
  }

  private onDuplicateSheet(cmd: { sheetId: UID; sheetIdTo: UID }) {
    this.history.update("bordersTop", cmd.sheetIdTo, deepCopy(this["bordersTop"][cmd.sheetId]));
    this.history.update("bordersLeft", cmd.sheetIdTo, deepCopy(this["bordersLeft"][cmd.sheetId]));
    this.history.update("defaultTop", cmd.sheetIdTo, deepCopy(this["defaultTop"][cmd.sheetId]));
    this.history.update("defaultLeft", cmd.sheetIdTo, deepCopy(this["defaultLeft"][cmd.sheetId]));
  }

  private onSetBordersOnTarget(cmd: SetBorderTargetCommand) {
    if (!cmd.border) {
      this.setBorders(cmd.sheetId, cmd.target, "clear", undefined);
      return;
    }
    if (cmd.border.left !== undefined) {
      this.setBoundaryBorder(
        "LEFT",
        cmd.sheetId,
        cmd.target.map(leftCol),
        cmd.border.left,
        "internal"
      );
      this.setBorder(
        "LEFT",
        cmd.sheetId,
        cmd.target.map((z) => extendZone(z, "left", -1)),
        deepEquals(cmd.border.left, cmd.border.right)
          ? both(cmd.border.left)
          : internal(cmd.border.left)
      );
      if (cmd.border.right !== undefined) {
        this.setBoundaryBorder(
          "LEFT",
          cmd.sheetId,
          cmd.target.map(rightCol),
          cmd.border.right,
          "external"
        );
      }
    } else if (cmd.border.right !== undefined) {
      this.setBorder(
        "LEFT",
        cmd.sheetId,
        cmd.target.map((z) => extendZone(z, "left", -1)).filter(isZoneOrdered),
        external(cmd.border.right)
      );
      this.setBoundaryBorder(
        "LEFT",
        cmd.sheetId,
        cmd.target.map(rightCol),
        cmd.border.right,
        "external"
      );
    }

    if (cmd.border.top !== undefined) {
      this.setBoundaryBorder(
        "TOP",
        cmd.sheetId,
        cmd.target.map(topRow),
        cmd.border.top,
        "internal"
      );
      this.setBorder(
        "TOP",
        cmd.sheetId,
        cmd.target.map((z) => extendZone(z, "top", -1)),
        deepEquals(cmd.border.top, cmd.border.bottom)
          ? both(cmd.border.top)
          : internal(cmd.border.top)
      );
      if (cmd.border.bottom !== undefined) {
        this.setBoundaryBorder(
          "TOP",
          cmd.sheetId,
          cmd.target.map(bottomRow),
          cmd.border.bottom,
          "external"
        );
      }
    } else if (cmd.border.bottom !== undefined) {
      this.setBorder(
        "TOP",
        cmd.sheetId,
        cmd.target.map((z) => extendZone(z, "top", -1)).filter(isZoneOrdered),
        external(cmd.border.bottom)
      );
      this.setBoundaryBorder(
        "TOP",
        cmd.sheetId,
        cmd.target.map(bottomRow),
        cmd.border.bottom,
        "external"
      );
    }
  }

  private onSetZoneBorders(cmd: SetZoneBordersCommand) {
    if (!cmd.border) {
      return;
    }
    const target = cmd.target.map((zone) => this.getters.expandZone(cmd.sheetId, zone));
    this.setBorders(
      cmd.sheetId,
      target,
      cmd.border.position,
      cmd.border.color === ""
        ? undefined
        : {
            style: cmd.border.style || DEFAULT_BORDER_DESC.style,
            color: cmd.border.color || DEFAULT_BORDER_DESC.color,
          }
    );
  }

  private onSetBorder(cmd: SetBorderCommand) {
    if (cmd.border?.left !== undefined || cmd.border === undefined) {
      this.setCellBorder("LEFT", cmd.sheetId, cmd.col, cmd.row, internal(cmd.border?.left));
    }
    if (cmd.border?.top !== undefined || cmd.border === undefined) {
      this.setCellBorder("TOP", cmd.sheetId, cmd.col, cmd.row, internal(cmd.border?.top));
    }
    if (cmd.border?.right !== undefined || cmd.border === undefined) {
      this.setCellBorder("LEFT", cmd.sheetId, cmd.col + 1, cmd.row, external(cmd.border?.right));
    }
    if (cmd.border?.bottom !== undefined || cmd.border === undefined) {
      this.setCellBorder("TOP", cmd.sheetId, cmd.col, cmd.row + 1, external(cmd.border?.bottom));
    }
  }

  private onAddMerge(cmd: AddMergeCommand) {
    for (const zone of cmd.target) {
      this.mergeBorders(cmd.sheetId, zone);
    }
  }

  private onClearFormatting(cmd: ClearFormattingCommand) {
    this.clearBorders(cmd.sheetId, cmd.target);
  }

  // ---------------------------------------------------------------------------
  // Command Handling
  // ---------------------------------------------------------------------------

  private checkBordersUnchanged(cmd: SetBorderCommand) {
    const currentBorder = this.getCellBorder(cmd);
    const areAllNewBordersUndefined =
      !cmd.border?.bottom && !cmd.border?.left && !cmd.border?.right && !cmd.border?.top;
    if ((!currentBorder && areAllNewBordersUndefined) || deepEquals(currentBorder, cmd.border)) {
      return CommandResult.NoChanges;
    }
    return CommandResult.Success;
  }

  private setBorder(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    zones: Zone[],
    border: BorderDescrInternal
  ) {
    zones = recomputeZones(zones);
    const { numberOfCols, numberOfRows } = this.getters.getSheetSize(sheetId);
    const sheetArea = numberOfCols * numberOfRows;
    for (const zone of zones) {
      const defaultCol = zone.bottom - zone.top + 1 > numberOfRows / 2;
      const defaultRow = zone.right - zone.left + 1 > numberOfCols / 2;
      if (defaultRow && defaultCol && getZoneArea(zone) > sheetArea / 2) {
        this.setSheetBorder(borderType, sheetId, zone, border);
      } else if (defaultCol) {
        this.setColsBorder(borderType, sheetId, zone, border);
      } else if (defaultRow) {
        this.setRowsBorder(borderType, sheetId, zone, border);
      } else {
        this.setCellsBorder(borderType, sheetId, zone, border);
      }
    }
  }

  /**
   * Set one side of the edges on the boundary of a zone. These edges are shared
   * with the cells around the zone: keep their side when it is compatible.
   */
  private setBoundaryBorder(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    zones: Zone[],
    descr: BorderDescr | null,
    side: "internal" | "external"
  ) {
    const border = side === "internal" ? internal(descr) : external(descr);
    const zonesByBorder = new Map<string, { border: BorderDescrInternal; zones: Zone[] }>();
    for (const zone of zones) {
      for (let col = zone.left; col <= zone.right; col++) {
        for (let row = zone.top; row <= zone.bottom; row++) {
          const existing = this.getBorderValue(borderType, sheetId, col, row);
          const merged =
            side === "internal" ? mergeSides(existing, border) : mergeSides(border, existing);
          if (deepEquals(merged, existing)) {
            continue;
          }
          const key = JSON.stringify(merged);
          let group = zonesByBorder.get(key);
          if (!group) {
            group = { border: merged!, zones: [] };
            zonesByBorder.set(key, group);
          }
          // extend the last zone of the group when the cell follows it on the line
          const last = group.zones.at(-1);
          if (last && last.left === col && last.right === col && last.bottom === row - 1) {
            last.bottom = row;
          } else if (last && last.top === row && last.bottom === row && last.right === col - 1) {
            last.right = col;
          } else {
            group.zones.push({ left: col, right: col, top: row, bottom: row });
          }
        }
      }
    }
    for (const group of zonesByBorder.values()) {
      this.setBorder(borderType, sheetId, group.zones, group.border);
    }
  }

  private setSheetBorder(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    zone: Zone,
    border: BorderDescrInternal
  ) {
    this.clearCellsBorder(borderType, sheetId, zone);
    const sheetZone = this.getters.getSheetZone(sheetId);
    const horizontalZone = extendZone(
      this.getters.getRowsZone(sheetId, zone.top, zone.bottom),
      "right",
      1
    );
    const externalHorizontalZones = recomputeZones([horizontalZone], [zone]);
    let defaults = this.getDefaultBorderInCell(borderType, sheetId, externalHorizontalZones, {
      sheet: true,
      row: true,
    });
    const verticalZone = extendZone(
      this.getters.getColsZone(sheetId, zone.left, zone.right),
      "bottom",
      1
    );
    const externalVerticalZones = recomputeZones([verticalZone], [zone]);
    defaults = defaults.concat(
      this.getDefaultBorderInCell(borderType, sheetId, externalVerticalZones, {
        sheet: true,
        col: true,
      })
    );
    const externalCornerZones = recomputeZones(
      [extendZone(extendZone(sheetZone, "right", 1), "bottom", 1)],
      [horizontalZone, verticalZone]
    );
    defaults = defaults.concat(
      this.getDefaultBorderInCell(borderType, sheetId, externalCornerZones, { sheet: true })
    );
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";
    this.history.update(
      defaultKey,
      sheetId,
      "sheetDefault",
      border === EMPTY_BORDER ? undefined : border
    );
    const rows = Object.keys(this[defaultKey][sheetId]?.rowDefault ?? {});
    for (const rowIdx of rows) {
      const row = parseInt(rowIdx);
      if (zone.top <= row && row <= zone.bottom) {
        this.history.update(defaultKey, sheetId, "rowDefault", row, undefined);
      }
    }
    const cols = Object.keys(this[defaultKey][sheetId]?.colDefault ?? {});
    for (const colIdx of cols) {
      const col = parseInt(colIdx);
      if (zone.left <= col && col <= zone.right) {
        this.history.update(defaultKey, sheetId, "colDefault", col, undefined);
      }
    }
    for (const [position, value] of defaults) {
      this.setCellBorder(borderType, sheetId, position.col, position.row, value);
    }
  }

  private setColsBorder(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    zone: Zone,
    border: BorderDescrInternal
  ) {
    this.clearCellsBorder(borderType, sheetId, zone);
    const leftoverZones = recomputeZones(
      [extendZone(this.getters.getColsZone(sheetId, zone.left, zone.right), "bottom", 1)],
      [zone]
    );
    const defaults = this.getDefaultBorderInCell(borderType, sheetId, leftoverZones, {
      sheet: true,
      col: true,
    });
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";
    const rowOverlap = Object.keys(this[defaultKey][sheetId]?.rowDefault ?? {});
    const colBorder = deepEquals(border, this[defaultKey][sheetId]?.sheetDefault)
      ? undefined
      : border;
    for (let col = zone.left; col <= zone.right; col++) {
      this.history.update(defaultKey, sheetId, "colDefault", col, colBorder);
      for (const rowIndex of rowOverlap) {
        const row = parseInt(rowIndex);
        if (zone.top <= row && row <= zone.bottom) {
          this.setCellBorder(borderType, sheetId, col, row, border);
        }
      }
    }
    for (const [position, value] of defaults) {
      this.setCellBorder(borderType, sheetId, position.col, position.row, value);
    }
  }

  private setRowsBorder(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    zone: Zone,
    border: BorderDescrInternal
  ) {
    this.clearCellsBorder(borderType, sheetId, zone);
    const leftoverZones = recomputeZones(
      [extendZone(this.getters.getRowsZone(sheetId, zone.top, zone.bottom), "right", 1)],
      [zone]
    );
    const defaults = this.getDefaultBorderInCell(borderType, sheetId, leftoverZones, {
      sheet: true,
      col: true,
      row: true,
    });
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";
    for (let row = zone.top; row <= zone.bottom; row++) {
      this.history.update(defaultKey, sheetId, "rowDefault", row, border);
    }
    for (const [position, value] of defaults) {
      this.setCellBorder(borderType, sheetId, position.col, position.row, value);
    }
  }

  private setCellsBorder(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    zone: Zone,
    border: BorderDescrInternal
  ) {
    for (let col = zone.left; col <= zone.right; col++) {
      for (let row = zone.top; row <= zone.bottom; row++) {
        this.setCellBorder(borderType, sheetId, col, row, border);
      }
    }
  }

  private setCellBorder(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    col: HeaderIndex,
    row: HeaderIndex,
    border: BorderDescrInternal
  ) {
    const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";
    this.history.update(borderKey, sheetId, col, row, border);
  }

  private clearBorders(sheetId: UID, zones: Zone[]) {
    this.clearBorder(
      "LEFT",
      sheetId,
      zones.map((zone) => extendZone(zone, "right", 1))
    );
    this.clearBorder(
      "TOP",
      sheetId,
      zones.map((zone) => extendZone(zone, "bottom", 1))
    );
  }

  private clearBorder(borderType: "LEFT" | "TOP", sheetId: UID, zones: Zone[]) {
    zones = recomputeZones(zones);
    const { numberOfCols, numberOfRows } = this.getters.getSheetSize(sheetId);
    const sheetArea = numberOfCols * numberOfRows;
    for (const zone of zones) {
      const defaultCol = zone.bottom - zone.top + 1 > numberOfRows / 2;
      const defaultRow = zone.right - zone.left + 1 > numberOfCols / 2;
      if (defaultRow && defaultCol && getZoneArea(zone) > sheetArea / 2) {
        this.clearSheetBorders(borderType, sheetId, zone);
      } else if (defaultCol) {
        this.clearColsBorders(borderType, sheetId, zone);
      } else if (defaultRow) {
        this.clearRowsBorders(borderType, sheetId, zone);
      } else {
        this.clearZoneBorders(borderType, sheetId, zone);
      }
    }
  }

  private clearSheetBorders(borderType: "LEFT" | "TOP", sheetId: UID, zone: Zone) {
    this.clearZoneInternalCellsBorder(borderType, sheetId, zone);
    const sheetZone = this.getters.getSheetZone(sheetId);
    const horizontalZone = this.getters.getRowsZone(sheetId, zone.top, zone.bottom);
    const externalHorizontalZones = recomputeZones([horizontalZone], [zone]);
    let defaults = this.getDefaultBorderInCell(borderType, sheetId, externalHorizontalZones, {
      sheet: true,
      row: true,
    });
    const verticalZone = this.getters.getColsZone(sheetId, zone.left, zone.right);
    const externalVerticalZones = recomputeZones([verticalZone], [zone]);
    defaults = defaults.concat(
      this.getDefaultBorderInCell(borderType, sheetId, externalVerticalZones, {
        sheet: true,
        col: true,
      })
    );
    const externalCornerZones = recomputeZones([sheetZone], [horizontalZone, verticalZone]);
    defaults = defaults.concat(
      this.getDefaultBorderInCell(borderType, sheetId, externalCornerZones, { sheet: true })
    );
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";
    this.history.update(defaultKey, sheetId, "sheetDefault", undefined);
    const rows = Object.keys(this[defaultKey][sheetId]?.rowDefault ?? {});
    for (const rowIdx of rows) {
      const row = parseInt(rowIdx);
      if (zone.top <= row && row <= zone.bottom) {
        this.history.update(defaultKey, sheetId, "rowDefault", row, undefined);
      }
    }
    const cols = Object.keys(this[defaultKey][sheetId]?.colDefault ?? {});
    for (const colIdx of cols) {
      const col = parseInt(colIdx);
      if (zone.left <= col && col <= zone.right) {
        this.history.update(defaultKey, sheetId, "colDefault", col, undefined);
      }
    }
    for (const [position, value] of defaults) {
      this.setCellBorder(borderType, sheetId, position.col, position.row, value);
    }
  }

  private clearColsBorders(borderType: "LEFT" | "TOP", sheetId: UID, zone: Zone) {
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";
    const rowOverlap = Object.keys(this[defaultKey][sheetId]?.rowDefault ?? {});
    const valuesBeforeClear = rowOverlap.map((row) => ({
      internal: this.getBorderValue(borderType, sheetId, zone.left, parseInt(row)),
      external: this.getBorderValue(borderType, sheetId, zone.right, parseInt(row)),
    }));
    this.clearZoneInternalCellsBorder(borderType, sheetId, zone);
    const leftoverZones = recomputeZones(
      [this.getters.getColsZone(sheetId, zone.left, zone.right)],
      [zone]
    );
    const defaults = this.getDefaultBorderInCell(borderType, sheetId, leftoverZones, {
      sheet: true,
      col: true,
    });
    const sheetDefaults = this[defaultKey][sheetId];
    const colBorder = sheetDefaults?.sheetDefault ? EMPTY_BORDER : undefined;

    for (let col = zone.left; col <= zone.right; col++) {
      const side = borderType === "LEFT" ? sideToRemove(col, zone.left, zone.right) : undefined;
      this.history.update(
        defaultKey,
        sheetId,
        "colDefault",
        col,
        side
          ? removeSide(
              sheetDefaults?.colDefault?.[col] ?? sheetDefaults?.sheetDefault,
              side,
              colBorder
            )
          : colBorder
      );
      for (const [i, rowIndex] of rowOverlap.entries()) {
        const row = parseInt(rowIndex);
        if (zone.top <= row && row <= zone.bottom) {
          this.setCellBorder(
            borderType,
            sheetId,
            col,
            row,
            side ? removeSide(valuesBeforeClear[i][side], side, EMPTY_BORDER)! : EMPTY_BORDER
          );
        }
      }
    }
    for (const [position, value] of defaults) {
      this.setCellBorder(borderType, sheetId, position.col, position.row, value);
    }
  }

  private clearRowsBorders(borderType: "LEFT" | "TOP", sheetId: UID, zone: Zone) {
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";
    const colOverlap = Object.keys(this[defaultKey][sheetId]?.colDefault ?? {});
    const valuesBeforeClear = colOverlap.map((col) => ({
      internal: this.getBorderValue(borderType, sheetId, parseInt(col), zone.top),
      external: this.getBorderValue(borderType, sheetId, parseInt(col), zone.bottom),
    }));
    this.clearZoneInternalCellsBorder(borderType, sheetId, zone);
    const leftoverZones = recomputeZones(
      [this.getters.getRowsZone(sheetId, zone.top, zone.bottom)],
      [zone]
    );
    const defaults = this.getDefaultBorderInCell(borderType, sheetId, leftoverZones, {
      sheet: true,
      col: true,
      row: true,
    });

    const sheetDefaults = this[defaultKey][sheetId];
    const rowBorder =
      sheetDefaults?.sheetDefault || sheetDefaults?.colDefault?.some(isDefined)
        ? EMPTY_BORDER
        : undefined;
    for (let row = zone.top; row <= zone.bottom; row++) {
      const side = borderType === "TOP" ? sideToRemove(row, zone.top, zone.bottom) : undefined;
      this.history.update(
        defaultKey,
        sheetId,
        "rowDefault",
        row,
        side
          ? removeSide(
              sheetDefaults?.rowDefault?.[row] ?? sheetDefaults?.sheetDefault,
              side,
              rowBorder
            )
          : rowBorder
      );
    }

    if (borderType === "TOP") {
      for (const [i, colIndex] of colOverlap.entries()) {
        const col = parseInt(colIndex);
        const colDefault = this[defaultKey][sheetId]?.colDefault?.[col];
        if (!colDefault) {
          continue;
        }
        const { internal, external } = valuesBeforeClear[i];
        this.setCellBorder(
          borderType,
          sheetId,
          col,
          zone.top,
          removeSide(internal, "internal", EMPTY_BORDER)!
        );
        this.setCellBorder(
          borderType,
          sheetId,
          col,
          zone.bottom,
          removeSide(external, "external", EMPTY_BORDER)!
        );
      }
    }

    for (const [position, value] of defaults) {
      this.setCellBorder(borderType, sheetId, position.col, position.row, value);
    }
  }

  private clearZoneBorders(borderType: "LEFT" | "TOP", sheetId: UID, zone: Zone) {
    this.clearZoneInternalCellsBorder(borderType, sheetId, zone);
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";
    const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";

    const rowOverlap = Object.keys(this[defaultKey][sheetId]?.rowDefault ?? {})
      .map((k) => parseInt(k, 10))
      .filter((header) => zone.top <= header && header <= zone.bottom);
    for (const row of rowOverlap) {
      for (let col = zone.left; col <= zone.right; col++) {
        this.history.update(borderKey, sheetId, col, row, EMPTY_BORDER);
      }
    }

    const colOverlap = Object.keys(this[defaultKey][sheetId]?.colDefault ?? {})
      .map((k) => parseInt(k, 10))
      .filter((header) => zone.left <= header && header <= zone.right);

    for (const col of colOverlap) {
      for (let row = zone.top; row <= zone.bottom; row++) {
        this.history.update(borderKey, sheetId, col, row, EMPTY_BORDER);
      }
    }

    if (this[defaultKey][sheetId]?.sheetDefault) {
      for (let col = zone.left; col <= zone.right; col++) {
        for (let row = zone.top; row <= zone.bottom; row++) {
          this.history.update(borderKey, sheetId, col, row, EMPTY_BORDER);
        }
      }
    }
  }

  private clearZoneInternalCellsBorder(borderType: "LEFT" | "TOP", sheetId: UID, zone: Zone) {
    if (borderType === "LEFT") {
      this.clearPartialCellsBorder("LEFT", sheetId, leftCol(zone), "internal");
      this.clearCellsBorder("LEFT", sheetId, extendZone(extendZone(zone, "left", -1), "right", -1));
      this.clearPartialCellsBorder(
        "LEFT",
        sheetId,
        { left: zone.right, right: zone.right, top: zone.top, bottom: zone.bottom },
        "external"
      );
    }
    if (borderType === "TOP") {
      this.clearPartialCellsBorder("TOP", sheetId, topRow(zone), "internal");
      this.clearCellsBorder("TOP", sheetId, extendZone(extendZone(zone, "top", -1), "bottom", -1));
      this.clearPartialCellsBorder(
        "TOP",
        sheetId,
        { left: zone.left, right: zone.right, top: zone.bottom, bottom: zone.bottom },
        "external"
      );
    }
  }

  private clearCellsBorder(borderType: "LEFT" | "TOP", sheetId: UID, zone: Zone) {
    const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";
    for (let col = zone.left; col <= zone.right; col++) {
      for (let row = zone.top; row <= zone.bottom; row++) {
        this.history.update(borderKey, sheetId, col, row, undefined);
      }
    }
  }

  private clearPartialCellsBorder(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    zone: Zone,
    toRemove: "internal" | "external"
  ) {
    const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";
    for (let row = zone.top; row <= zone.bottom; row++) {
      for (let col = zone.left; col <= zone.right; col++) {
        if (this[borderKey][sheetId]?.[col]?.[row]?.internal === toRemove) {
          this.history.update(borderKey, sheetId, col, row, undefined);
        }
      }
    }
  }

  /**
   * Move borders according to the inserted columns.
   * Ensure borders continuity.
   */
  private handleAddColumns(cmd: AddColumnsRowsCommand) {
    // The new columns have already been inserted in the sheet at this point.
    let colLeftOfInsertion: HeaderIndex;
    let colRightOfInsertion: HeaderIndex;
    if (cmd.position === "before") {
      this.shiftBordersHorizontally(cmd.sheetId, cmd.base, cmd.quantity);
      colLeftOfInsertion = cmd.base - 1;
      colRightOfInsertion = cmd.base + cmd.quantity;
    } else {
      this.shiftBordersHorizontally(cmd.sheetId, cmd.base + 1, cmd.quantity);
      colLeftOfInsertion = cmd.base;
      colRightOfInsertion = cmd.base + cmd.quantity + 1;
    }
    this.ensureColumnBorderContinuity(cmd.sheetId, colLeftOfInsertion, colRightOfInsertion);
  }

  /**
   * Move borders according to the inserted rows.
   * Ensure borders continuity.
   */
  private handleAddRows(cmd: AddColumnsRowsCommand) {
    // The new rows have already been inserted at this point.
    let rowAboveInsertion: HeaderIndex;
    let rowBelowInsertion: HeaderIndex;
    if (cmd.position === "before") {
      this.shiftBordersVertically(cmd.sheetId, cmd.base, cmd.quantity);
      rowAboveInsertion = cmd.base - 1;
      rowBelowInsertion = cmd.base + cmd.quantity;
    } else {
      this.shiftBordersVertically(cmd.sheetId, cmd.base + 1, cmd.quantity);
      rowAboveInsertion = cmd.base;
      rowBelowInsertion = cmd.base + cmd.quantity + 1;
    }
    this.ensureRowBorderContinuity(cmd.sheetId, rowAboveInsertion, rowBelowInsertion);
  }

  /**
   * Ensure border continuity between two columns.
   * If the two columns have the same borders (at each row respectively),
   * the same borders are applied to each cell in between.
   */
  private ensureColumnBorderContinuity(
    sheetId: UID,
    leftColumn: HeaderIndex,
    rightColumn: HeaderIndex
  ) {
    for (let row: HeaderIndex = 0; row <= this.getters.getNumberRows(sheetId) + 1; row++) {
      const zone = { left: leftColumn + 1, right: rightColumn - 1, top: row, bottom: row };
      const top = this.getBorderValue("TOP", sheetId, leftColumn, row);
      if (top && deepEquals(top, this.getBorderValue("TOP", sheetId, rightColumn, row))) {
        this.setBorder("TOP", sheetId, [zone], top);
      }
      const before = this.getCellBorder({ sheetId, col: leftColumn, row });
      const after = this.getCellBorder({ sheetId, col: rightColumn, row });
      if (before?.left && deepEquals(before.left, after?.left)) {
        this.setBoundaryBorder("LEFT", sheetId, [zone], before.left, "internal");
      }
      if (before?.right && deepEquals(before.right, after?.right)) {
        const rightEdges = { ...zone, left: zone.left + 1, right: zone.right + 1 };
        this.setBoundaryBorder("LEFT", sheetId, [rightEdges], before.right, "external");
      }
    }
  }

  /**
   * Ensure border continuity between two rows.
   * If the two rows have the same borders (at each column respectively),
   * the same borders are applied to each cell in between.
   */
  private ensureRowBorderContinuity(sheetId: UID, topRow: HeaderIndex, bottomRow: HeaderIndex) {
    for (let col: HeaderIndex = 0; col < this.getters.getNumberCols(sheetId) + 1; col++) {
      const zone = { left: col, right: col, top: topRow + 1, bottom: bottomRow - 1 };
      const left = this.getBorderValue("LEFT", sheetId, col, topRow);
      if (left && deepEquals(left, this.getBorderValue("LEFT", sheetId, col, bottomRow))) {
        this.setBorder("LEFT", sheetId, [zone], left);
      }
      const before = this.getCellBorder({ sheetId, col, row: topRow });
      const after = this.getCellBorder({ sheetId, col, row: bottomRow });
      if (before?.top && deepEquals(before.top, after?.top)) {
        this.setBoundaryBorder("TOP", sheetId, [zone], before.top, "internal");
      }
      if (before?.bottom && deepEquals(before.bottom, after?.bottom)) {
        const bottomEdges = { ...zone, top: zone.top + 1, bottom: zone.bottom + 1 };
        this.setBoundaryBorder("TOP", sheetId, [bottomEdges], before.bottom, "external");
      }
    }
  }

  /**
   * Move borders of a sheet vertically.
   * @param sheetId
   * @param start starting column (included)
   * @param delta how much borders will be moved (negative if moved to the left)
   */
  private shiftBordersVertically(sheetId: UID, start: HeaderIndex, quantity: number) {
    for (const defaultKey of ["defaultTop", "defaultLeft"] as const) {
      const positionValue = Object.entries(this[defaultKey][sheetId]?.rowDefault ?? []);
      if (quantity > 0) {
        positionValue.reverse();
      }
      for (const [rowIndex, value] of positionValue) {
        const row = parseInt(rowIndex);
        if (row < start) {
          continue;
        }
        if (defaultKey === "defaultTop" && row === start) {
          if (quantity < 0) {
            const target = this.defaultTop[sheetId]?.rowDefault?.[row + quantity];
            this.history.update(
              defaultKey,
              sheetId,
              "rowDefault",
              row + quantity,
              mergeSides(target, value)
            );
            this.history.update(defaultKey, sheetId, "rowDefault", row, undefined);
          } else {
            if (value?.internal !== "external") {
              this.history.update(defaultKey, sheetId, "rowDefault", row + quantity, value);
            }
            if (value?.internal === "internal") {
              this.history.update(defaultKey, sheetId, "rowDefault", row, undefined);
            }
          }
          continue;
        }
        this.history.update(defaultKey, sheetId, "rowDefault", row + quantity, value);
        this.history.update(defaultKey, sheetId, "rowDefault", row, undefined);
      }
    }

    for (const borderType of ["LEFT", "TOP"] as const) {
      const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";
      let maxRow = -Infinity;
      for (const col of Object.values(this[borderKey][sheetId] ?? {}).filter(isDefined)) {
        maxRow = Math.max(maxRow, col.length - 1);
      }
      if (start > maxRow) {
        continue;
      }
      let rows;
      if (quantity > 0) {
        rows = rangeIterator(maxRow, start - 1, -1);
      } else {
        rows = rangeIterator(start, maxRow + 1);
      }
      const cols = this.getColumnsWithBorders(borderType, sheetId);
      for (const row of rows) {
        for (const col of cols) {
          const value = this[borderKey][sheetId]?.[col]?.[row];
          if (borderType === "TOP" && row === start) {
            if (quantity < 0) {
              const target = this[borderKey][sheetId]?.[col]?.[row + quantity];
              this.history.update(
                borderKey,
                sheetId,
                col,
                row + quantity,
                mergeSides(target, value)
              );
              this.history.update(borderKey, sheetId, col, row, undefined);
            } else {
              if (value?.internal !== "external") {
                this.history.update(borderKey, sheetId, col, row + quantity, value);
              }
              if (value?.internal === "internal") {
                this.history.update(borderKey, sheetId, col, row, undefined);
              }
            }
            continue;
          }
          this.history.update(borderKey, sheetId, col, row + quantity, value);
          this.history.update(borderKey, sheetId, col, row, undefined);
        }
      }
    }
  }

  /**
   * Move borders of a sheet horizontally.
   * @param sheetId
   * @param start starting column (included)
   * @param delta how much borders will be moved (negative if moved to the left)
   */
  private shiftBordersHorizontally(sheetId: UID, start: HeaderIndex, quantity: number) {
    for (const defaultKey of ["defaultTop", "defaultLeft"] as const) {
      const positionValue = Object.entries(this[defaultKey][sheetId]?.colDefault ?? []);
      if (quantity > 0) {
        positionValue.reverse();
      }
      for (const [colIndex, value] of positionValue) {
        const col = parseInt(colIndex);
        if (col < start) {
          continue;
        }
        if (defaultKey === "defaultLeft" && col === start) {
          if (quantity < 0) {
            const target = this[defaultKey][sheetId]?.colDefault?.[col + quantity];
            this.history.update(
              defaultKey,
              sheetId,
              "colDefault",
              col + quantity,
              mergeSides(target, value)
            );
            this.history.update(defaultKey, sheetId, "colDefault", col, undefined);
            continue;
          }
          if (value?.internal !== "external") {
            this.history.update(defaultKey, sheetId, "colDefault", col + quantity, value);
          }
          if (value?.internal === "internal") {
            this.history.update(defaultKey, sheetId, "colDefault", col, undefined);
          }
          continue;
        }
        this.history.update(defaultKey, sheetId, "colDefault", col + quantity, value);
        this.history.update(defaultKey, sheetId, "colDefault", col, undefined);
      }
    }

    for (const borderType of ["LEFT", "TOP"] as const) {
      const cols = this.getColumnsWithBorders(borderType, sheetId);
      const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";
      if (quantity > 0) {
        cols.reverse();
      }
      for (const col of cols) {
        if (col < start) {
          continue;
        }
        const value = this[borderKey][sheetId]?.[col];
        if (borderType === "LEFT" && col === start) {
          if (quantity < 0) {
            const target = this[borderKey][sheetId]?.[col + quantity];
            const merged: Column<BorderDescrInternal> = [];
            for (const row of new Set([
              ...Object.keys(target ?? {}),
              ...Object.keys(value ?? {}),
            ])) {
              const border = mergeSides(target?.[row], value?.[row]);
              if (border) {
                merged[row] = border;
              }
            }
            this.history.update(borderKey, sheetId, col + quantity, merged);
            this.history.update(borderKey, sheetId, col, undefined);
            continue;
          }
          const { internal, external } = this.splitInternalExternal(value);
          this.history.update(borderKey, sheetId, col + quantity, internal);
          this.history.update(borderKey, sheetId, col, external);
          continue;
        }
        if (value) {
          this.history.update(borderKey, sheetId, col + quantity, value);
          this.history.update(borderKey, sheetId, col, undefined);
        }
      }
    }
  }

  private getColumnsWithBorders(borderType: "LEFT" | "TOP", sheetId: UID): HeaderIndex[] {
    const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";
    const sheetBorders = this[borderKey][sheetId];
    if (!sheetBorders) {
      return [];
    }
    return Object.keys(sheetBorders).map((index) => parseInt(index));
  }

  private splitInternalExternal(borders: Column<BorderDescrInternal>): {
    internal: Column<BorderDescrInternal>;
    external: Column<BorderDescrInternal>;
  } {
    if (!borders || borders.length === 0) {
      return { internal: undefined, external: undefined };
    }
    const internal = [];
    const external = [];
    for (const [key, value] of Object.entries(borders)) {
      if (!value) {
        continue;
      }
      if (value?.internal !== "external") {
        internal[key] = value;
      }
      if (value?.internal !== "internal") {
        external[key] = value;
      }
    }
    return { internal, external };
  }

  /**
   * Compute the borders to add to the given zone merged.
   */
  private mergeBorders(sheetId: UID, zone: Zone) {
    // Adapt external borders
    const { left, right, top, bottom } = zone;
    const leftBorder = this.getBorderValue("LEFT", sheetId, left, top);
    if (leftBorder) {
      this.setBorder("LEFT", sheetId, [leftCol(zone)], leftBorder);
    }
    const topBorder = this.getBorderValue("TOP", sheetId, left, top);
    if (topBorder) {
      this.setBorder("TOP", sheetId, [topRow(zone)], topBorder);
    }
    const rightBorder =
      this.getBorderValue("LEFT", sheetId, right + 1, bottom) ??
      this.getBorderValue("LEFT", sheetId, left + 1, top);
    if (rightBorder) {
      this.setBorder("LEFT", sheetId, [rightCol(zone)], rightBorder);
    }
    const bottomBorder =
      this.getBorderValue("TOP", sheetId, right, bottom + 1) ??
      this.getBorderValue("TOP", sheetId, left, top + 1);
    if (bottomBorder) {
      this.setBorder("TOP", sheetId, [bottomRow(zone)], bottomBorder);
    }
    // Clear inside, hiding the defaults
    this.clearCellsBorderOverDefaults("LEFT", sheetId, extendZone(zone, "left", -1));
    this.clearCellsBorderOverDefaults("TOP", sheetId, extendZone(zone, "top", -1));
  }

  private clearCellsBorderOverDefaults(borderType: "LEFT" | "TOP", sheetId: UID, zone: Zone) {
    this.clearCellsBorder(borderType, sheetId, zone);
    for (let col = zone.left; col <= zone.right; col++) {
      for (let row = zone.top; row <= zone.bottom; row++) {
        if (this.getBorderValue(borderType, sheetId, col, row)) {
          this.setCellBorder(borderType, sheetId, col, row, EMPTY_BORDER);
        }
      }
    }
  }

  /**
   * Set the borders of a zone by computing the borders to add from the given
   * command
   */
  private h(sheetId: UID, zones: Zone[], border: BorderDescr | undefined) {
    const internalZones = zones.map((z) => extendZone(z, "top", -1)).filter(isZoneOrdered);
    this.setBorder("TOP", sheetId, internalZones, both(border));
  }

  private v(sheetId: UID, zones: Zone[], border: BorderDescr | undefined) {
    const internalZones = zones.map((z) => extendZone(z, "left", -1)).filter(isZoneOrdered);
    this.setBorder("LEFT", sheetId, internalZones, both(border));
  }

  private left(sheetId: UID, zones: Zone[], border: BorderDescr | undefined) {
    this.setBorder("LEFT", sheetId, zones.map(leftCol), internal(border));
  }

  private right(sheetId: UID, zones: Zone[], border: BorderDescr | undefined) {
    this.setBorder("LEFT", sheetId, zones.map(rightCol), external(border));
  }

  private top(sheetId: UID, zones: Zone[], border: BorderDescr | undefined) {
    this.setBorder("TOP", sheetId, zones.map(topRow), internal(border));
  }

  private bottom(sheetId: UID, zones: Zone[], border: BorderDescr | undefined) {
    this.setBorder("TOP", sheetId, zones.map(bottomRow), external(border));
  }

  private setBorders(
    sheetId: UID,
    zones: Zone[],
    position: BorderPosition,
    border: BorderDescr | undefined
  ) {
    switch (position) {
      case "h":
        this.h(sheetId, zones, border);
        break;
      case "v":
        this.v(sheetId, zones, border);
        break;
      case "hv":
        this.h(sheetId, zones, border);
        this.v(sheetId, zones, border);
        break;
      case "left":
        this.left(sheetId, zones, border);
        break;
      case "right":
        this.right(sheetId, zones, border);
        break;
      case "top":
        this.top(sheetId, zones, border);
        break;
      case "bottom":
        this.bottom(sheetId, zones, border);
        break;
      case "external":
        this.left(sheetId, zones, border);
        this.right(sheetId, zones, border);
        this.top(sheetId, zones, border);
        this.bottom(sheetId, zones, border);
        break;
      case "clear":
      case "all":
        border = position === "clear" ? undefined : border;
        this.left(sheetId, zones, border);
        this.right(sheetId, zones, border);
        this.top(sheetId, zones, border);
        this.bottom(sheetId, zones, border);
        this.h(sheetId, zones, border);
        this.v(sheetId, zones, border);
        break;
    }
  }

  private getBorderValue(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    col: HeaderIndex,
    row: HeaderIndex
  ): BorderDescrInternal | undefined {
    const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";
    const value = this[borderKey][sheetId]?.[col]?.[row];
    if (value) {
      return value;
    }
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";
    const defaults = this[defaultKey][sheetId];
    return defaults?.rowDefault?.[row] ?? defaults?.colDefault?.[col] ?? defaults?.sheetDefault;
  }

  private getCellSpecificBorder(
    sheetId: UID,
    col: HeaderIndex,
    row: HeaderIndex
  ): BorderOrNull | undefined {
    const left = toDescr(this.bordersLeft[sheetId]?.[col]?.[row], {
      nullOnEmpty: true,
      undefinedIf: "external",
    });
    const right = toDescr(this.bordersLeft[sheetId]?.[col + 1]?.[row], {
      nullOnEmpty: true,
      undefinedIf: "internal",
    });
    const top = toDescr(this.bordersTop[sheetId]?.[col]?.[row], {
      nullOnEmpty: true,
      undefinedIf: "external",
    });
    const bottom = toDescr(this.bordersTop[sheetId]?.[col]?.[row + 1], {
      nullOnEmpty: true,
      undefinedIf: "internal",
    });
    if (left !== undefined || right !== undefined || top !== undefined || bottom !== undefined) {
      return { left, right, top, bottom };
    }
    return undefined;
  }

  private getDefaultBorderInCell(
    borderType: "LEFT" | "TOP",
    sheetId: UID,
    zones: Zone[],
    newHasPriorityOver: { col?: boolean; row?: boolean; sheet?: boolean }
  ): [CellPosition, BorderDescrInternal][] {
    const borderKey = borderType === "LEFT" ? "bordersLeft" : "bordersTop";
    const defaultKey = borderType === "LEFT" ? "defaultLeft" : "defaultTop";

    const defaults: [CellPosition, BorderDescrInternal][] = [];
    for (const position of zones.flatMap((zone) => cellPositions(sheetId, zone))) {
      const cellBorder = this[borderKey][sheetId]?.[position.col]?.[position.row];
      if (cellBorder) {
        continue;
      }
      const rowDefault = this[defaultKey][sheetId]?.rowDefault?.[position.row];
      if (rowDefault) {
        if (newHasPriorityOver.row) {
          defaults.push([position, rowDefault]);
        }
        continue;
      }
      const colDefault = this[defaultKey][sheetId]?.colDefault?.[position.col];
      if (colDefault) {
        if (newHasPriorityOver.col) {
          defaults.push([position, colDefault]);
        }
        continue;
      }
      const sheetDefault = this[defaultKey][sheetId]?.sheetDefault;
      if (sheetDefault) {
        if (newHasPriorityOver.sheet) {
          defaults.push([position, sheetDefault]);
        }
        continue;
      }
      defaults.push([position, EMPTY_BORDER]);
    }
    return defaults;
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  getCellBorder({ sheetId, col, row }: CellPosition): Border | null {
    const left = toDescr(this.getBorderValue("LEFT", sheetId, col, row), undefinedIfExternal);
    const right = toDescr(this.getBorderValue("LEFT", sheetId, col + 1, row), undefinedIfInternal);
    const top = toDescr(this.getBorderValue("TOP", sheetId, col, row), undefinedIfExternal);
    const bottom = toDescr(this.getBorderValue("TOP", sheetId, col, row + 1), undefinedIfInternal);
    if (left || right || top || bottom) {
      return {
        left: left ?? undefined,
        right: right ?? undefined,
        top: top ?? undefined,
        bottom: bottom ?? undefined,
      };
    }
    return null;
  }

  getBordersColors(sheetId: UID): Color[] {
    let colors: Color[] = [];
    const tops = Object.values(this.bordersTop[sheetId] ?? {})
      .filter(isDefined)
      .flatMap((r) => Object.values(r).filter(isDefined))
      .map((b) => b.color);
    colors = colors.concat(tops);

    const lefts = Object.values(this.bordersLeft[sheetId] ?? {})
      .filter(isDefined)
      .flatMap((r) => Object.values(r).filter(isDefined))
      .map((b) => b.color);
    colors = colors.concat(lefts);

    const sheetLeft = this.defaultLeft[sheetId]?.sheetDefault?.color;
    if (sheetLeft) {
      colors.push(sheetLeft);
    }

    const sheetTop = this.defaultTop[sheetId]?.sheetDefault?.color;
    if (sheetTop) {
      colors.push(sheetTop);
    }

    const defaultColLeft = Object.values(this.defaultLeft[sheetId]?.colDefault ?? {})
      .filter(isDefined)
      .map((b) => b.color);
    colors = colors.concat(defaultColLeft);

    const defaultColTop = Object.values(this.defaultTop[sheetId]?.colDefault ?? {})
      .filter(isDefined)
      .map((b) => b.color);
    colors = colors.concat(defaultColTop);

    const defaultRowLeft = Object.values(this.defaultLeft[sheetId]?.rowDefault ?? {})
      .filter(isDefined)
      .map((b) => b.color);
    colors = colors.concat(defaultRowLeft);

    const defaultRowTop = Object.values(this.defaultTop[sheetId]?.rowDefault ?? {})
      .filter(isDefined)
      .map((b) => b.color);
    colors = colors.concat(defaultRowTop);

    return [...new Set(colors)].filter((c) => c);
  }

  getBorderClipboardData(sheetId: UID, zone: Zone) {
    const bordersTop: Column<BorderDescrInternal>[] = [];
    const bordersLeft: Column<BorderDescrInternal>[] = [];

    for (let colIndex = 0; zone.left + colIndex <= zone.right; colIndex++) {
      bordersTop[colIndex] = this.bordersTop[sheetId]?.[zone.left + colIndex]?.slice(
        zone.top,
        zone.bottom + 2
      );
      bordersLeft[colIndex] = this.bordersLeft[sheetId]?.[zone.left + colIndex]?.slice(
        zone.top,
        zone.bottom + 1
      );
    }
    bordersLeft[zone.right + 1 - zone.left] = this.bordersLeft[sheetId]?.[zone.right + 1]?.slice(
      zone.top,
      zone.bottom + 1
    );

    const height = zone.bottom - zone.top + 1;
    for (const column of bordersTop) {
      if (column?.[0]) {
        column[0] = keepSide(column[0], "internal");
      }
      if (column?.[height]) {
        column[height] = keepSide(column[height], "external");
      }
    }
    const lastCol = zone.right + 1 - zone.left;
    bordersLeft[0] = bordersLeft[0]?.map((border) => keepSide(border, "internal"));
    bordersLeft[lastCol] = bordersLeft[lastCol]?.map((border) => keepSide(border, "external"));

    const defaultTop: defaultValue<BorderDescrInternal> = {
      sheetDefault: this.defaultTop[sheetId]?.sheetDefault,
      colDefault: this.defaultTop[sheetId]?.colDefault?.slice(zone.left, zone.right + 1),
      rowDefault: this.defaultTop[sheetId]?.rowDefault?.slice(zone.top, zone.bottom + 2),
    };
    if (defaultTop.rowDefault && defaultTop.rowDefault[0]?.internal === "external") {
      defaultTop.rowDefault[0] = undefined;
    }

    const defaultLeft: defaultValue<BorderDescrInternal> = {
      sheetDefault: this.defaultLeft[sheetId]?.sheetDefault,
      colDefault: this.defaultLeft[sheetId]?.colDefault?.slice(zone.left, zone.right + 2),
      rowDefault: this.defaultLeft[sheetId]?.rowDefault?.slice(zone.top, zone.bottom + 1),
    };
    if (defaultLeft.colDefault && defaultLeft.colDefault[0]?.internal === "external") {
      defaultLeft.colDefault[0] = undefined;
    }

    return {
      bordersTop,
      bordersLeft,
      defaultLeft,
      defaultTop,
    };
  }

  // ---------------------------------------------------------------------------
  // Import/Export
  // ---------------------------------------------------------------------------
  private setOrBoth(
    borderType: "TOP" | "LEFT",
    sheetId: UID,
    dim: "COL" | "ROW",
    index: number,
    border: BorderDescrInternal
  ) {
    const borderDict = borderType === "TOP" ? "defaultTop" : "defaultLeft";
    const dimArray = dim === "COL" ? "colDefault" : "rowDefault";
    const currentBorder = this?.[borderDict]?.[sheetId]?.[dimArray]?.[index];
    if (
      currentBorder &&
      currentBorder.internal !== border.internal &&
      border.style === currentBorder.style &&
      border.color === currentBorder.color
    ) {
      this.history.update(borderDict, sheetId, dimArray, index, both(border));
    } else {
      this.history.update(borderDict, sheetId, dimArray, index, border);
    }
  }

  import(data: WorkbookData) {
    // Borders
    if (Object.keys(data.borders || {}).length) {
      for (const sheet of data.sheets) {
        const sheetId = sheet.id;
        // Default Borders
        if (sheet.defaultBorder) {
          const { sheetDefault, colDefault, rowDefault } = sheet.defaultBorder;
          if (sheetDefault !== undefined) {
            const border = data.borders[sheetDefault];
            this.history.update(
              "defaultLeft",
              sheetId,
              "sheetDefault",
              deepEquals(border.left, border.right)
                ? both(border.left)
                : border.left
                ? internal(border.left)
                : external(border.right)
            );
            this.history.update(
              "defaultTop",
              sheetId,
              "sheetDefault",
              deepEquals(border.top, border.bottom)
                ? both(border.top)
                : border.top
                ? internal(border.top)
                : external(border.bottom)
            );
          }
          for (const [colIndex, borderId] of Object.entries(colDefault ?? {})) {
            if (!borderId) {
              continue;
            }
            const col = parseInt(colIndex);
            const border = data.borders[borderId];
            if (border.left !== undefined) {
              this.setOrBoth("LEFT", sheetId, "COL", col, internal(border.left));
            }
            if (border.right !== undefined) {
              this.setOrBoth("LEFT", sheetId, "COL", col + 1, external(border.right));
            }
            if (border.top !== undefined && border.bottom !== undefined) {
              this.setOrBoth("TOP", sheetId, "COL", col, both(border.top));
            } else if (border.top !== undefined) {
              this.setOrBoth("TOP", sheetId, "COL", col, internal(border.top));
            } else if (border.bottom !== undefined) {
              this.setOrBoth("TOP", sheetId, "COL", col, external(border.bottom));
            }
          }
          for (const [rowIndex, borderId] of Object.entries(rowDefault ?? {})) {
            if (!borderId) {
              continue;
            }
            const row = parseInt(rowIndex);
            const border = data.borders[borderId];
            if (border.left !== undefined && border.right !== undefined) {
              this.setOrBoth("LEFT", sheetId, "ROW", row, both(border.left));
            } else if (border.left !== undefined) {
              this.setOrBoth("LEFT", sheetId, "ROW", row, internal(border.left));
            } else if (border.right !== undefined) {
              this.setOrBoth("LEFT", sheetId, "ROW", row, external(border.right));
            }
            if (border.top !== undefined) {
              this.setOrBoth("TOP", sheetId, "ROW", row, internal(border.top));
            }
            if (border.bottom !== undefined) {
              this.setOrBoth("TOP", sheetId, "ROW", row + 1, external(border.bottom));
            }
          }
        }

        // Cell Borders
        for (const [position, borderId] of iterateItemIdsPositions(sheet.id, sheet.borders)) {
          const { col, row } = position;
          const border = data.borders[borderId];
          if (
            border?.left !== undefined &&
            !keepsExisting(border.left, this.bordersLeft[sheetId]?.[col]?.[row])
          ) {
            if (this.bordersLeft[sheetId]?.[col]?.[row]) {
              this.history.update("bordersLeft", sheetId, col, row, both(border.left));
            } else {
              this.history.update("bordersLeft", sheetId, col, row, internal(border.left));
            }
          }
          if (
            border?.top !== undefined &&
            !keepsExisting(border.top, this.bordersTop[sheetId]?.[col]?.[row])
          ) {
            if (this.bordersTop[sheetId]?.[col]?.[row]) {
              this.history.update("bordersTop", sheetId, col, row, both(border.top));
            } else {
              this.history.update("bordersTop", sheetId, col, row, internal(border.top));
            }
          }
          if (
            border?.right !== undefined &&
            !keepsExisting(border.right, this.bordersLeft[sheetId]?.[col + 1]?.[row])
          ) {
            if (this.bordersLeft[sheetId]?.[col + 1]?.[row]) {
              this.history.update("bordersLeft", sheetId, col + 1, row, both(border.right));
            } else {
              this.history.update("bordersLeft", sheetId, col + 1, row, external(border.right));
            }
          }
          if (
            border?.bottom !== undefined &&
            !keepsExisting(border.bottom, this.bordersTop[sheetId]?.[col]?.[row + 1])
          ) {
            if (this.bordersTop[sheetId]?.[col]?.[row + 1]) {
              this.history.update("bordersTop", sheetId, col, row + 1, both(border.bottom));
            } else {
              this.history.update("bordersTop", sheetId, col, row + 1, external(border.bottom));
            }
          }
        }
      }
    }
    // Merges
    for (const sheetData of data.sheets) {
      if (sheetData.merges) {
        for (const merge of sheetData.merges) {
          this.mergeBorders(sheetData.id, toZone(merge));
        }
      }
    }
  }

  _export(data: WorkbookData, options: { fullBorder: boolean } = { fullBorder: false }) {
    const borders: { [borderId: number]: BorderOrNull } = {};
    for (const sheet of data.sheets) {
      const positionsByBorder: Record<number, CellPosition[]> = {};
      // In Excel, a cell node does not inherit the row or column style: give
      // it its full border.
      for (let col: HeaderIndex = 0; col < sheet.colNumber; col++) {
        for (let row: HeaderIndex = 0; row < sheet.rowNumber; row++) {
          const specificBorders = this.getCellSpecificBorder(sheet.id, col, row);
          if (specificBorders) {
            const border = options.fullBorder
              ? this.getCellBorder({ sheetId: sheet.id, col, row }) ?? {}
              : specificBorders;
            const borderId = getItemId(border, borders);
            const position = { sheetId: sheet.id, col, row };
            positionsByBorder[borderId] ??= [];
            positionsByBorder[borderId].push(position);
          }
        }
      }
      sheet.borders = groupItemIdsByZones(positionsByBorder);
    }

    for (const sheet of data.sheets) {
      const defaults = {
        colDefault: [] as (BorderOrNull | undefined)[],
        rowDefault: [] as (BorderOrNull | undefined)[],
        sheetDefault: {
          left: toDescr(this.defaultLeft[sheet.id]?.sheetDefault, undefinedIfExternal),
          right: toDescr(this.defaultLeft[sheet.id]?.sheetDefault, undefinedIfInternal),
          top: toDescr(this.defaultTop[sheet.id]?.sheetDefault, undefinedIfExternal),
          bottom: toDescr(this.defaultTop[sheet.id]?.sheetDefault, undefinedIfInternal),
        },
      };

      for (const [col, value] of Object.entries(this.defaultTop?.[sheet.id]?.colDefault ?? {})) {
        const descr = toDescr(value, nullOnEmpty);
        if (value?.internal !== "external") {
          defaults.colDefault[col] ??= {};
          defaults.colDefault[col]["top"] = descr;
        }
        if (value?.internal !== "internal") {
          defaults.colDefault[col] ??= {};
          defaults.colDefault[col]["bottom"] = descr;
        }
      }

      for (const [col, value] of Object.entries(this.defaultLeft?.[sheet.id]?.colDefault ?? {})) {
        const descr = toDescr(value, nullOnEmpty);
        if (value?.internal !== "external") {
          defaults.colDefault[col] ??= {};
          defaults.colDefault[col]["left"] = descr;
        }
        if (value?.internal !== "internal") {
          const nextCol = parseInt(col) - 1;
          defaults.colDefault[nextCol] ??= {};
          defaults.colDefault[nextCol]["right"] = descr;
        }
      }

      for (const [row, value] of Object.entries(this.defaultTop?.[sheet.id]?.rowDefault ?? {})) {
        const descr = toDescr(value, nullOnEmpty);
        if (value?.internal !== "external") {
          defaults.rowDefault[row] ??= {};
          defaults.rowDefault[row]["top"] = descr;
        }
        if (value?.internal !== "internal") {
          const nextRow = parseInt(row) - 1;
          defaults.rowDefault[nextRow] ??= {};
          defaults.rowDefault[nextRow]["bottom"] = descr;
        }
      }

      for (const [row, value] of Object.entries(this.defaultLeft?.[sheet.id]?.rowDefault ?? {})) {
        const descr = toDescr(value, nullOnEmpty);
        if (value?.internal !== "external") {
          defaults.rowDefault[row] ??= {};
          defaults.rowDefault[row]["left"] = descr;
        }
        if (value?.internal !== "internal") {
          defaults.rowDefault[row] ??= {};
          defaults.rowDefault[row]["right"] = descr;
        }
      }

      const borderIds = mapToId<BorderOrNull>(defaults, borders);
      if (!isObjectEmptyRecursive(borderIds)) {
        sheet.defaultBorder = borderIds;
      }
    }
    data.borders = borders;
  }

  export(data: WorkbookData) {
    this._export(data);
  }

  exportForExcel(data: ExcelWorkbookData) {
    this._export(data, { fullBorder: true });
    for (const sheet of data.sheets) {
      const defaults = sheet.defaultBorder;
      if (defaults?.sheetDefault === undefined) {
        continue;
      }
      const sheetBorder = data.borders[defaults.sheetDefault];
      for (const headerDefaults of [defaults.colDefault, defaults.rowDefault]) {
        for (const index in headerDefaults) {
          const border = { ...sheetBorder };
          for (const [side, descr] of Object.entries(data.borders[headerDefaults[index]])) {
            if (descr !== undefined) {
              border[side] = descr;
            }
          }
          headerDefaults[index] = getItemId(border, data.borders);
        }
      }
    }
  }
}
