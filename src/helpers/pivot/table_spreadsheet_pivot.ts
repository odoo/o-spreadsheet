import { FunctionResultObject, Lazy } from "../../types/misc";
import {
  DimensionTree,
  DimensionTreeNode,
  PivotCollapsedDomains,
  PivotDomain,
  PivotSortedColumn,
  PivotStyle,
  PivotTableCell,
  PivotTableData,
  PivotTableGroup,
} from "../../types/pivot";
import { lazy } from "../misc";
import { PivotAxis } from "./pivot_axis";
import { isParentDomain, sortPivotTree } from "./pivot_domain_helpers";
import { DEFAULT_PIVOT_STYLE, parseDimension, toNormalizedPivotValue } from "./pivot_helpers";

/**
 * Class used to ease the construction of a pivot table.
 * Let's consider the following example, with:
 * - columns groupBy: [sales_team, create_date]
 * - rows groupBy: [continent, city]
 * - measures: [revenues]
 * _____________________________________________________________________________________|   ----|
 * |                |   Sale Team 1             |  Sale Team 2            |             |       |
 * |                |___________________________|_________________________|_____________|       |
 * |                |   May 2020   | June 2020  |  May 2020  | June 2020  |   Total     |       |<---- `cols`
 * |                |______________|____________|____________|____________|_____________|       |   ----|
 * |                |   Revenues   |  Revenues  |  Revenues  |  Revenues  |   Revenues  |       |       |<--- `measureRow`
 * |________________|______________|____________|____________|____________|_____________|   ----|   ----|
 * |Europe          |     25       |     35     |     40     |     30     |     65      |   ----|
 * |    Brussels    |      0       |     15     |     30     |     30     |     30      |       |
 * |    Paris       |     25       |     20     |     10     |     0      |     35      |       |
 * |North America   |     60       |     75     |            |            |     60      |       |<---- `body`
 * |    Washington  |     60       |     75     |            |            |     60      |       |
 * |Total           |     85       |     110    |     40     |     30     |     125     |       |
 * |________________|______________|____________|____________|____________|_____________|   ----|
 *
 * |                |
 * |----------------|
 *         |
 *         |
 *       `rows`
 *
 * `rows` is an array of cells, each cells contains the fields used for the group by and the values for theses fields.
 * Its depth, and so its indentation, is the number of fields.
 * For example:
 *   `Europe`: { fields: ["continent"], values: ["id_of_Europe"]}
 *   `Brussels`: { fields: ["continent", "city"], values: ["id_of_Europe", "id_of_Brussels"]}
 *   `Total`: { fields: [], values: []}
 *
 * `columns` is an double array, first by row and then by cell. So, in this example, it looks like:
 *   [[row1], [row2], [measureRow]]
 *   Each row is dense and indexed by data column: a header sits on the first column it covers,
 *   and the columns it spans are left empty.
 * For example:
 *   `Sale Team 1`: { fields: ["sales_team"], values: ["id_of_SaleTeam1"]}, followed by one empty cell
 *   `May 2020` (the one under Sale Team 2): { fields: ["sales_team", "create_date"], values: ["id_of_SaleTeam2", "May 2020"]}
 *   `Revenues` (the one under Total): { fields: ["measure"], values: ["revenues"]}
 *
 */

export class SpreadsheetPivotTable {
  private readonly columnList: PivotTableGroup[];
  private readonly maxColumnDepth: number;

  private rowList: PivotTableGroup[];
  readonly rowFields: string[];
  readonly measures: string[];
  readonly fieldsType: Record<string, string | undefined>;
  readonly maxRowDepth: number;
  private pivotCells: { [key: string]: PivotTableCell[][] } = {};
  private columnAxis: { [key: string]: PivotAxis } = {};
  private rowAxis: { [key: string]: PivotAxis } = {};
  private rowTree: Lazy<DimensionTree>;
  private colTree: Lazy<DimensionTree>;

  isSorted = false;

  constructor(
    cols: PivotTableGroup[],
    rows: PivotTableGroup[],
    measures: string[],
    fieldsType: Record<string, string | undefined>,
    collapsedDomains: PivotCollapsedDomains = { COL: [], ROW: [] }
  ) {
    this.measures = measures;
    this.fieldsType = fieldsType;

    this.rowList = rows.filter((row) => !this.isParentCollapsed(row, collapsedDomains.ROW));
    this.columnList = cols.filter((col) => !this.isParentCollapsed(col, collapsedDomains.COL));
    this.maxColumnDepth = Math.max(1, ...cols.map((col) => col.fields.length));

    const numberOfRowGroupings = Math.max(...rows.map((row) => row.fields.length));
    const rowAtMaxDepth = rows.find((row) => row.fields.length === numberOfRowGroupings);
    this.rowFields = rowAtMaxDepth ? [...rowAtMaxDepth.fields] : [];
    this.maxRowDepth = Math.max(...this.rowList.map((row) => row.fields.length));
    this.rowTree = lazy(() => this.buildHeaderTree(this.rowList));
    this.colTree = lazy(() => this.buildHeaderTree(this.columnList));
  }

