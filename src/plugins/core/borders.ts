import { DEFAULT_BORDER_DESC } from "../../constants";
import {
  getItemId,
  groupItemIdsByZones,
  iterateItemIdsPositions,
<<<<<<< ada8b9dddeb5dc7ae7efc191c4122bb7e065dace
} from "../../helpers/data_normalization";
import { deepCopy, deepEquals, groupConsecutive, isDefined, range } from "../../helpers/misc";
import { recomputeZones } from "../../helpers/recompute_zones";
import { toZone } from "../../helpers/zones";
||||||| 1b49567fd8da0ba5dd555e12724e935e9ac007b4
  range,
  recomputeZones,
  toZone,
} from "../../helpers/index";
=======
  recomputeZones,
  toZone,
} from "../../helpers/index";
>>>>>>> d728822710d02e887e6a45882d313a790ddc9189
import {
  AddColumnsRowsCommand,
  CommandResult,
  CoreCommand,
  SetBorderCommand,
} from "../../types/commands";
import {
  Border,
  BorderDescr,
  BorderPosition,
  CellPosition,
  Color,
  HeaderIndex,
<<<<<<< ada8b9dddeb5dc7ae7efc191c4122bb7e065dace
||||||| 1b49567fd8da0ba5dd555e12724e935e9ac007b4
  SetBorderCommand,
=======
  RemoveColumnsRowsCommand,
  SetBorderCommand,
>>>>>>> d728822710d02e887e6a45882d313a790ddc9189
  UID,
  Zone,
} from "../../types/misc";
import { ExcelWorkbookData, WorkbookData } from "../../types/workbook_data";
import { CorePlugin } from "../core_plugin";

interface BordersPluginState {
  readonly borders: Record<UID, ((Border | undefined)[] | undefined)[] | undefined>;
}
/**
 * Formatting plugin.
 *
 * This plugin manages all things related to a cell look:
 * - borders
 */
export class BordersPlugin extends CorePlugin<BordersPluginState> implements BordersPluginState {
  static getters = ["getCellBorder", "getBordersColors"] as const;

  public readonly borders: BordersPluginState["borders"] = {};

  // ---------------------------------------------------------------------------
  // Command Handling
  // ---------------------------------------------------------------------------

  allowDispatch(cmd: CoreCommand) {
    switch (cmd.type) {
      case "SET_BORDER":
        return this.checkBordersUnchanged(cmd);
      default:
        return CommandResult.Success;
    }
  }

