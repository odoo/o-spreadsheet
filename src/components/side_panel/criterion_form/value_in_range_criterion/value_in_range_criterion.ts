import { onWillStart, useOnChange } from "@odoo/owl";
import { _t } from "../../../../translation";
import { IsValueInRangeCriterion } from "../../../../types/data_validation";
import { Color, ValueAndLabel } from "../../../../types/misc";
import { Select } from "../../../select/select";
import { SelectionInput } from "../../../selection_input/selection_input";
import { RoundColorPicker } from "../../components/round_color_picker/round_color_picker";
import { CriterionForm } from "../criterion_form";

export class ValueInRangeCriterionForm extends CriterionForm<IsValueInRangeCriterion> {
  static template = "o-spreadsheet-ValueInRangeCriterionForm";
  static components = { RoundColorPicker, SelectionInput, Select };

  setup() {
    super.setup();
    const setupDefault = (displayStyle: string | undefined) => {
      if (displayStyle === undefined) {
        this.updateCriterion({ displayStyle: "chip" });
      }
    };
    useOnChange(() => [this.props.criterion.displayStyle], setupDefault, { initialRun: false });
    onWillStart(() => setupDefault(this.props.criterion.displayStyle));
  }

  onRangeChanged(rangeXc: string) {
    this.updateCriterion({ values: [rangeXc] });
  }

  onChangedDisplayStyle(displayStyle: "arrow" | "plainText" | "chip") {
    this.updateCriterion({ displayStyle });
  }

  onColorChanged(color: Color, value: string) {
    const colors = { ...this.props.criterion.colors };
    colors[value] = color || undefined;
    this.updateCriterion({ colors });
  }

  get values() {
    const sheetId = this.model().getters.getActiveSheetId();
    const values = this.model().getters.getDataValidationRangeValues(sheetId, this.props.criterion);
    return values;
  }

  get displayTypeOptions(): ValueAndLabel[] {
    return [
      { value: "chip", label: _t("Chip") },
      { value: "arrow", label: _t("Arrow") },
      { value: "plainText", label: _t("Plain text") },
    ];
  }
}
