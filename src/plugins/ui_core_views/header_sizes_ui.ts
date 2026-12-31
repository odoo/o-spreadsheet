import { DEFAULT_CELL_HEIGHT } from "../../constants";
import {
  deepCopy,
  getAddHeaderStartIndex,
  getDefaultCellHeight,
  insertItemsAtIndex,
  positions,
  range,
  removeIndexesFromArray,
} from "../../helpers";
import { Command } from "../../types";
import { CellPosition, Dimension, HeaderIndex, Immutable, Pixel, UID } from "../../types/misc";
import { UIPlugin } from "../ui_plugin";

interface HeaderSizeState {
  tallestCellInRow: Immutable<Record<UID, Array<CellWithSize | undefined>>>;
}

interface CellWithSize {
  cell: CellPosition;
  size: Pixel;
}

export class HeaderSizeUIPlugin extends UIPlugin<HeaderSizeState> implements HeaderSizeState {
  static getters = ["getRowSize", "getHeaderSize"] as const;

  readonly tallestCellInRow: Immutable<Record<UID, Array<CellWithSize | undefined>>> = {};

  /** Tallest cells of the sheet before a column deletion, while the command is being handled */
  private tallestCellsBeforeDeletion: ReadonlyArray<CellWithSize | undefined> = [];

  private ctx = document.createElement("canvas").getContext("2d")!;

  beforeHandle(cmd: Command) {
    switch (cmd.type) {
      // Ensure rows are updated before "UPDATE_CELL" is dispatched from cell plugin.
      // "UPDATE_CELL" uses the Sheet core plugin to access row data.
      // If "ADD_COLUMNS_ROWS" has not been processed yet by header_sizes_ui,
      // size updates may apply to incorrect (pre-insert) rows.
      case "ADD_COLUMNS_ROWS":
        const addIndex = getAddHeaderStartIndex(cmd.position, cmd.base);
        if (cmd.dimension === "COL") {
          this.shiftTallestCellsOnColumnsAddition(cmd.sheetId, addIndex, cmd.quantity);
          return;
        }
        const newCells = Array(cmd.quantity).fill(undefined);
        const newTallestCells = insertItemsAtIndex(
          this.tallestCellInRow[cmd.sheetId],
          newCells,
          addIndex
        );
        this.history.update("tallestCellInRow", cmd.sheetId, newTallestCells);
        break;
      case "REMOVE_COLUMNS_ROWS":
        if (cmd.dimension === "COL") {
          this.tallestCellsBeforeDeletion = [...this.tallestCellInRow[cmd.sheetId]];
        }
        break;
    }
  }

  handle(cmd: Command) {
    switch (cmd.type) {
      case "START":
      case "UPDATE_LOCALE":
        for (const sheetId of this.getters.getSheetIds()) {
          this.initializeSheet(sheetId);
        }
        break;
      case "CREATE_SHEET": {
        this.initializeSheet(cmd.sheetId);
        break;
      }
      case "DUPLICATE_SHEET": {
        const tallestCells = deepCopy(this.tallestCellInRow[cmd.sheetId]);
        this.history.update("tallestCellInRow", cmd.sheetIdTo, tallestCells);
        break;
      }
      case "DELETE_SHEET":
        const tallestCells = { ...this.tallestCellInRow };
        delete tallestCells[cmd.sheetId];
        this.history.update("tallestCellInRow", tallestCells);
        break;
      case "REMOVE_COLUMNS_ROWS": {
        if (cmd.dimension === "COL") {
          this.updateTallestCellsOnColumnsDeletion(cmd.sheetId, cmd.elements);
          return;
        }
        const tallestCells = removeIndexesFromArray(
          this.tallestCellInRow[cmd.sheetId],
          cmd.elements
        );
        for (const row of this.getRowsNextToDeletedRows(cmd.sheetId, cmd.elements)) {
          tallestCells[row] = this.getRowTallestCell(cmd.sheetId, row);
        }
        this.history.update("tallestCellInRow", cmd.sheetId, tallestCells);
        break;
      }
      case "RESIZE_COLUMNS_ROWS":
        {
          const sheetId = cmd.sheetId;
          if (cmd.dimension === "ROW") {
            for (const row of cmd.elements) {
              const tallestCell = this.getRowTallestCell(sheetId, row);
              this.history.update("tallestCellInRow", sheetId, row, tallestCell);
            }
          } else {
            // Recompute row heights on col size change, they might have changed because of wrapped text
            for (const row of range(0, this.getters.getNumberRows(sheetId))) {
              for (const col of cmd.elements) {
                this.updateRowSizeForCellChange(sheetId, row, col);
              }
            }
          }
        }
        break;
      case "UPDATE_CELL":
        this.updateRowSizeForCellChange(cmd.sheetId, cmd.row, cmd.col);
        break;
      case "ADD_MERGE":
      case "REMOVE_MERGE":
        for (const target of cmd.target) {
          for (const position of positions(target)) {
            this.updateRowSizeForCellChange(cmd.sheetId, position.row, position.col);
          }
        }
    }
    return;
  }

  getRowSize(sheetId: UID, row: HeaderIndex): Pixel {
    return Math.round(
      this.getters.getUserRowSize(sheetId, row) ??
        this.tallestCellInRow[sheetId][row]?.size ??
        DEFAULT_CELL_HEIGHT
    );
  }

