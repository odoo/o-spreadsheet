import { Component, proxy, useProps } from "@odoo/owl";
import { formatValue } from "../../helpers/format/format";
import { deepEquals, range } from "../../helpers/misc";
import { DEFAULT_PIVOT_STYLE, createPivotFormula } from "../../helpers/pivot/pivot_helpers";
import { SpreadsheetPivotTable } from "../../helpers/pivot/table_spreadsheet_pivot";
import { UID } from "../../types/misc";
import { PivotDomain, PivotTableCell } from "../../types/pivot";
import { types } from "../props_validation";
import { Checkbox } from "../side_panel/components/checkbox/checkbox";

const MEASURE_HEADER_STYLE = "color: #756f6f;";
const ROW_HEADER_INDENT = 10; // px, per level of nested group by

interface PivotDialogCell {
  formula: string;
  value: string;
  isMissing: boolean;
  style?: string;
}

interface PivotDialogRow {
  header: PivotDialogCell;
  /** domain of the row header, used to find the parent rows */
  domain: PivotDomain;
  values: PivotDialogCell[];
}

/** A header spanning several columns, as rendered in a single `<th>` */
interface PivotDialogHeaderGroup {
  cell: PivotDialogCell;
  span: number;
}

interface State {
  showMissingValuesOnly: boolean;
}

interface TableData {
  /**
   * Column headers, from the outermost group by to the measures row. Each
   * header row has one cell per data column: a header spanning several columns
   * is repeated for each column it covers, and the repetitions are merged back
   * into a single `<th>` at render time.
   */
  headerRows: PivotDialogCell[][];
  rows: PivotDialogRow[];
}

const EMPTY_CELL: PivotDialogCell = { formula: "", value: "", isMissing: false };

/** Indent the row headers of the nested group bys */
function indentStyle(depth: number) {
  return depth > 1 ? `padding-left: ${(depth - 1) * ROW_HEADER_INDENT}px` : undefined;
}

/** Check whether a data column belongs to the group of a column header */
function isInHeaderGroup(columnDomain: PivotDomain, headerDomain: PivotDomain) {
  return headerDomain.every((node, i) => deepEquals(node, columnDomain[i]));
}

export class PivotHTMLRenderer extends Component {
  static template = "o_spreadsheet.PivotHTMLRenderer";
  static components = { Checkbox };
  protected props = useProps({
    pivotId: types.UID(),
    onCellClicked: types.function<(formula: string) => void>(),
    model: types.Model(),
  });

  private pivot = this.props.model.getters.getPivot(this.props.pivotId);
  data: TableData = {
    headerRows: [],
    rows: [],
  };
  private state: State = proxy({
    showMissingValuesOnly: false,
  });

  setup() {
    const table = this.pivot.getExpandedTableStructure();
    const formulaId = this.props.model.getters.getPivotFormulaId(this.props.pivotId);
    this.data = this.buildTableData(table, formulaId);
  }

  get tracker() {
    const sheetId = this.props.model.getters.getActiveSheetId();
    return this.props.model.getters.getPivotPresenceTracker(this.props.pivotId, sheetId);
  }

  // ---------------------------------------------------------------------
  // Data table creation
  // ---------------------------------------------------------------------

  private buildTableData(table: SpreadsheetPivotTable, formulaId: UID): TableData {
    const pivotCells = table.getPivotCells(DEFAULT_PIVOT_STYLE);
    const { numberOfCols, numberOfRows, numberOfHeaderRows } =
      table.getPivotTableDimensions(DEFAULT_PIVOT_STYLE);
    // the first column holds the row headers, the others hold the data
    const dataColumns = range(1, numberOfCols);

    // the domain of each data column, given by its measure header
    const columnDomains = dataColumns.map((col) => {
      const measureHeader = pivotCells[col][numberOfHeaderRows - 1];
      return measureHeader.type === "MEASURE_HEADER" ? measureHeader.domain : [];
    });

    const headerRows: PivotDialogCell[][] = [];
    for (const row of range(0, numberOfHeaderRows)) {
      let header = EMPTY_CELL;
      let headerDomain: PivotDomain = [];
      headerRows.push(
        dataColumns.map((col, index) => {
          const pivotCell = pivotCells[col][row];
          if (pivotCell.type === "HEADER" || pivotCell.type === "MEASURE_HEADER") {
            header = this.buildCell(pivotCell, formulaId);
            headerDomain = pivotCell.domain;
          } else if (!isInHeaderGroup(columnDomains[index], headerDomain)) {
            // the column is not part of the group of the header on its left:
            // it has no header at this level, e.g. the grand total column is
            // not part of the outermost group bys
            header = EMPTY_CELL;
            headerDomain = [];
          }
          // otherwise the header on the left spans this column
          return header;
        })
      );
    }

    const rows: PivotDialogRow[] = [];
    for (const row of range(numberOfHeaderRows, numberOfRows)) {
      const headerCell = pivotCells[0][row];
      const domain = headerCell.type === "HEADER" ? headerCell.domain : [];
      rows.push({
        header: { ...this.buildCell(headerCell, formulaId), style: indentStyle(domain.length) },
        domain,
        values: dataColumns.map((col) => this.buildCell(pivotCells[col][row], formulaId)),
      });
    }

    return { headerRows, rows };
  }