  handle(cmd: CoreCommand) {
    switch (cmd.type) {
      case "ADD_MERGE":
        for (const zone of cmd.target) {
          this.addBordersToMerge(cmd.sheetId, zone);
        }
        break;
      case "DUPLICATE_SHEET":
        const borders = this.borders[cmd.sheetId];
        if (borders) {
          // borders is a sparse 2D array.
          // map and slice preserve empty values and do not set `undefined` instead
          const bordersCopy = borders
            .slice()
            .map((col) => col?.slice().map((border) => deepCopy(border)));
          this.history.update("borders", cmd.sheetIdTo, bordersCopy);
        }
        break;
      case "DELETE_SHEET":
        const allBorders = { ...this.borders };
        delete allBorders[cmd.sheetId];
        this.history.update("borders", allBorders);
        break;
      case "SET_BORDER":
        this.setBorder(cmd.sheetId, cmd.col, cmd.row, cmd.border);
        break;
      case "SET_BORDERS_ON_TARGET":
        for (const zone of cmd.target) {
          for (let row = zone.top; row <= zone.bottom; row++) {
            for (let col = zone.left; col <= zone.right; col++) {
              this.setBorder(cmd.sheetId, col, row, cmd.border);
            }
          }
        }
        break;
      case "SET_ZONE_BORDERS":
        if (cmd.border) {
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
        break;
      case "CLEAR_FORMATTING":
        this.clearBorders(cmd.sheetId, cmd.target);
        break;
      case "REMOVE_COLUMNS_ROWS":
        this.handleRemoveColumnsRows(cmd);
        break;
      case "ADD_COLUMNS_ROWS":
        if (cmd.dimension === "COL") {
          this.handleAddColumns(cmd);
        } else {
          this.handleAddRows(cmd);
        }
        break;
    }
  }

  /**
   * Return a copy of a sparse array with `inserted` added at `start`.
   */
  private insertAt<T>(headers: T[], start: number, inserted: T[]): T[] {
    return headers.slice(0, start).concat(inserted, headers.slice(start));
  }

  /**
   * Insert the new columns in the borders.
   * If the two columns around the insertion have the same borders (at each row
   * respectively), the new columns get the same borders.
   */
  private handleAddColumns(cmd: AddColumnsRowsCommand) {
    const { sheetId, base, position, quantity } = cmd;
    const borders = this.borders[sheetId];
    const start = position === "before" ? base : base + 1;
    if (!borders || start >= borders.length) {
      return;
    }
    const left = borders[start - 1];
    const right = borders[start];
    const newColumn: (Border | undefined)[] = [];
    left?.forEach((border, row) => {
      const commonSides = this.getCommonSides(border, right?.[row]);
      if (commonSides) {
        newColumn[row] = commonSides;
      }
    });
    // Borders are updated in place: each cell needs its own object
    const newColumns = Array.from({ length: quantity }, () =>
      newColumn.length ? newColumn.map((border) => ({ ...border })) : undefined
    );
    this.history.update("borders", sheetId, this.insertAt(borders, start, newColumns));
  }

  /**
   * Insert the new rows in the borders.
   * If the two rows around the insertion have the same borders (at each column
   * respectively), the new rows get the same borders.
   */
  private handleAddRows(cmd: AddColumnsRowsCommand) {
    const { sheetId, base, position, quantity } = cmd;
    const borders = this.borders[sheetId];
    if (!borders) {
      return;
    }
    const start = position === "before" ? base : base + 1;
    const newBorders = borders.map((column) => {
      if (!column || start >= column.length) {
        return column;
      }
      const commonSides = this.getCommonSides(column[start - 1], column[start]);
      // Borders are updated in place: each cell needs its own object
      const newCells = Array.from({ length: quantity }, () =>
        commonSides ? { ...commonSides } : undefined
      );
      return this.insertAt(column, start, newCells);
    });
    this.history.update("borders", sheetId, newBorders);
  }

  private removeIndexesFromArray<T>(headers: T[], indexes: number[]): T[] {
    const groups = groupConsecutive([...indexes].sort((a, b) => b - a));
    const result = headers.slice();
    for (const group of groups) {
      result.splice(group[group.length - 1], group.length);
    }
    return result;
  }

  private handleRemoveColumnsRows(cmd: RemoveColumnsRowsCommand) {
    const borders = this.borders[cmd.sheetId];
    if (!borders) {
      return;
    }
    this.history.update(
      "borders",
      cmd.sheetId,
      cmd.dimension === "COL"
        ? this.removeIndexesFromArray(borders, cmd.elements)
        : borders.map((column) =>
            column && column.length ? this.removeIndexesFromArray(column, cmd.elements) : column
          )
    );
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  getCellBorder({ sheetId, col, row }: CellPosition): Border | null {
    const border = this.borders[sheetId]?.[col]?.[row];
    return border?.top || border?.bottom || border?.left || border?.right ? deepCopy(border) : null;
  }

  getBordersColors(sheetId: UID): Color[] {
    const colors: Color[] = [];
    const sheetBorders = this.borders[sheetId];
    if (sheetBorders) {
      for (const borders of sheetBorders.filter(isDefined)) {
        for (const cellBorder of borders) {
          if (cellBorder) {
            for (const direction of ["top", "bottom", "left", "right"] as Array<keyof Border>) {
              const color = cellBorder[direction]?.color;
              if (color) {
                colors.push(color);
              }
            }
          }
        }
      }
    }
    return colors;
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  /**
   * From two borders, return a new border with sides defined in both borders.
   * i.e. the intersection of two borders.
   */
  private getCommonSides(
    border1: Border | undefined,
    border2: Border | undefined
  ): Border | undefined {
    if (!border1 || !border2) {
      return undefined;
    }
    let commonBorder: Border | undefined;
    for (const side of ["top", "bottom", "left", "right"] as const) {
      if (border1[side] && deepEquals(border1[side], border2[side])) {
        commonBorder = { ...commonBorder, [side]: border1[side] };
      }
    }
    return commonBorder;
  }

  /**
   * Set the borders of a cell.
   * It overrides the current border if override === true.
   */
  private setBorder(
    sheetId: UID,
    col: HeaderIndex,
    row: HeaderIndex,
    border?: Border,
    override = true
  ) {
    const maxCol = this.getters.getNumberCols(sheetId) - 1;
    const maxRow = this.getters.getNumberRows(sheetId) - 1;
    if (override || !this.borders[sheetId]?.[col]?.[row]?.left) {
      this.history.update("borders", sheetId, col, row, "left", border?.left);
      if (
        border?.left &&
        col > 0 &&
        !deepEquals(this.borders[sheetId]?.[col - 1]?.[row]?.right, border?.left)
      ) {
        this.history.update("borders", sheetId, col - 1, row, "right", undefined);
      }
    }
    if (override || !this.borders[sheetId]?.[col]?.[row]?.top) {
      this.history.update("borders", sheetId, col, row, "top", border?.top);
      if (
        border?.top &&
        row > 0 &&
        !deepEquals(this.borders[sheetId]?.[col]?.[row - 1]?.bottom, border?.top)
      ) {
        this.history.update("borders", sheetId, col, row - 1, "bottom", undefined);
      }
    }
    if (override || !this.borders[sheetId]?.[col]?.[row]?.right) {
      this.history.update("borders", sheetId, col, row, "right", border?.right);
      if (
        border?.right &&
        col < maxCol &&
        !deepEquals(this.borders[sheetId]?.[col + 1]?.[row]?.left, border?.right)
      ) {
        this.history.update("borders", sheetId, col + 1, row, "left", undefined);
      }
    }
    if (override || !this.borders[sheetId]?.[col]?.[row]?.bottom) {
      this.history.update("borders", sheetId, col, row, "bottom", border?.bottom);
      if (
        border?.bottom &&
        row < maxRow &&
        !deepEquals(this.borders[sheetId]?.[col]?.[row + 1]?.top, border?.bottom)
      ) {
        this.history.update("borders", sheetId, col, row + 1, "top", undefined);
      }
    }
  }

  /**
   * Remove the borders of a zone
   */
  private clearBorders(sheetId: UID, zones: Zone[], eraseBoundaries = false) {
    const maxCol = this.getters.getNumberCols(sheetId) - 1;
    const maxRow = this.getters.getNumberRows(sheetId) - 1;
    for (const zone of recomputeZones(zones)) {
      for (let row = zone.top; row <= zone.bottom; row++) {
        if (eraseBoundaries) {
          if (zone.left > 0) {
            this.history.update("borders", sheetId, zone.left - 1, row, "right", undefined);
          }
          if (zone.right < maxCol) {
            this.history.update("borders", sheetId, zone.right + 1, row, "left", undefined);
          }
        }
        for (let col = zone.left; col <= zone.right; col++) {
          this.history.update("borders", sheetId, col, row, undefined);
          if (eraseBoundaries) {
            if (zone.top > 0) {
              this.history.update("borders", sheetId, col, zone.top - 1, "bottom", undefined);
            }
            if (zone.bottom < maxRow) {
              this.history.update("borders", sheetId, col, zone.bottom + 1, "top", undefined);
            }
          }
        }
      }
    }
  }

  /**
   * Add a border to the existing one to a cell
   */
  private addBorder(sheetId: UID, col: HeaderIndex, row: HeaderIndex, border: Border) {
    this.setBorder(sheetId, col, row, {
      ...this.getCellBorder({ sheetId, col, row }),
      ...border,
    });
  }

  /**
   * Set the borders of a zone by computing the borders to add from the given
   * command
   */
  private setBorders(
    sheetId: UID,
    zones: Zone[],
    position: BorderPosition,
    border: BorderDescr | undefined
  ) {
    if (position === "clear") {
      return this.clearBorders(sheetId, zones, true);
    }
    for (const zone of recomputeZones(zones)) {
      if (position === "all") {
        for (let row = zone.top; row <= zone.bottom; row++) {
          for (let col = zone.left; col <= zone.right; col++) {
            this.addBorder(sheetId, col, row, {
              top: border,
              right: border,
              bottom: border,
              left: border,
            });
          }
        }
      }
      if (position === "h" || position === "hv") {
        if (zone.top === zone.bottom) {
          continue;
        }
        for (let col = zone.left; col <= zone.right; col++) {
          this.addBorder(sheetId, col, zone.top, { bottom: border });
          for (let row = zone.top + 1; row < zone.bottom; row++) {
            this.addBorder(sheetId, col, row, { top: border, bottom: border });
          }
          this.addBorder(sheetId, col, zone.bottom, { top: border });
        }
      }
      if (position === "v" || position === "hv") {
        if (zone.left === zone.right) {
          continue;
        }
        for (let row = zone.top; row <= zone.bottom; row++) {
          this.addBorder(sheetId, zone.left, row, { right: border });
          for (let col = zone.left + 1; col < zone.right; col++) {
            this.addBorder(sheetId, col, row, { left: border, right: border });
          }
          this.addBorder(sheetId, zone.right, row, { left: border });
        }
      }
      if (position === "left" || position === "external") {
        for (let row = zone.top; row <= zone.bottom; row++) {
          this.addBorder(sheetId, zone.left, row, { left: border });
        }
      }
      if (position === "right" || position === "external") {
        for (let row = zone.top; row <= zone.bottom; row++) {
          this.addBorder(sheetId, zone.right, row, { right: border });
        }
      }
      if (position === "top" || position === "external") {
        for (let col = zone.left; col <= zone.right; col++) {
          this.addBorder(sheetId, col, zone.top, { top: border });
        }
      }
      if (position === "bottom" || position === "external") {
        for (let col = zone.left; col <= zone.right; col++) {
          this.addBorder(sheetId, col, zone.bottom, { bottom: border });
        }
      }
    }
  }

  /**
   * Compute the borders to add to the given zone merged.
   */
  private addBordersToMerge(sheetId: UID, zone: Zone) {
    const { left, right, top, bottom } = zone;
    const bordersTopLeft = this.getCellBorder({ sheetId, col: left, row: top });
    const bordersBottomRight = this.getCellBorder({ sheetId, col: right, row: bottom });
    this.clearBorders(sheetId, [zone]);
    if (bordersTopLeft?.top) {
      this.setBorders(sheetId, [{ ...zone, bottom: top }], "top", bordersTopLeft.top);
    }
    if (bordersTopLeft?.left) {
      this.setBorders(sheetId, [{ ...zone, right: left }], "left", bordersTopLeft.left);
    }
    if (bordersBottomRight?.bottom) {
      this.setBorders(sheetId, [{ ...zone, top: bottom }], "bottom", bordersBottomRight.bottom);
    } else if (bordersTopLeft?.bottom) {
      this.setBorders(sheetId, [{ ...zone, top: bottom }], "bottom", bordersTopLeft.bottom);
    }
    if (bordersBottomRight?.right) {
      this.setBorders(sheetId, [{ ...zone, left: right }], "right", bordersBottomRight.right);
    } else if (bordersTopLeft?.right) {
      this.setBorders(sheetId, [{ ...zone, left: right }], "right", bordersTopLeft.right);
    }
  }

  private checkBordersUnchanged(cmd: SetBorderCommand) {
    const currentBorder = this.getCellBorder(cmd);
    const areAllNewBordersUndefined =
      !cmd.border?.bottom && !cmd.border?.left && !cmd.border?.right && !cmd.border?.top;
    if ((!currentBorder && areAllNewBordersUndefined) || deepEquals(currentBorder, cmd.border)) {
      return CommandResult.NoChanges;
    }
    return CommandResult.Success;
  }

  // ---------------------------------------------------------------------------
  // Import/Export
  // ---------------------------------------------------------------------------

  import(data: WorkbookData) {
    // Borders
    if (Object.keys(data.borders || {}).length) {
      for (const sheet of data.sheets) {
        for (const [position, borderId] of iterateItemIdsPositions(sheet.id, sheet.borders)) {
          const { sheetId, col, row } = position;
          const border = data.borders[borderId];
          this.setBorder(sheetId, col, row, border, false);
        }
      }
    }
    // Merges
    for (const sheetData of data.sheets) {
      if (sheetData.merges) {
        for (const merge of sheetData.merges) {
          this.addBordersToMerge(sheetData.id, toZone(merge));
        }
      }
    }
  }

  export(data: WorkbookData) {
    const borders: { [borderId: number]: Border } = {};
    for (const sheet of data.sheets) {
      const positionsByBorder: Record<number, CellPosition[]> = {};
      for (let col: HeaderIndex = 0; col < sheet.colNumber; col++) {
        for (let row: HeaderIndex = 0; row < sheet.rowNumber; row++) {
          const border = this.getCellBorder({ sheetId: sheet.id, col, row });
          if (border) {
            const borderId = getItemId(border, borders);
            const position = { sheetId: sheet.id, col, row };
            positionsByBorder[borderId] ??= [];
            positionsByBorder[borderId].push(position);
          }
        }
      }
      sheet.borders = groupItemIdsByZones(positionsByBorder);
    }
    data.borders = borders;
  }

  exportForExcel(data: ExcelWorkbookData) {
    this.export(data);
  }
}
