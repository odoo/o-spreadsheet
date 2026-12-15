import { proxy, useProps } from "@odoo/owl";
import { setStyle } from "../../../actions/menu_items_actions";
import { deepEquals } from "../../../helpers/misc";
import { setBackgroundForAllCells } from "../../../helpers/sheet";
import { ColorPickerWidget } from "../../color_picker/color_picker_widget";
import { ToolBarDropdownPlugin, useToolBarDropdownPlugin } from "../../helpers/top_bar_tool_hook";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";

export class TopBarColorEditor extends OSComponent {
  static components = { ColorPickerWidget };
  static template = "o-spreadsheet-ColorEditor";

  protected props = useProps({
    class: types.string(),
    style: types.or([types.literal("textColor"), types.literal("fillColor")]),
    icon: types.string(),
    title: types.string(),
  });
  topBarToolPlugin!: ToolBarDropdownPlugin;

  state = proxy({
    isOpen: false,
  });

  setup() {
    this.topBarToolPlugin = useToolBarDropdownPlugin();
  }
  get currentColor(): string {
    return (
      this.model().getters.getCurrentStyle()[this.props.style] ||
      (this.props.style === "textColor" ? "#000000" : "#ffffff")
    );
  }

  setColor(color: string) {
    if (this.props.style === "fillColor" && this.isWholeSheetSelected()) {
      const sheetId = this.model().getters.getActiveSheetId();
      setBackgroundForAllCells(this.model(), { sheetId, color });
      return;
    }
    setStyle(this.model(), { [this.props.style]: color });
    this.state.isOpen = false;
  }

  get isMenuOpen(): boolean {
    return this.topBarToolPlugin.isActive;
  }

  onClick() {
    if (!this.isMenuOpen) {
      this.topBarToolPlugin.openDropdown();
    } else {
      this.topBarToolPlugin.closeDropdowns();
    }
  }

  private isWholeSheetSelected(): boolean {
    const sheetId = this.model().getters.getActiveSheetId();
    const sheetZone = this.model().getters.getSheetZone(sheetId);
    return deepEquals(this.model().getters.getSelectedZone(), sheetZone);
  }
}