  getHeaderSize(sheetId: UID, dimension: Dimension, index: HeaderIndex): Pixel {
    if (this.getters.isHeaderHidden(sheetId, dimension, index)) {
      return 0;
    }
    return dimension === "ROW"
      ? this.getRowSize(sheetId, index)
      : this.getters.getColSize(sheetId, index);
  }

  private shiftTallestCellsOnColumnsAddition(
    sheetId: UID,
    addIndex: HeaderIndex,
    quantity: number
  ) {
    const tallestCells = this.tallestCellInRow[sheetId].map((tallestCell) =>
      tallestCell && tallestCell.cell.col >= addIndex
        ? moveToColumn(tallestCell, tallestCell.cell.col + quantity)
        : tallestCell
    );
    this.history.update("tallestCellInRow", sheetId, tallestCells);
  }

  private updateTallestCellsOnColumnsDeletion(sheetId: UID, deletedColumns: HeaderIndex[]) {
    const deleted = new Set(deletedColumns);
    const tallestCells = this.tallestCellsBeforeDeletion.map((tallestCell, row) => {
      if (!tallestCell) {
        return undefined;
      }
      const col = tallestCell.cell.col;
      if (deleted.has(col)) {
        return this.getRowTallestCell(sheetId, row);
      }
      const shift = [...deleted].filter((deletedCol) => deletedCol < col).length;
      return moveToColumn(tallestCell, col - shift);
    });
    this.tallestCellsBeforeDeletion = [];
    this.history.update("tallestCellInRow", sheetId, tallestCells);
  }

  private getRowsNextToDeletedRows(sheetId: UID, deletedRows: HeaderIndex[]): Set<HeaderIndex> {
    const numberOfRows = this.getters.getNumberRows(sheetId);
    const rows = new Set<HeaderIndex>();
    [...new Set(deletedRows)]
      .sort((a, b) => a - b)
      .forEach((deletedRow, numberOfDeletedRowsBefore) => {
        const nextRow = deletedRow - numberOfDeletedRowsBefore;
        for (const row of [nextRow - 1, nextRow]) {
          if (row >= 0 && row < numberOfRows) {
            rows.add(row);
          }
        }
      });
    return rows;
  }

  private updateRowSizeForCellChange(sheetId: UID, row: HeaderIndex, col: HeaderIndex) {
    const tallestCellInRow = this.tallestCellInRow[sheetId]?.[row];
    if (tallestCellInRow?.cell.col === col) {
      const newTallestCell = this.getRowTallestCell(sheetId, row);
      this.history.update("tallestCellInRow", sheetId, row, newTallestCell);
    }

    const updatedCellHeight = this.getCellHeight({ sheetId, col, row });
    if (updatedCellHeight <= DEFAULT_CELL_HEIGHT) {
      return;
    }

    if (
      (!tallestCellInRow && updatedCellHeight > DEFAULT_CELL_HEIGHT) ||
      (tallestCellInRow && updatedCellHeight > tallestCellInRow.size)
    ) {
      const newTallestCell = { cell: { sheetId, col, row }, size: updatedCellHeight };
      this.history.update("tallestCellInRow", sheetId, row, newTallestCell);
    }
  }

  private initializeSheet(sheetId: UID) {
    const tallestCells: Array<CellWithSize | undefined> = [];
    for (let row = 0; row < this.getters.getNumberRows(sheetId); row++) {
      const tallestCell = this.getRowTallestCell(sheetId, row);
      tallestCells.push(tallestCell);
    }
    this.history.update("tallestCellInRow", sheetId, tallestCells);
  }

  /**
   * Return the height the cell should have in the sheet, which is either DEFAULT_CELL_HEIGHT if the cell is in a multi-row
   * merge, or the height of the cell computed based on its style/content.
   */
  private getCellHeight(position: CellPosition): Pixel {
    if (this.isInMultiRowMerge(position)) {
      return DEFAULT_CELL_HEIGHT;
    }

    const cell = this.getters.getCell(position);

    const colSize = this.getters.getColSize(position.sheetId, position.col);
    return getDefaultCellHeight(this.ctx, cell, this.getters.getLocale(), colSize);
  }

  private isInMultiRowMerge(position: CellPosition): boolean {
    const merge = this.getters.getMerge(position);
    return !!merge && merge.bottom !== merge.top;
  }

  /**
   * Get the tallest cell of a row and its size.
   */
  private getRowTallestCell(sheetId: UID, row: HeaderIndex): CellWithSize | undefined {
    const userRowSize = this.getters.getUserRowSize(sheetId, row);
    if (userRowSize !== undefined) {
      return undefined;
    }

    const cellIds = this.getters.getRowCells(sheetId, row);
    let maxHeight = 0;
    let tallestCell: CellWithSize | undefined = undefined;
    for (let i = 0; i < cellIds.length; i++) {
      const cell = this.getters.getCellById(cellIds[i]);
      if (!cell) {
        continue;
      }
      const position = this.getters.getCellPosition(cell.id);
      const cellHeight = this.getCellHeight(position);

      if (cellHeight > maxHeight && cellHeight > DEFAULT_CELL_HEIGHT) {
        maxHeight = cellHeight;
        tallestCell = { cell: position, size: cellHeight };
      }
    }

    if (tallestCell && tallestCell.size > DEFAULT_CELL_HEIGHT) {
      return tallestCell;
    }

    return undefined;
  }
}

function moveToColumn(tallestCell: CellWithSize, col: HeaderIndex): CellWithSize {
  return { ...tallestCell, cell: { ...tallestCell.cell, col } };
}
