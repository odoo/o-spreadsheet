import { UuidGenerator } from "../../../helpers/uuid";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { DataValidationPreview } from "./dv_preview/dv_preview";

import { usePlugin, useProps } from "@odoo/owl";
import { SidePanelPlugin } from "../side_panel/side_panel_plugin";

export class DataValidationPanel extends OSComponent {
  static template = "o-spreadsheet-DataValidationPanel";
  static components = { DataValidationPreview };

  protected props = useProps({
    onCloseSidePanel: types.function(),
  });

  private sidePanelPlugin = usePlugin(SidePanelPlugin);

  addDataValidationRule() {
    this.sidePanelPlugin.replace("DataValidationEditor", "DataValidation", {
      ruleId: UuidGenerator.smallUuid(),
    });
  }

  get validationRules() {
    const sheetId = this.model().getters.getActiveSheetId();
    return this.model().getters.getDataValidationRules(sheetId);
  }
}