  /**
   * The column headers matrix: one line per column group-by, and a last line
   * for the measures.
   */
  getColumns(style: Required<PivotStyle>): (PivotTableGroup | undefined)[][] {
    return this.getColumnAxis(style).headers;
  }

  private isParentCollapsed(group: PivotTableGroup, collapsedDomains: PivotDomain[]) {
    const domain = this.getDomain(group);
    return collapsedDomains.some((collapsedDomain) => isParentDomain(domain, collapsedDomain));
  }

  /**
   * Get the number of data columns, i.e. one per measure of each column leaf.
   */
  getNumberOfDataColumns(style: Required<PivotStyle>) {
    return this.getColumnAxis(style).size;
  }

  /**
   * The row headers matrix. A compact axis holds them all on a single line,
   * one header per data row.
   */
  getRows(style: Required<PivotStyle>): (PivotTableGroup | undefined)[][] {
    return this.getRowAxis(style).headers;
  }

  /**
   * Get the number of data rows, i.e. one per line of the row axis.
   */
  getNumberOfDataRows(style: Required<PivotStyle>) {
    return this.getRowAxis(style).size;
  }

  private getPivotAxisKey(style: Required<PivotStyle>) {
    return `displayTotals:${style.displayTotals},tabularForm:${style.tabularForm},`;
  }

  private getColumnAxis(style: Required<PivotStyle>) {
    const key = this.getPivotAxisKey(style);
    if (!this.columnAxis[key]) {
      this.columnAxis[key] = new PivotAxis(this.columnList, this.measures, this.maxColumnDepth, {
        shape: "matrix",
        axisHasMeasures: true,
        repeatedHeaders: false,
        grandTotalPosition: "bottomLevel",
        hasGrandTotal: style.displayTotals,
      });
    }
    return this.columnAxis[key];
  }

  private getRowAxis(style: Required<PivotStyle>) {
    const key = this.getPivotAxisKey(style);
    if (!this.rowAxis[key]) {
      this.rowAxis[key] = new PivotAxis(this.rowList, [], this.maxRowDepth, {
        shape: style.tabularForm ? "matrix" : "compact",
        axisHasMeasures: false,
        repeatedHeaders: style.tabularForm,
        grandTotalPosition: "topLevel",
        hasGrandTotal: style.displayTotals,
      });
    }
    return this.rowAxis[key];
  }

  private getSkippedRows(pivotStyle: Required<PivotStyle>) {
    const skippedRows: Set<number> = new Set();
    const colHeadersHeight = this.getColHeadersHeight(pivotStyle);
    if (!pivotStyle.displayColumnHeaders) {
      for (let i = 0; i < colHeadersHeight - 1; i++) {
        skippedRows.add(i);
      }
    }
    if (!pivotStyle.displayMeasuresRow) {
      skippedRows.add(colHeadersHeight - 1);
    }
    return skippedRows;
  }

  getPivotCells(pivotStyle: Required<PivotStyle> = DEFAULT_PIVOT_STYLE): PivotTableCell[][] {
    const key = JSON.stringify(pivotStyle);
    if (!this.pivotCells[key]) {
      const pivotHeight =
        this.getNumberOfDataRows(pivotStyle) + this.getColHeadersHeight(pivotStyle);
      const pivotWidth =
        this.getNumberOfDataColumns(pivotStyle) + this.getRowHeadersWidth(pivotStyle);
      const domainArray: PivotTableCell[][] = [];
      const skippedRows = this.getSkippedRows(pivotStyle);
      for (let col = 0; col < pivotWidth; col++) {
        domainArray.push([]);
        for (let row = 0; row < pivotHeight; row++) {
          if (skippedRows.has(row)) {
            continue;
          }
          const cell = this.getPivotCell(col, row, pivotStyle);
          domainArray[col].push(cell);
        }
      }
      if (domainArray.length === 0) {
        domainArray.push([]);
      }
      this.pivotCells[key] = domainArray;
    }
    return this.pivotCells[key];
  }

  getRowTree() {
    return this.rowTree();
  }

  getColTree() {
    return this.colTree();
  }

  private isSubTotalRow(index: number, style: Required<PivotStyle>) {
    const domain = this.getRowDomain(index, style);
    const maxRowDepth = this.maxRowDepth;
    return domain && domain.length !== maxRowDepth;
  }

