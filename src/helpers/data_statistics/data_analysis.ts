import { NUMBER_OR_PERCENTAGE } from "../../constants";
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

export function analyzeColumns(zones: Zone[], getters: Getters): ColumnAnalysis[] {
  const columns = getZonesByColumns(zones)
    .map((zone) => analyzeColumn(zone, getters))
    .filter((c) => c.type !== "empty");
  const isNum = (col: ColumnAnalysis) => (NUMBER_OR_PERCENTAGE.includes(col.type) ? 1 : 0);
  return columns.sort((a, b) => isNum(a) - isNum(b));
}

function analyzeColumn(zone: Zone, getters: Getters): ColumnAnalysis {
  const sheetId = getters.getActiveSheetId();
  const cells = getters
    .getEvaluatedCellsInZone(sheetId, zone)
    .filter((c) => c.type !== CellValueType.empty && c.formattedValue !== "");

  if (!cells.length) {
    return {
      zone,
      type: "empty",
      headerInZone: false,
      rowCount: 0,
      uniqueCount: 0,
      nonEmpty: [],
    };
  }

  const firstCell = cells[0];
  const rest = cells.slice(1);

  let title: string | undefined;
  let dataCells: EvaluatedCell[] = [];
  let headerInZone = false;
  let analyzedZone: Zone = zone;
  const tableHeaderPosition = getColumnTableHeaderPosition(sheetId, zone, getters);

  if (tableHeaderPosition) {
    title = getters.getCellText(tableHeaderPosition) || undefined;
    dataCells = cells.filter((c) => c.position && c.position.row > tableHeaderPosition.row);
    headerInZone = tableHeaderPosition.row >= zone.top && tableHeaderPosition.row <= zone.bottom;
    if (headerInZone) {
      analyzedZone = {
        ...analyzedZone,
        top: tableHeaderPosition.row,
      };
    }
  } else if (
    firstCell.type === CellValueType.text &&
    rest.some((c) => c.type !== CellValueType.text)
  ) {
    //first cell is text AND rest has at least one non-text, non-empty cell
    title = firstCell.value;
    dataCells = rest;
    headerInZone = true;
  } else {
    dataCells = cells;
  }

  const numericValues = dataCells
    .filter((c) => c.type === CellValueType.number)
    .map((c) => c.value);

  const allVals = dataCells.map((c) => String(c.value ?? ""));
  const uniqueCount = new Set(allVals).size;

  return {
    zone: analyzedZone,
    type: computeColumnType(dataCells),
    title,
    headerInZone,
    rowCount: dataCells.length,
    uniqueCount,
    maxValue: numericValues.length
      ? numericValues.reduce((max, v) => (v > max ? v : max), numericValues[0])
      : undefined,
    nonEmpty: dataCells,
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
export function getColumnTableHeaderPosition(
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

//Same row span and empty first rows check already done
export function headerNumberRow(sheetId: UID, zones: Zone[], getters: Getters): number | undefined {
  const tables = getters.getTablesOverlappingZones(sheetId, zones);
  if (tables.length !== 1) {
    return undefined;
  }
  const table = tables[0];
  if (zones[zones.length - 1].bottom > table.range.zone.bottom) {
    for (const zone of zones) {
      const cells = getters
        .getEvaluatedCellsInZone(sheetId, zone)
        .filter((c) => c.type !== CellValueType.empty);
      for (const cell of cells) {
        if (cell.position && !isInside(cell.position.col, cell.position.row, table.range.zone)) {
          return undefined;
        }
      }
    }
  }
  const numberOfHeaders = table.config.numberOfHeaders;
  if (numberOfHeaders === 0) {
    return undefined;
  }
  const headerRow = table.range.zone.top + numberOfHeaders - 1;
  return headerRow >= zones[0].top ? headerRow : undefined;
}