  private buildCell(pivotCell: PivotTableCell, formulaId: UID): PivotDialogCell {
    const locale = this.props.model.getters.getLocale();
    const formula = createPivotFormula(formulaId, pivotCell);
    switch (pivotCell.type) {
      case "HEADER": {
        const { value, format } = this.pivot.getPivotHeaderValueAndFormat(pivotCell.domain);
        return {
          formula,
          value: formatValue(value, { format, locale }),
          isMissing: !this.tracker?.isHeaderPresent(pivotCell.domain),
        };
      }
      case "MEASURE_HEADER": {
        const { value, format } = this.pivot.getPivotMeasureValue(
          pivotCell.measure,
          pivotCell.domain
        );
        const domain: PivotDomain = [
          ...pivotCell.domain,
          { field: "measure", value: pivotCell.measure, type: "char" },
        ];
        const isMissing = !this.tracker?.isHeaderPresent(domain);
        return {
          formula,
          value: formatValue(value, { format, locale }),
          isMissing,
          style: isMissing ? undefined : MEASURE_HEADER_STYLE,
        };
      }
      case "VALUE": {
        const { value, format } = this.pivot.getPivotCellValueAndFormat(
          pivotCell.measure,
          pivotCell.domain
        );
        return {
          formula,
          value: formatValue(value, { format, locale }),
          isMissing: !this.tracker?.isValuePresent(pivotCell.measure, pivotCell.domain),
        };
      }
      default:
        return EMPTY_CELL;
    }
  }

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------

  /**
   * Retrieve the data to display in the Pivot Table
   * In the case when showMissingValuesOnly is false, the returned value
   * is the complete data
   * In the case when showMissingValuesOnly is true, the returned value is
   * the data which contains only missing values in the rows and cols. In
   * the rows, we also return the parent rows of rows which contains missing
   * values, to give context to the user.
   *
   */
  getTableData(): TableData {
    if (!this.state.showMissingValuesOnly) {
      return this.data;
    }
    const colIndexes = this.getMissingColumnIndexes();
    const rowIndexes = this.getMissingRowIndexes();
    return {
      headerRows: this.data.headerRows.map((headerRow) => colIndexes.map((i) => headerRow[i])),
      rows: rowIndexes.map((i) => ({
        ...this.data.rows[i],
        values: colIndexes.map((j) => this.data.rows[i].values[j]),
      })),
    };
  }

  /**
   * Merge back the columns covered by the same header into a single cell, and
   * drop the columns without any header at this level.
   */
  getHeaderGroups(headerRow: PivotDialogCell[]): PivotDialogHeaderGroup[] {
    const groups: PivotDialogHeaderGroup[] = [];
    for (const cell of headerRow) {
      if (cell === EMPTY_CELL) {
        continue;
      }
      const lastGroup = groups.at(-1);
      if (lastGroup?.cell === cell) {
        lastGroup.span++;
      } else {
        groups.push({ cell, span: 1 });
      }
    }
    return groups;
  }

  // ---------------------------------------------------------------------
  // Missing values
  // ---------------------------------------------------------------------

  /**
   * Indexes of the data columns containing a missing header or a missing value
   */
  private getMissingColumnIndexes(): number[] {
    const numberOfColumns = this.data.headerRows[0]?.length ?? 0;
    return range(0, numberOfColumns).filter(
      (col) =>
        this.data.headerRows.some((headerRow) => headerRow[col].isMissing) ||
        this.data.rows.some((row) => row.values[col].isMissing)
    );
  }

  /**
   * Indexes of the rows containing a missing header or a missing value, with
   * the parents of the latter to give context to the user.
   */
  private getMissingRowIndexes(): number[] {
    const indexes: Set<number> = new Set();
    for (const i of range(0, this.data.rows.length)) {
      const row = this.data.rows[i];
      if (row.header.isMissing) {
        indexes.add(i);
      }
      if (row.values.some((cell) => cell.isMissing)) {
        this.getRowWithItsParents(i).forEach((index) => indexes.add(index));
      }
    }
    return Array.from(indexes).sort((a, b) => a - b);
  }

  /**
   * Retrieve the given row and its parents
   * ex:
   *  Australia
   *    January
   *    February
   * The parent of "January" is "Australia"
   */
  private getRowWithItsParents(index: number): number[] {
    const domain = this.data.rows[index].domain;
    if (domain.length <= 1) {
      return [index];
    }
    const parentDomain = domain.slice(0, -1);
    const parentIndex = this.data.rows.findIndex((row) => deepEquals(row.domain, parentDomain));
    return parentIndex === -1 ? [index] : [index, ...this.getRowWithItsParents(parentIndex)];
  }
}
