import { toHex } from "../../helpers/color";
import { getUniqueText } from "../../helpers/misc";
import { PIVOT_TABLE_PRESETS } from "../../helpers/pivot_table_presets";
import {
  DEFAULT_TABLE_CONFIG,
  TABLE_PRESETS,
  TABLE_STYLES_TEMPLATES,
  buildTableStyle as buildCustomTableStyle,
} from "../../helpers/table_presets";
import { _t } from "../../translation";
import {
  CommandResult,
  CreateTableCommand,
  CreateTableStyleCommand,
  RemoveTableStyleCommand,
  UpdateTableCommand,
} from "../../types/commands";
import { TableStyle } from "../../types/table";
import { TableStyleData, WorkbookData } from "../../types/workbook_data";
import { CorePlugin } from "../core_plugin";
import { TablePlugin } from "./tables";

interface TableStylesState {
  readonly styles: { [styleId: string]: TableStyle };
}

export class TableStylePlugin
  extends CorePlugin<typeof TableStylePlugin, TableStylesState>
  implements TableStylesState
{
  static readonly dependencies = [TablePlugin] as const;
  static getters = [
    "getNewCustomTableStyleName",
    "getTableStyle",
    "getTableStyles",
    "isTableStyleEditable",
  ] as const;
  static commands = ["CREATE_TABLE_STYLE", "REMOVE_TABLE_STYLE"] as const;
  readonly styles: { [styleId: string]: TableStyle } = {};

  private checkTableStyleExists(cmd: CreateTableCommand | UpdateTableCommand) {
    if (cmd.config?.styleId && !this.styles[cmd.config.styleId]) {
      return CommandResult.InvalidTableConfig;
    }
    return CommandResult.Success;
  }

  private checkTableStyleIsValid(cmd: CreateTableStyleCommand) {
    if (!TABLE_STYLES_TEMPLATES[cmd.templateName]) {
      return CommandResult.InvalidTableStyle;
    }
    try {
      toHex(cmd.primaryColor);
    } catch (e) {
      return CommandResult.InvalidTableStyle;
    }
    return CommandResult.Success;
  }

  validators = {
    "*TableStylePluginCommands": this.getters.isSheetCommandValid,
    CREATE_TABLE: this.checkTableStyleExists,
    UPDATE_TABLE: this.checkTableStyleExists,
    CREATE_TABLE_STYLE: this.checkTableStyleIsValid,
  };

  handlers = {
    CREATE_TABLE_STYLE: this.onCreateTableStyle,
    REMOVE_TABLE_STYLE: this.onRemoveTableStyle,
  };

  private onCreateTableStyle(cmd: CreateTableStyleCommand) {
    const style = buildCustomTableStyle(cmd.tableStyleName, cmd.templateName, cmd.primaryColor);
    this.history.update("styles", cmd.tableStyleId, style);
  }

  private onRemoveTableStyle(cmd: RemoveTableStyleCommand) {
    const styles = { ...this.styles };
    delete styles[cmd.tableStyleId];
    this.history.update("styles", styles);
    for (const sheetId of this.getters.getSheetIds()) {
      for (const table of this.getters.getCoreTables(sheetId)) {
        if (table.config.styleId === cmd.tableStyleId) {
          this.dispatch("UPDATE_TABLE", {
            sheetId,
            zone: table.range.zone,
            config: { styleId: DEFAULT_TABLE_CONFIG.styleId },
          });
        }
      }
    }
  }

  getTableStyle(styleId: string): TableStyle {
    if (PIVOT_TABLE_PRESETS[styleId]) {
      return PIVOT_TABLE_PRESETS[styleId];
    }
    if (!this.styles[styleId]) {
      throw new Error(`Table style ${styleId} does not exist`);
    }
    return this.styles[styleId];
  }

  getTableStyles(): Record<string, TableStyle> {
    return this.styles;
  }

  getNewCustomTableStyleName(): string {
    const name = _t("Custom Table Style");
    const styleNames = Object.values(this.styles).map((style) => style.displayName);
    return getUniqueText(name, styleNames, { compute: (name, i) => `${name} ${i}`, start: 2 });
  }

  isTableStyleEditable(styleId: string): boolean {
    return !TABLE_PRESETS[styleId] && !PIVOT_TABLE_PRESETS[styleId];
  }

  import(data: WorkbookData) {
    for (const presetStyleId in TABLE_PRESETS) {
      this.styles[presetStyleId] = TABLE_PRESETS[presetStyleId];
    }
    for (const styleId in data.customTableStyles) {
      const styleData = data.customTableStyles[styleId];
      this.styles[styleId] = buildCustomTableStyle(
        styleData.displayName,
        styleData.templateName,
        styleData.primaryColor
      );
    }
  }

  export(data: WorkbookData) {
    const exportedStyles: Record<string, TableStyleData> = {};
    for (const styleId in this.styles) {
      if (!TABLE_PRESETS[styleId]) {
        exportedStyles[styleId] = {
          displayName: this.styles[styleId].displayName,
          templateName: this.styles[styleId].templateName,
          primaryColor: this.styles[styleId].primaryColor,
        };
      }
    }
    data.customTableStyles = exportedStyles;
  }
}
