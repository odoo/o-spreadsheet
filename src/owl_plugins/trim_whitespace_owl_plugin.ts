import { trimContent } from "../helpers/misc";
import { usePluginButTheCorrectVersion } from "../helpers/owl3_helpers";
import { recomputeZones } from "../helpers/recompute_zones";
import { positions } from "../helpers/zones";
import { _t } from "../translation";
import { Command } from "../types/commands";
import { NotificationPlugin } from "./notification_owl_plugin";
import { OwlPluginWithModel } from "./owl_plugin_with_model";

export class TrimWhitespacePlugin extends OwlPluginWithModel {
  private notificationPlugin = usePluginButTheCorrectVersion(NotificationPlugin);

  trimWhitespace() {
    // Command for history step
    this.model().dispatch("TRIM_WHITESPACE");
  }

  handle(cmd: Command) {
    switch (cmd.type) {
      case "TRIM_WHITESPACE":
        this._trimWhitespace();
        break;
    }
  }

  private _trimWhitespace() {
    const zones = recomputeZones(this.model().getters.getSelectedZones());
    const sheetId = this.model().getters.getActiveSheetId();
    let count = 0;

    for (const { col, row } of zones.map(positions).flat()) {
      const cell = this.model().getters.getCell({ col, row, sheetId });
      if (!cell) {
        continue;
      }
      const currentContent = !cell.isFormula
        ? cell.content
        : cell.compiledFormula.toFormulaString(this.model().getters);
      const trimmedContent = trimContent(currentContent);
      if (trimmedContent !== currentContent) {
        count += 1;
        this.model().dispatch("UPDATE_CELL", {
          sheetId,
          col,
          row,
          content: trimmedContent,
        });
      }
    }

    const text = count
      ? _t("Trimmed whitespace from %s cells.", count)
      : _t("No selected cells had whitespace trimmed.");
    this.notificationPlugin.notifyUser({
      type: "info",
      text: text,
      sticky: false,
    });
  }
}
