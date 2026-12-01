import { onWillUnmount } from "@odoo/owl";
import { usePluginButTheCorrectVersion } from "../../helpers/owl3_helpers";
import { useComponent } from "../../owl3_compatibility_layer";
import { TopBarToolPlugin } from "../top_bar/top_bar_tool_plugin";

export type ToolBarDropdownPlugin = ReturnType<typeof useToolBarDropdownPlugin>;

export function useToolBarDropdownPlugin() {
  const component = useComponent();

  const topbarPlugin = usePluginButTheCorrectVersion(TopBarToolPlugin);
  onWillUnmount(() => {
    if (component === topbarPlugin.currentDropdown()) {
      topbarPlugin.closeDropdowns();
    }
  });

  return {
    closeDropdowns: () => topbarPlugin.closeDropdowns(),
    openDropdown: () => {
      topbarPlugin.openDropdown(component);
    },
    get isActive() {
      return topbarPlugin.currentDropdown() === component;
    },
  };
}