  private getPivotCell(col: number, row: number, pivotStyle: Required<PivotStyle>): PivotTableCell {
    const colHeadersHeight = this.getColHeadersHeight(pivotStyle);
    const rowHeadersWidth = this.getRowHeadersWidth(pivotStyle);

    const isTabularForm = pivotStyle.tabularForm;
    const isColHeader = row < colHeadersHeight - 1 && col >= rowHeadersWidth;
    const isMeasureHeader = row === colHeadersHeight - 1 && col >= rowHeadersWidth;
    const isRowHeader = row > colHeadersHeight - 1 && col < rowHeadersWidth;
    const isPivotValue = row > colHeadersHeight - 1 && col >= rowHeadersWidth;
    const isRowGroupName = isTabularForm && row === colHeadersHeight - 2 && col < rowHeadersWidth;

    if (isTabularForm && isRowGroupName) {
      return { type: "ROW_GROUP_NAME", rowField: this.rowFields[col] };
    } else if (isMeasureHeader) {
      const colIndex = col - rowHeadersWidth;
      const domain = this.getColHeaderDomain(colIndex, row, pivotStyle);
      if (!domain) {
        return EMPTY_PIVOT_CELL;
      }
      const measure = domain.at(-1)?.value?.toString() || "";
      return { type: "MEASURE_HEADER", domain: domain.slice(0, -1), measure };
    } else if (isColHeader) {
      const colIndex = col - rowHeadersWidth;
      const domain = this.getColHeaderDomain(colIndex, row, pivotStyle);
      return domain ? { type: "HEADER", domain, dimension: "COL" } : EMPTY_PIVOT_CELL;
    } else if (isRowHeader) {
      const rowIndex = row - colHeadersHeight;
      const domain = this.getRowHeaderDomain(col, rowIndex, pivotStyle);
      return domain ? { type: "HEADER", domain, dimension: "ROW" } : EMPTY_PIVOT_CELL;
    } else if (isPivotValue) {
      const rowIndex = row - colHeadersHeight;
      const colIndex = col - rowHeadersWidth;
      if (!pivotStyle.displayTotals && this.isSubTotalRow(rowIndex, pivotStyle)) {
        return EMPTY_PIVOT_CELL;
      }
      const domain = [
        ...this.getRowDomain(rowIndex, pivotStyle),
        ...this.getColDomain(colIndex, pivotStyle),
      ];
      const measure = this.getColMeasure(colIndex, pivotStyle);
      return { type: "VALUE", domain, measure };
    }

    return EMPTY_PIVOT_CELL;
  }

  private getColHeaderDomain(colIndex: number, row: number, pivotStyle: Required<PivotStyle>) {
    const pivotCol = this.getColumns(pivotStyle)[row][colIndex];
    return pivotCol && this.getDomain(pivotCol);
  }

  private getDomain(group: PivotTableGroup) {
    return group.fields.map((fieldWithGranularity, i) => {
      if (fieldWithGranularity === "measure") {
        return {
          type: "char",
          field: fieldWithGranularity,
          value: toNormalizedPivotValue({ displayName: "measure", type: "char" }, group.values[i]),
        };
      }
      const { fieldName, granularity } = parseDimension(fieldWithGranularity);
      const type = this.fieldsType[fieldName] || "char";
      return {
        type,
        field: fieldWithGranularity,
        value: toNormalizedPivotValue(
          { displayName: fieldName, type, granularity },
          group.values[i]
        ),
      };
    });
  }

  private getRowHeaderDomain(colIndex: number, row: number, pivotStyle: Required<PivotStyle>) {
    const pivotRow = this.getRows(pivotStyle)[colIndex][row];
    return pivotRow && this.getDomain(pivotRow);
  }

  private getRowDomain(rowIndex: number, pivotStyle: Required<PivotStyle>) {
    const { headers } = this.getRowAxis(pivotStyle);
    const row = headers.at(-1)?.[rowIndex];
    return row ? this.getDomain(row) : [];
  }

  private getColDomain(colIndex: number, pivotStyle: Required<PivotStyle>) {
    const { headers } = this.getColumnAxis(pivotStyle);
    const col = headers.at(-1)?.[colIndex];
    return col ? this.getDomain(col).slice(0, -1) : []; // slice to drop the measure
  }

  private getColMeasure(colIndex: number, pivotStyle: Required<PivotStyle>) {
    const { measures } = this.getColumnAxis(pivotStyle);
    return measures[colIndex % measures.length];
  }

  private getRowHeadersWidth(pivotStyle: Required<PivotStyle>) {
    return this.getRowAxis(pivotStyle).headers.length;
  }

  private getColHeadersHeight(pivotStyle: Required<PivotStyle>) {
    return this.getColumns(pivotStyle).length;
  }

