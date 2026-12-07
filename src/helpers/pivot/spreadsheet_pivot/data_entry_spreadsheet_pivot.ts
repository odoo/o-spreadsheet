import { toNumber } from "../../../functions/helpers";
import { CellValue, EvaluatedCell } from "../../../types/cells";
import { DEFAULT_LOCALE } from "../../../types/locale";
import { PivotDimension, PivotTableGroup } from "../../../types/pivot";
import { SpreadsheetPivotTable } from "../table_spreadsheet_pivot";
import { SpreadsheetPivotRuntimeDefinition } from "./runtime_definition_spreadsheet_pivot";

export type FieldName = string;
export type FieldValue = Pick<EvaluatedCell, "type" | "format" | "value" | "formattedValue">;

export type DataEntry = Record<FieldName, FieldValue | undefined>;
export type DataEntries = DataEntry[];

/**
 * This function converts a list of data entry into a spreadsheet pivot table.
 */
export function dataEntriesToSpreadsheetPivotTable(
  dataEntries: DataEntries,
  definition: SpreadsheetPivotRuntimeDefinition,
  mode: "collapsed" | "expanded"
) {
  const measureIds = definition.measures.filter((measure) => !measure.isHidden).map((m) => m.id);

  const rows = dataEntriesToGroups(dataEntries, 0, definition.rows, [], []);
  // Add the total row
  rows.push({ fields: [], values: [] });

  const cols = dataEntriesToGroups(dataEntries, 0, definition.columns, [], []);
  // Add the grand total column
  cols.push({ fields: [], values: [] });

  const fieldsType: Record<string, string> = {};
  for (const columns of definition.columns) {
    fieldsType[columns.fieldName] = columns.type;
  }
  for (const row of definition.rows) {
    fieldsType[row.fieldName] = row.type;
  }
  const collapsedDomains = mode === "collapsed" ? definition.collapsedDomains : undefined;
  return new SpreadsheetPivotTable(cols, rows, measureIds, fieldsType, collapsedDomains);
}

// -----------------------------------------------------------------------------
// ROWS & COLUMNS
// -----------------------------------------------------------------------------

/**
 * Create the groups of a dimension from the data entries, as a depth-first
 * pre-order list. This function is called recursively for each level of the
 * given dimensions.
 */
function dataEntriesToGroups(
  dataEntries: DataEntries,
  index: number,
  dimensions: PivotDimension[],
  fields: string[],
  values: CellValue[]
): PivotTableGroup[] {
  if (index >= dimensions.length) {
    return [];
  }
  const dimension = dimensions[index];
  const groups = groupPivotDataEntriesBy(dataEntries, dimension);
  const orderedKeys = orderDataEntriesKeys(groups, dimension);
  const pivotTableGroups: PivotTableGroup[] = [];
  const _fields = fields.concat(dimension.nameWithGranularity);
  for (const value of orderedKeys) {
    const _values = values.concat(value);
    pivotTableGroups.push({ fields: _fields, values: _values });
    const record = groups[value];
    if (record) {
      pivotTableGroups.push(
        ...dataEntriesToGroups(record, index + 1, dimensions, _fields, _values)
      );
    }
  }
  return pivotTableGroups;
}

// -----------------------------------------------------------------------------
// HELPERS
// -----------------------------------------------------------------------------

/**
 * Group the dataEntries based on the given dimension
 */
export function groupPivotDataEntriesBy(dataEntries: DataEntries, dimension: PivotDimension) {
  return Object.groupBy(dataEntries, keySelector(dimension));
}

/**
 * Function used to identify the key that should be used to group dataEntries
 */
function keySelector(dimension: PivotDimension): (item: DataEntry, index: number) => string {
  const name = dimension.nameWithGranularity;
  return (item) => {
    return `${item[name]?.value ?? null}`;
  };
}

/**
 * Order the keys of the given data entries, based on the given dimension
 */
export function orderDataEntriesKeys(
  groups: Partial<Record<string, DataEntries>>,
  dimension: PivotDimension
): string[] {
  const order = dimension.order;
  const othersGroup = dimension.customGroups?.find((group) => group.isOtherGroup);
  if (!order && !othersGroup) {
    return Object.keys(groups);
  }

  return Object.keys(groups).sort((a: string, b: string) => {
    if (othersGroup && a === othersGroup.name) {
      return 1;
    }
    if (othersGroup && b === othersGroup.name) {
      return -1;
    }
    return order ? compareDimensionValues(dimension, a, b) : 0;
  });
}

/**
 * Function used to compare two values, based on the type of the given dimension.
 * Used to order two values
 */
function compareDimensionValues(dimension: PivotDimension, a: string, b: string): number {
  if (a === "null") {
    return dimension.order === "asc" ? 1 : -1;
  }
  if (b === "null") {
    return dimension.order === "asc" ? -1 : 1;
  }
  if (dimension.type === "integer" || dimension.type === "datetime") {
    return dimension.order === "asc"
      ? toNumber(a, DEFAULT_LOCALE) - toNumber(b, DEFAULT_LOCALE)
      : toNumber(b, DEFAULT_LOCALE) - toNumber(a, DEFAULT_LOCALE);
  }
  return dimension.order === "asc" ? a.localeCompare(b) : b.localeCompare(a);
}
