import { isEvaluationError } from "../../functions/helpers";
import { lazy } from "../../helpers/misc";
import { getComputedTableStyle } from "../../helpers/table_helpers";
import { EvaluationCommand, UpdateCellCommand } from "../../types/commands";
import { EvaluationError } from "../../types/errors";
import { Border, CellPosition, Lazy, Style, TableId, UID } from "../../types/misc";
import { Table, TableConfig, TableMetaData } from "../../types/table";
import { EvaluationPlugin } from "../evaluation_plugin";

interface ComputedTableStyle {
  styles: Record<number, Record<number, Style | undefined>>;
  borders: Record<number, Record<number, Border | undefined>>;
}

interface TableRuntime {
  config: TableConfig;
  numberOfCols: number;
  numberOfRows: number;
}

export class TableComputedStylePlugin extends EvaluationPlugin {
  static getters = ["getCellTableStyle", "getCellTableBorder"] as const;

  private tableStyles: Record<UID, Record<TableId, Lazy<ComputedTableStyle>>> = {};

  handlers = {
    UPDATE_CELL: this.onUpdateCell,
    EVALUATE_CELLS: this.clearTableStyles,
    "*invalidateEvaluationCommands": this.clearTableStyles,
    "*invalidateTableStyleCommands": this.invalidateTableStylesOfCommand,
  };

  private invalidateTableStylesOfCommand(cmd: EvaluationCommand) {
    if ("sheetId" in cmd) {
      this.invalidateSheetTableStyles(cmd);
    } else {
      this.clearTableStyles();
    }
  }

  private clearTableStyles() {
    this.tableStyles = {};
  }

  private onUpdateCell(cmd: UpdateCellCommand) {
    if ("content" in cmd || "format" in cmd) {
      this.tableStyles = {};
    }
  }

  private invalidateSheetTableStyles(cmd: { sheetId: UID }) {
    delete this.tableStyles[cmd.sheetId];
  }

  finalize() {
    for (const sheetId of this.getters.getSheetIds()) {
      if (!this.tableStyles[sheetId]) {
        this.tableStyles[sheetId] = {};
      }
      for (const table of this.getters.getTables(sheetId)) {
        if (!this.tableStyles[sheetId][table.id]) {
          this.tableStyles[sheetId][table.id] = this.computeTableStyle(sheetId, table);
        }
      }
    }
  }

  getCellTableStyle(position: CellPosition): Style | undefined {
    const table = this.getters.getTable(position);
    if (!table) {
      return undefined;
    }

    try {
      return this.tableStyles[position.sheetId][table.id]().styles[position.col]?.[position.row];
    } catch (e) {
      if (isEvaluationError(e) || e instanceof EvaluationError) {
        return undefined;
      }
      throw e;
    }
  }

  getCellTableBorder(position: CellPosition): Border | undefined {
    const table = this.getters.getTable(position);
    if (!table) {
      return undefined;
    }
    try {
      return this.tableStyles[position.sheetId][table.id]().borders[position.col]?.[position.row];
    } catch (e) {
      if (isEvaluationError(e) || e instanceof EvaluationError) {
        return undefined;
      }
      throw e;
    }
  }

  private computeTableStyle(sheetId: UID, table: Table): Lazy<ComputedTableStyle> {
    return lazy(() => {
      const style = this.getters.getTableStyle(table.config.styleId);
      const tableMetaDataAndConfig = this.getTableMetaData(sheetId, table);
      if (!tableMetaDataAndConfig) {
        return { borders: {}, styles: {} };
      }
      const { tableMetaData, config } = tableMetaDataAndConfig;
      const relativeTableStyle = getComputedTableStyle(config, style, tableMetaData);

      // Return the style with sheet coordinates instead of tables coordinates
      const mapping = this.getTableMapping(sheetId, table);
      const absoluteTableStyle: ComputedTableStyle = { borders: {}, styles: {} };
      for (let col = 0; col < tableMetaData.numberOfCols; col++) {
        const colInSheet = mapping.colMapping[col];
        absoluteTableStyle.borders[colInSheet] = {};
        absoluteTableStyle.styles[colInSheet] = {};

        for (let row = 0; row < tableMetaData.numberOfRows; row++) {
          const rowInSheet = mapping.rowMapping[row];
          absoluteTableStyle.borders[colInSheet][rowInSheet] = relativeTableStyle.borders[col][row];
          absoluteTableStyle.styles[colInSheet][rowInSheet] = relativeTableStyle.styles[col][row];
        }
      }
      return absoluteTableStyle;
    });
  }

