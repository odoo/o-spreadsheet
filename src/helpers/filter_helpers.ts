import { UID } from "..";
import { isMultipleElementMatrix, toScalar } from "../functions/helper_matrices";
import { criterionEvaluatorRegistry } from "../registries/criterion_registry";
import { Getters } from "../types/getters";
import { DEFAULT_LOCALE } from "../types/locale";
import { DataFilterValue } from "../types/table";
import { parseLiteral } from "./cells/cell_evaluation";
import { FieldValue } from "./pivot/spreadsheet_pivot/data_entry_spreadsheet_pivot";
import { toTrimmedLowerCase } from "./text_helper";

/**
 * Returns a predicate determining whether a given value should be filtered out (hidden).
 *
 * The work that only depends on the filter (hidden values set, criterion values
 * evaluation) is done once here rather than for each tested value.
 */
export function getFilterPredicate(
  getters: Getters,
  sheetId: UID,
  filter: DataFilterValue,
  preComputedCriterion?: unknown
): (data: FieldValue) => boolean {
  if (filter.filterType === "values") {
    const hiddenValues = new Set(filter.hiddenValues?.map(toTrimmedLowerCase));
    return (data) => hiddenValues.has(toTrimmedLowerCase(data.formattedValue));
  }
  if (filter.type === "none") {
    return () => false;
  }
  const evaluator = criterionEvaluatorRegistry.get(filter.type);

  const evaluatedCriterionValues = filter.values.map((value) => {
    if (!value.startsWith("=")) {
      return parseLiteral(value, DEFAULT_LOCALE);
    }
    return getters.evaluateFormula(sheetId, value) ?? "";
  });
  if (evaluatedCriterionValues.some(isMultipleElementMatrix)) {
    return () => false;
  }
  const evaluatedCriterion = {
    type: filter.type,
    values: evaluatedCriterionValues.map(toScalar),
    dateValue: filter.dateValue,
  };
  return (data) => !evaluator.isValueValid(data.value, evaluatedCriterion, preComputedCriterion);
}