  buildHeaderTree(headerList: PivotTableGroup[]): DimensionTree {
    const tree: DimensionTree = [];
    let depth = 0;
    const treesAtDepth: Record<number, DimensionTree> = {};
    treesAtDepth[0] = tree;
    for (const header of headerList) {
      if (header.fields.length === 0 || header.values.length === 0) {
        return tree;
      }
      const headerDepth = header.fields.length - 1;
      const fieldWithGranularity = header.fields[headerDepth];
      const { fieldName, granularity } = parseDimension(fieldWithGranularity);
      const type = this.fieldsType[fieldName] ?? "char";
      const value = toNormalizedPivotValue(
        { displayName: fieldName, type, granularity },
        header.values[headerDepth]
      );
      if (headerDepth > depth) {
        depth = headerDepth;
        treesAtDepth[depth] = [];
        const parentNode = treesAtDepth[depth - 1].at(-1);
        if (parentNode) {
          parentNode.children = treesAtDepth[depth];
        }
      }
      depth = headerDepth;
      const node: DimensionTreeNode = {
        value,
        field: header.fields[headerDepth],
        children: [],
        type: this.fieldsType[fieldName] || "char",
      };
      treesAtDepth[depth].push(node);
    }
    return tree;
  }

  export(): PivotTableData {
    return {
      cols: this.columnList,
      rows: this.rowList,
      measures: this.measures,
      fieldsType: this.fieldsType,
    };
  }

  sort(
    measure: string,
    sortedColumn: PivotSortedColumn,
    getValue: (measure: string, domain: PivotDomain) => FunctionResultObject
  ) {
    if (this.isSorted) {
      return;
    }
    const getSortValue = (measure: string, domain: PivotDomain): number => {
      const rawValue = getValue(measure, domain).value;
      return typeof rawValue === "number" ? rawValue : -Infinity;
    };
    const sortColDomain = sortedColumn.domain;

    const sortFn = (rowDomain1: PivotDomain, rowDomain2: PivotDomain) => {
      const value1 = getSortValue(measure, [...rowDomain1, ...sortColDomain]);
      const value2 = getSortValue(measure, [...rowDomain2, ...sortColDomain]);
      return sortedColumn.order === "asc" ? value1 - value2 : value2 - value1;
    };
    const sortedRowTree = sortPivotTree(this.rowTree(), [], sortFn);
    this.rowTree = lazy(sortedRowTree);
    this.rowList = [...this.rowTreeToRows(sortedRowTree), this.rowList[this.rowList.length - 1]];
    this.isSorted = true;
    // the row layout and the cells derive from the rows, which just changed
    this.rowAxis = {};
    this.pivotCells = {};
  }

  private rowTreeToRows(tree: DimensionTree, parentRow?: PivotTableGroup): PivotTableGroup[] {
    return tree.flatMap((node) => {
      const row: PivotTableGroup = {
        fields: [...(parentRow?.fields || []), node.field],
        values: [...(parentRow?.values || []), node.value],
      };
      return [row, ...this.rowTreeToRows(node.children, row)];
    });
  }

  getNumberOfCells(pivotStyle: Required<PivotStyle>) {
    return this.getNumberOfDataRows(pivotStyle) * this.getNumberOfDataColumns(pivotStyle);
  }

  /**
   * Note: a collapsed group leaves holes in the rows below it, so this only
   * returns every domain of the depth on an expanded table structure.
   */
  getColumnDomainsAtDepth(depth: number, style: Required<PivotStyle>) {
    if (depth < 0 || depth >= this.getColHeadersHeight(style) - 1) {
      return [];
    }
    return this.getColumns(style)
      [depth].filter((col) => col !== undefined)
      .map((col) => this.getDomain(col))
      .filter((d) => d.length);
  }

  getRowDomainsAtDepth(depth: number) {
    if (depth < 0 || depth > this.maxRowDepth) {
      return [];
    }
    return this.rowList
      .filter((row) => row.fields.length === depth + 1)
      .map((row) => this.getDomain(row));
  }

  getPivotTableDimensions(pivotStyle: Required<PivotStyle>) {
    const cells = this.getPivotCells(pivotStyle);
    let numberOfHeaderRows = 0;
    if (pivotStyle.displayColumnHeaders) {
      numberOfHeaderRows = this.getColHeadersHeight(pivotStyle) - 1;
    }
    if (pivotStyle.displayMeasuresRow) {
      numberOfHeaderRows++;
    }

    return {
      numberOfCols: Math.min(
        this.getRowHeadersWidth(pivotStyle) + pivotStyle.numberOfColumns,
        cells.length
      ),
      numberOfRows: Math.min(numberOfHeaderRows + pivotStyle.numberOfRows, cells[0].length),
      numberOfHeaderRows,
    };
  }

  getNumberOfRowGroupBys() {
    return this.maxRowDepth;
  }
}

export const EMPTY_PIVOT_CELL = { type: "EMPTY" } as const;
