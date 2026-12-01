import { useProps } from "@odoo/owl";
import { MAX_ZOOM, MIN_ZOOM, ZOOM_VALUES } from "../../../constants";
import { usePluginButTheCorrectVersion } from "../../../helpers/owl3_helpers";
import { ZoomPlugin } from "../../../owl_plugins/zoom_plugin";
import { ToolBarDropdownPlugin, useToolBarDropdownPlugin } from "../../helpers/top_bar_tool_hook";
import { NumberEditor } from "../../number_editor/number_editor";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";

export class ToolBarZoom extends OSComponent {
  static template = "o-spreadsheet-TopBarZoom";
  static components = { NumberEditor };

  protected props = useProps({ class: types.string() });
  topBarToolPlugin!: ToolBarDropdownPlugin;
  private zoomPlugin = usePluginButTheCorrectVersion(ZoomPlugin);

  valueList = ZOOM_VALUES;
  minZoom = MIN_ZOOM * 100;
  maxZoom = MAX_ZOOM * 100;

  setup() {
    this.topBarToolPlugin = useToolBarDropdownPlugin();
  }

  getZoomLevel(): number {
    const zoom = this.zoomPlugin.zoomLevel() || 1;
    return Math.round(zoom * 100);
  }

  setZoom(zoomPercentage: number) {
    this.zoomPlugin.setZoom(zoomPercentage / 100);
  }

  toggle() {
    if (this.topBarToolPlugin.isActive) {
      this.topBarToolPlugin.closeDropdowns();
    } else {
      this.topBarToolPlugin.openDropdown();
    }
  }

  onFocusInput() {
    this.topBarToolPlugin.openDropdown();
  }
}
