import { ActionSpec } from "../actions/action";
import * as ACTION_FORMAT from "../actions/format_actions";
import { invalidateEvaluationCommands } from "../command_registry";
import { EXAMPLE_DATE, isDateTimeFormat } from "../helpers/format/format";
import { memoize } from "../helpers/misc";
import { numberFormatMenuRegistry } from "../registries/menus/number_format_menu_registry";
import { _t } from "../translation";
import { Command } from "../types/commands";
import { Format } from "../types/format";
import { OwlPluginWithModel } from "./owl_plugin_with_model";

const getNumberFormatType = memoize((format: Format) => {
  if (isDateTimeFormat(format)) {
    return "date";
  } else if (format.includes("[$")) {
    return "currency";
  }
  return "number";
});

export class CustomNumberFormatPlugin extends OwlPluginWithModel {
  private _customFormats: ACTION_FORMAT.NumberFormatActionSpec[] | undefined = undefined;

  protected handle(cmd: Command) {
    if (
      invalidateEvaluationCommands.has(cmd.type) ||
      (cmd.type === "UPDATE_CELL" && ("content" in cmd || "format" in cmd))
    ) {
      this.resetCache();
    }
  }

  resetCache() {
    this._customFormats = undefined;
  }

  get customFormats(): ACTION_FORMAT.NumberFormatActionSpec[] {
    if (this._customFormats === undefined) {
      return (this._customFormats = this.computeCustomFormats());
    }
    return this._customFormats;
  }

  private computeCustomFormats(): ACTION_FORMAT.NumberFormatActionSpec[] {
    const defaultFormats = new Set(
      numberFormatMenuRegistry
        .getAll()
        .map((f) => (typeof f.format === "function" ? f.format(this.model()) : f.format))
    );

    const customFormats = new Map<Format, ACTION_FORMAT.NumberFormatActionSpec>();
    for (const sheetId of this.model().getters.getSheetIds()) {
      const cells = this.model().getters.getEvaluatedCells(sheetId);
      for (const cell of cells) {
        if (cell.format && !customFormats.has(cell.format) && !defaultFormats.has(cell.format)) {
          const formatType = getNumberFormatType(cell.format);
          if (formatType === "date" || formatType === "currency") {
            customFormats.set(
              cell.format,
              ACTION_FORMAT.createFormatActionSpec({
                descriptionValue: formatType === "currency" ? 1000 : EXAMPLE_DATE,
                format: cell.format,
                name: cell.format,
              })
            );
          }
        }
      }
    }
    return [...customFormats.values()];
  }
}

export const formatNumberMenuItemSpec: ActionSpec = {
  name: _t("More formats"),
  icon: "o-spreadsheet-Icon.NUMBER_FORMATS",
  children: [
    (env) => {
      const customFormats = env.getPlugin(CustomNumberFormatPlugin).customFormats.map((action) => ({
        ...action,
        sequence: 110,
      }));
      if (customFormats.length > 0) {
        customFormats[customFormats.length - 1].separator = true;
      }
      return [...numberFormatMenuRegistry.getAll(), ...customFormats];
    },
  ],
};
