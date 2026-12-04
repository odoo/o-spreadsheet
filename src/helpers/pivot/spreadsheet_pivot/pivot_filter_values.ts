import { PivotFilter } from "../../../types/pivot";
import { FilterValue } from "../../../types/table";
import { toTrimmedLowerCase } from "../../text_helper";
import { SpreadsheetPivot } from "./spreadsheet_pivot";

/** Distinct values of the filtered field of a spreadsheet pivot, sorted, with their checked state */
export function getPivotFilterValues(pivot: SpreadsheetPivot, filter: PivotFilter): FilterValue[] {
  const field = filter.fieldName;
  const set = new Set<string>();
  const values: (FilterValue & { normalizedValue: string })[] = [];
  for (const dataEntry of pivot.getDataEntries()) {
    const value = dataEntry[field] ? dataEntry[field].formattedValue.toString() : "";
    if (!set.has(value)) {
      values.push({
        string: value,
        checked: filter.filterType === "criterion" ? true : !filter.hiddenValues.includes(value),
        normalizedValue: toTrimmedLowerCase(value),
      });
      set.add(value);
    }
  }
  return values
    .sort((val1, val2) =>
      val1.normalizedValue.localeCompare(val2.normalizedValue, undefined, {
        numeric: true,
        sensitivity: "base",
      })
    )
    .map(({ string, checked }) => ({ string, checked }));
}
