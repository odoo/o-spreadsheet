import { computed, useProps } from "@odoo/owl";
import { deepCopy } from "../../../helpers/misc";
import { getPivotFilterValues } from "../../../helpers/pivot/spreadsheet_pivot/pivot_filter_values";
import { SpreadsheetPivot } from "../../../helpers/pivot/spreadsheet_pivot/spreadsheet_pivot";
import {
  CriterionFilter,
  DataFilterValue,
  filterDateCriterionOperators,
  filterNumberCriterionOperators,
  filterTextCriterionOperators,
} from "../../../types/table";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { SidePanelCollapsible } from "../../side_panel/components/collapsible/side_panel_collapsible";
import { FilterDraft } from "../filter_draft";
import { FilterMenuCriterion } from "../filter_menu_criterion/filter_menu_criterion";
import { FilterMenuValueList } from "../filter_menu_value_list/filter_menu_value_list";

type CriterionCategory = "char" | "boolean" | "integer" | "datetime";

export class PivotFilterMenu extends OSComponent {
  static template = "o-spreadsheet-PivotFilterMenu";

  static components = { FilterMenuValueList, SidePanelCollapsible, FilterMenuCriterion };

  protected props = useProps({
    onClosed: types.function().optional(),
    onConfirmed: types.function<(updatedCriterionValue: DataFilterValue) => void>(),
  });

  private pivotId = useProps.static("pivotId", types.UID());
  private filter = useProps.static("filter", types.PivotFilter());

  private criterionCategory = this.getCriterionCategory();

  private source = computed(() => ({
    values: getPivotFilterValues(this.getPivot(), this.filter),
    criterion: this.getSavedCriterion(),
  }));

  private draft = new FilterDraft(this.source);

  values = this.draft.values;
  criterion = this.draft.criterion;

  private getCriterionCategory(): CriterionCategory {
    const fields = this.getPivot().getFields();
    const criterionCategory = fields[this.filter.fieldName]?.type;
    return (criterionCategory || "char") as CriterionCategory;
  }

  private getPivot(): SpreadsheetPivot {
    const pivot = this.model().getters.getPivot(this.pivotId);
    if (pivot.type !== "SPREADSHEET") {
      throw new Error("Filters are only available on spreadsheet pivot table");
    }
    return pivot as SpreadsheetPivot;
  }

  onCheckValues(strings: string[], checked: boolean) {
    this.draft.setChecked(strings, checked);
  }

  onCriterionChanged(criterion: CriterionFilter) {
    this.draft.setCriterion(criterion);
  }

  confirm() {
    const pendingFilter = this.draft.pendingFilter();
    if (pendingFilter) {
      this.props.onConfirmed(pendingFilter);
    }
    this.props.onClosed?.();
  }

  get criterionOperators() {
    if (this.criterionCategory === "datetime") {
      return filterDateCriterionOperators;
    } else if (this.criterionCategory === "integer") {
      return filterNumberCriterionOperators;
    }
    return filterTextCriterionOperators;
  }

  cancel() {
    this.props.onClosed?.();
  }

  get isCriterionFilter() {
    return this.filter.filterType === "criterion";
  }

  private getSavedCriterion(): CriterionFilter {
    return this.filter.filterType === "criterion"
      ? deepCopy(this.filter)
      : { filterType: "criterion", type: "none", values: [] };
  }
}
