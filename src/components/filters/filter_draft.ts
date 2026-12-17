import { computed, ReactiveValue, signal } from "@odoo/owl";
import { CriterionFilter, DataFilterValue, FilterValue } from "../../types/table";

export interface FilterDraftSource {
  values: FilterValue[];
  criterion: CriterionFilter;
}

/**
 * What the user changed in a filter menu and did not confirm yet.
 */
export class FilterDraft {
  private checkedValues = signal.Map<string, boolean>();
  private editedCriterion = signal<CriterionFilter | undefined>(undefined);
  private editedType = signal<"values" | "criterion" | undefined>(undefined);

  constructor(private source: ReactiveValue<FilterDraftSource>) {}

  values = computed<FilterValue[]>(() => {
    return this.source().values.map((value) =>
      this.checkedValues().has(value.string)
        ? { string: value.string, checked: this.checkedValues().get(value.string)! }
        : value
    );
  });

  criterion = computed<CriterionFilter>(() => this.editedCriterion() ?? this.source().criterion);

  pendingFilter = computed<DataFilterValue | undefined>(() => {
    switch (this.editedType()) {
      case "values":
        return {
          filterType: "values",
          hiddenValues: this.values()
            .filter((value) => !value.checked)
            .map((value) => value.string),
        };
      case "criterion":
        return this.criterion();
      default:
        return undefined;
    }
  });

  setChecked(values: string[], isCheck: boolean) {
    for (const string of values) {
      this.checkedValues().set(string, isCheck);
    }
    this.editedType.set("values");
  }

  setCriterion(criterion: CriterionFilter) {
    this.editedCriterion.set(criterion);
    this.editedType.set("criterion");
  }

  reset() {
    this.checkedValues().clear();
    this.editedCriterion.set(undefined);
    this.editedType.set(undefined);
  }
}
