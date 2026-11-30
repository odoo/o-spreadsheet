import { Action, createActions } from "../../actions/action";
import { SidePanelPlugin } from "../../components/side_panel/side_panel/side_panel_plugin";
import { IsSmallPlugin } from "../../owl_plugins/is_small_plugin";
import { _t } from "../../translation";
import { SpreadsheetActionEnv } from "../../types/spreadsheet_env";

export function createTableStyleContextMenuActions(
  env: SpreadsheetActionEnv,
  styleId: string
): Action[] {
  if (!env.model().getters.isTableStyleEditable(styleId)) {
    return [];
  }
  return createActions([
    {
      id: "editTableStyle",
      name: _t("Edit table style"),
      execute: (env) => env.getPlugin(SidePanelPlugin).open("TableStyleEditorPanel", { styleId }),
      isEnabled: (env) => !env.getPlugin(IsSmallPlugin).isSmall(),
      icon: "o-spreadsheet-Icon.EDIT",
    },
    {
      id: "deleteTableStyle",
      name: _t("Delete table style"),
      execute: (env) => env.model().dispatch("REMOVE_TABLE_STYLE", { tableStyleId: styleId }),
      icon: "o-spreadsheet-Icon.TRASH",
    },
  ]);
}
