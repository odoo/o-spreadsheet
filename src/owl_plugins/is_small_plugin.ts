import { computed, Plugin } from "@odoo/owl";
import { MOBILE_WIDTH_BREAKPOINT } from "../constants";
import { usePluginButTheCorrectVersion } from "../helpers/owl3_helpers";
import { SpreadsheetRectPlugin } from "./spreadsheet_rect_plugin";

export class IsSmallPlugin extends Plugin {
  spreadsheetRectPlugin = usePluginButTheCorrectVersion(SpreadsheetRectPlugin);

  isSmall = computed(() => {
    const rect = this.spreadsheetRectPlugin.rect();
    return rect.width && rect.width < MOBILE_WIDTH_BREAKPOINT;
  });
}