  private getTableMetaData(
    sheetId: UID,
    table: Table
  ): { tableMetaData: TableMetaData; config: TableConfig } | undefined {
    const { config, numberOfCols, numberOfRows } = this.getTableRuntimeConfig(sheetId, table);
    if (!table.isPivotTable) {
      const numberOfTotalRows = config.totalRow ? 1 : 0;
      return {
        tableMetaData: { numberOfCols, numberOfRows, mode: "table", numberOfTotalRows },
        config,
      };
    }

    const mainPosition = { sheetId, col: table.range.zone.left, row: table.range.zone.top };
    const pivotInfo = this.getters.getPivotStyleAtPosition(mainPosition);
    if (!pivotInfo) {
      throw new Error("No dynamic pivot info found at pivot table position");
    }
    const pivot = this.getters.getPivot(pivotInfo.pivotId);
    if (!pivot.isValid()) {
      return undefined;
    }
    const pivotStyle = pivotInfo.pivotStyle;
    const maxRowDepth = pivot.getExpandedTableStructure().getNumberOfRowGroupBys();
    const pivotTable = pivot.getCollapsedTableStructure();
    const pivotCells = pivotTable.getPivotCells(pivotStyle);

    const mainSubHeaderRows = new Set<number>();
    const firstAlternatingSubHeaderIndexes = new Set<number>();
    const secondAlternatingSubHeaderIndexes = new Set<number>();
    let numberOfTotalRows = 0;
    const numberOfHeaderCols = pivotTable.getRowHeadersWidth(pivotStyle);
    const measuresInRow = pivotStyle.measurePosition === "row";

    const numberOfTableRows = table.range.zone.bottom - table.range.zone.top + 1;
    let hiddenRowsOffset = 0;
    let isAfterGrandTotalHeader = false;
    for (let row = 0; row < numberOfTableRows; row++) {
      const isRowHidden = this.getters.isRowHidden(sheetId, row + table.range.zone.top);
      const cell = pivotCells[0]?.[row];
      if (!cell) {
        continue;
      }

      // Some grand total rows could have empty headers in tabular form
      if (isAfterGrandTotalHeader || ("domain" in cell && cell.domain.length === 0)) {
        if (!isRowHidden) {
          numberOfTotalRows++;
        }
        isAfterGrandTotalHeader = true;
      }

      if (isRowHidden) {
        hiddenRowsOffset++;
        continue;
      }
      if (isAfterGrandTotalHeader || (cell.type !== "HEADER" && cell.type !== "MEASURE_HEADER")) {
        continue;
      }

      // Skip processing for tabular form as it is handled separately, header style is based on columns not rows
      if (pivotStyle.tabularForm) {
        continue;
      }
      const domainLength = cell.domain.length;
      if (
        (domainLength === 1 && maxRowDepth > 1) ||
        (measuresInRow && maxRowDepth === 1 && cell.type === "HEADER")
      ) {
        mainSubHeaderRows.add(row - hiddenRowsOffset);
      } else if (domainLength % 2 === 0 && maxRowDepth > domainLength) {
        firstAlternatingSubHeaderIndexes.add(row - hiddenRowsOffset);
      } else if (domainLength % 2 === 1 && maxRowDepth > domainLength) {
        secondAlternatingSubHeaderIndexes.add(row - hiddenRowsOffset);
      }
    }

    if (pivotStyle.tabularForm) {
      let hiddenColsOffset = 0;
      for (let col = 0; col < numberOfHeaderCols; col++) {
        const isColHidden = this.getters.isColHidden(sheetId, col + table.range.zone.left);
        if (isColHidden) {
          hiddenColsOffset++;
          continue;
        }

        if (col === 0 && maxRowDepth > 1) {
          mainSubHeaderRows.add(0);
        } else if (col % 2 === 1) {
          firstAlternatingSubHeaderIndexes.add(col - hiddenColsOffset);
        } else if (col % 2 === 0) {
          secondAlternatingSubHeaderIndexes.add(col - hiddenColsOffset);
        }
      }
    }

    const hasMeasureRow =
      config.numberOfHeaders &&
      pivotStyle.displayMeasuresRow &&
      pivotStyle.measurePosition === "col" &&
      !this.getters.isRowHidden(sheetId, config.numberOfHeaders - 1 + table.range.zone.top);
    const tableMetaData: TableMetaData = {
      mode: "pivot",
      numberOfCols,
      numberOfRows,
      mainSubHeaderRows,
      firstAlternatingSubHeaderIndexes,
      secondAlternatingSubHeaderIndexes,
      measureRow: hasMeasureRow ? config.numberOfHeaders - 1 : undefined,
      isTabular: pivotStyle.tabularForm,
      numberOfTotalRows,
    };

    return { tableMetaData, config };
  }

  /**
   * Get the actual table config that will be used to compute the table style. It is different from
   * the config of the table because of hidden rows and columns in the sheet. For example remove the
   * hidden rows from config.numberOfHeaders.
   */
  private getTableRuntimeConfig(sheetId: UID, table: Table): TableRuntime {
    const tableZone = table.range.zone;
    const config = { ...table.config };
    let numberOfCols = tableZone.right - tableZone.left + 1;
    let numberOfRows = tableZone.bottom - tableZone.top + 1;

    for (let row = tableZone.top; row <= tableZone.bottom; row++) {
      if (!this.getters.isRowHidden(sheetId, row)) {
        continue;
      }
      numberOfRows--;

      if (row - tableZone.top < table.config.numberOfHeaders) {
        config.numberOfHeaders--;
        if (config.numberOfHeaders < 0) {
          config.numberOfHeaders = 0;
        }
      }
      if (row === tableZone.bottom) {
        config.totalRow = false;
      }
    }

    for (let col = tableZone.left; col <= tableZone.right; col++) {
      if (!this.getters.isColHidden(sheetId, col)) {
        continue;
      }
      numberOfCols--;

      if (col === tableZone.left) {
        config.firstColumn = false;
      }
      if (col === tableZone.right) {
        config.lastColumn = false;
      }
    }

    return {
      config,
      numberOfCols,
      numberOfRows,
    };
  }

  /**
   * Get a mapping: relative col/row position in the table <=> col/row in the sheet
   */
  private getTableMapping(sheetId: UID, table: Table) {
    const colMapping: Record<number, number> = {};
    const rowMapping: Record<number, number> = {};
    let colOffset = 0;
    let rowOffset = 0;

    const tableZone = table.range.zone;
    for (let col = tableZone.left; col <= tableZone.right; col++) {
      if (this.getters.isColHidden(sheetId, col)) {
        continue;
      }
      colMapping[colOffset] = col;
      colOffset++;
      for (let row = tableZone.top; row <= tableZone.bottom; row++) {
        if (this.getters.isRowHidden(sheetId, row)) {
          continue;
        }
        rowMapping[rowOffset] = row;
        rowOffset++;
      }
    }

    return {
      colMapping,
      rowMapping,
    };
  }
}
