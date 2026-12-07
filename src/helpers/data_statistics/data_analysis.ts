import { CellValueType, EvaluatedCell } from "../../types/cells";
import { Getters } from "../../types/getters";
import { CellPosition, UID, Zone } from "../../types/misc";
import { isDateTimeFormat } from "../format/format";
import { recomputeZones } from "../recompute_zones";
import { getZonesByColumns, isInside } from "../zones";

export type ExtendedColumnType =
  | "error"
  | "number"
  | "percentage"
  | "date"
  | "categorical"
  | "label"
  | "boolean"
  | "empty";

export interface ColumnAnalysis {
  zone: Zone;
  type: ExtendedColumnType;
  title?: string;
  headerInZone: boolean;
  rowCount: number;
  uniqueCount: number;
  maxValue?: number;
  nonEmpty: EvaluatedCell[];
}

export function hasSameRowSpan(zones: Zone[]) {
  const [firstZone, ...otherZones] = recomputeZones(zones);
  return otherZones.every((zone) => zone.top === firstZone.top && zone.bottom === firstZone.bottom);
}

function getColumnRank(col: ColumnAnalysis): number {
  switch (col.type) {
    case "number":
    case "percentage":
      return 0;
    case "date":
      return 1;
    case "categorical":
    case "label":
    case "boolean":
      return 2;
    default:
      return -1;
  }
}

export function analyzeColumns(
  zones: Zone[],
  hasHeader: boolean,
  getters: Getters
): ColumnAnalysis[] {
  const columns = getZonesByColumns(zones)
    .map((zone) => analyzeColumn(zone, hasHeader, getters))
    .filter((c) => c.type !== "empty");
  return columns.sort((a, b) => getColumnRank(b) - getColumnRank(a));
}

function analyzeColumn(zone: Zone, hasHeader: boolean, getters: Getters): ColumnAnalysis {
  const sheetId = getters.getActiveSheetId();
  let cells = getters.getEvaluatedCellsInZone(sheetId, zone);
  if (hasHeader) {
    cells = cells.slice(1);
  }
  cells = cells.filter((c) => c.type !== CellValueType.empty && c.formattedValue !== "");
  if (!cells.length) {
    return {
      zone,
      type: "empty",
      headerInZone: hasHeader,
      rowCount: 0,
      uniqueCount: 0,
      nonEmpty: [],
    };
  }

  let title: string | undefined;
  if (hasHeader) {
    title = getters.getCellText({ sheetId, col: zone.left, row: zone.top }) || undefined;
  } else {
    const tableHeaderPosition = getColumnTableHeaderPosition(sheetId, zone, getters);
    if (tableHeaderPosition) {
      title = getters.getCellText(tableHeaderPosition) || undefined;
    }
  }

  const numericValues = cells.filter((c) => c.type === CellValueType.number).map((c) => c.value);

  const allVals = cells.map((c) => String(c.value ?? ""));
  const uniqueCount = new Set(allVals).size;

  return {
    zone,
    type: computeColumnType(cells),
    title,
    headerInZone: hasHeader,
    rowCount: cells.length,
    uniqueCount,
    maxValue: numericValues.length
      ? numericValues.reduce((max, v) => (v > max ? v : max), numericValues[0])
      : undefined,
    nonEmpty: cells,
  };
}

function computeColumnType(cells: EvaluatedCell[]): ExtendedColumnType {
  if (cells.length === 0) {
    return "empty";
  }
  if (cells.every((c) => c.type === CellValueType.error)) {
    return "error";
  }
  cells = cells.filter((c) => c.type !== CellValueType.error);
  if (cells.every((c) => c.type === CellValueType.boolean)) {
    return "boolean";
  }
  if (
    cells.every((c) => c.type === CellValueType.number && !!c.format && isDateTimeFormat(c.format))
  ) {
    return "date";
  } else if (cells.every((c) => c.type === CellValueType.number)) {
    if (cells.every((c) => c.format?.includes("%"))) {
      return "percentage";
    }
    return "number";
  } else {
    const textVals = cells.filter((c) => c.type === CellValueType.text).map((c) => c.value);

    if (textVals.length > 0) {
      const unique = new Set(textVals).size;
      const ratio = unique / textVals.length;
      return ratio < 0.75 && unique <= 20 ? "categorical" : "label";
    }
  }
  return "empty";
}

/*
 * Get the position of the table header for a given zone.
 * The zone needs to be a single column and all non-empty cells in the zone must be inside the same table.
 */
function getColumnTableHeaderPosition(
  sheetId: UID,
  zone: Zone,
  getters: Getters
): CellPosition | undefined {
  if (zone.left !== zone.right) {
    return undefined;
  }
  const tables = getters.getTablesOverlappingZones(sheetId, [zone]);
  if (tables.length !== 1) {
    return undefined;
  }
  const table = tables[0];
  const firstCell = { sheetId, col: zone.left, row: zone.top };
  const lastCell = { sheetId, col: zone.left, row: zone.bottom };
  if (firstCell.row < table.range.zone.top || lastCell.row > table.range.zone.bottom) {
    const cells = getters
      .getEvaluatedCellsInZone(sheetId, zone)
      .filter((c) => c.type !== CellValueType.empty);
    for (const cell of cells) {
      if (cell.position && !isInside(cell.position.col, cell.position.row, table.range.zone)) {
        return undefined;
      }
    }
  }
  const numberOfHeaders = table.config.numberOfHeaders;
  if (numberOfHeaders === 0) {
    return undefined;
  }
  return { sheetId, col: zone.left, row: table.range.zone.top + numberOfHeaders - 1 };
}

/*
 * When this helper is called, zones have the same top and bottom
 * and empty rows have been removed from the top of the zones.
 */
export function isRowTableHeader(
  sheetId: UID,
  row: number,
  zones: Zone[],
  getters: Getters
): boolean {
  const tables = getters.getTablesOverlappingZones(sheetId, zones);
  if (tables.length === 1 && tables[0].config.numberOfHeaders > 0) {
    const tableHeaderRow = tables[0].range.zone.top + tables[0].config.numberOfHeaders - 1;
    return row === tableHeaderRow;
  }
  return false;
}
