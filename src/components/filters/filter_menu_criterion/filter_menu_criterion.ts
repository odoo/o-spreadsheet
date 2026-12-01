import { proxy, useOnChange, useProps } from "@odoo/owl";
import { deepEquals } from "../../../helpers/misc";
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

interface State {
  criterion: CriterionFilter;
}

export class FilterMenuCriterion extends OSComponent {
  static template = "o-spreadsheet-FilterMenuCriterion";
  static components = { Select };

  protected props = useProps({
    criterion: types.CriterionFilter(),
    criterionOperators: types.array(types.GenericCriterionType()),
    onCriterionChanged: types.function<(criterion: CriterionFilter) => void>(),
  });

  private state!: State;

  setup() {
    let lastCriterion = this.props.criterion;
    useOnChange(
      () => [this.props.criterion],
      (criterion) => {
        if (!deepEquals(criterion, lastCriterion)) {
          lastCriterion = criterion;
          this.state.criterion = criterion;
        }
      },
      { initialRun: false }
    );

    this.state = proxy({
      criterion: this.props.criterion,
    });
  }

  get criterionOptions(): ValueAndLabel[] {
    return [
      { label: _t("None"), value: "none" },
      ...getCriterionValueAndLabels(new Set(this.props.criterionOperators)),
    ];
  }

  get criterionComponent(): ComponentConstructor | undefined {
    return this.state.criterion.type === "none"
      ? undefined
      : criterionComponentRegistry.get(this.state.criterion.type).component;
  }

  onCriterionChanged(criterion: CriterionFilter) {
    this.state.criterion.values = criterion.values;
    this.state.criterion.dateValue = criterion.dateValue;
    this.props.onCriterionChanged(this.state.criterion);
  }

  onCriterionTypeChange(type: CriterionFilter["type"]) {
    this.state.criterion.type = type;
    this.props.onCriterionChanged(this.state.criterion);
  }
}
