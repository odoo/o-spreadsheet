import { useProps } from "@odoo/owl";
import { ComponentConstructor } from "../../../owl3_compatibility_layer";
import {
  criterionComponentRegistry,
  getCriterionValueAndLabels,
} from "../../../registries/criterion_component_registry";
import { _t } from "../../../translation";
import { ValueAndLabel } from "../../../types/misc";
import { CriterionFilter } from "../../../types/table";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { Select } from "../../select/select";

export class FilterMenuCriterion extends OSComponent {
  static template = "o-spreadsheet-FilterMenuCriterion";
  static components = { Select };

  protected props = useProps({
    criterion: types.CriterionFilter(),
    criterionOperators: types.array(types.GenericCriterionType()),
    onCriterionChanged: types.function<(criterion: CriterionFilter) => void>(),
  });

  get criterionOptions(): ValueAndLabel[] {
    return [
      { label: _t("None"), value: "none" },
      ...getCriterionValueAndLabels(new Set(this.props.criterionOperators)),
    ];
  }

  get criterionComponent(): ComponentConstructor | undefined {
    return this.props.criterion.type === "none"
      ? undefined
      : criterionComponentRegistry.get(this.props.criterion.type).component;
  }

  onCriterionChanged(criterion: CriterionFilter) {
    this.props.onCriterionChanged({
      ...this.props.criterion,
      values: criterion.values,
      dateValue: criterion.dateValue,
    });
  }

  onCriterionTypeChange(type: CriterionFilter["type"]) {
    this.props.onCriterionChanged({ ...this.props.criterion, type });
  }
}
