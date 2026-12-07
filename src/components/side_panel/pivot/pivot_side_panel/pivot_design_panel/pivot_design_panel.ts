import { useProps } from "@odoo/owl";
import { provideAndUsePlugin } from "../../../../../helpers/owl3_helpers";
import { DEFAULT_PIVOT_STYLE } from "../../../../../helpers/pivot/pivot_helpers";
import { PIVOT_TABLE_PRESETS } from "../../../../../helpers/pivot_table_presets";
import { _t } from "../../../../../translation";
import { PivotStyle } from "../../../../../types/pivot";
import { TableConfig, TableStyle } from "../../../../../types/table";
import { NumberInput } from "../../../../number_input/number_input";
import { OSComponent } from "../../../../os_component";
import { types } from "../../../../props_validation";
import { TableStylePicker } from "../../../../tables/table_style_picker/table_style_picker";
import { BadgeSelection } from "../../../components/badge_selection/badge_selection";
import { Checkbox } from "../../../components/checkbox/checkbox";
import { Section } from "../../../components/section/section";
import { PivotSidePanelPlugin } from "../pivot_side_panel_plugin";

export class PivotDesignPanel extends OSComponent {
  static template = "o-spreadsheet-PivotDesignPanel";
  static components = { Section, Checkbox, NumberInput, TableStylePicker, BadgeSelection };

  protected props = useProps({
    pivotId: types.UID(),
  });

  pivotSidePanelPlugin = provideAndUsePlugin(PivotSidePanelPlugin, {
    pivotId: this.props.pivotId,
    updateMode: "neverDefer",
  });

  updatePivotStyleNumberProperty(valueStr: string, key: keyof PivotStyle) {
    const value = parseInt(valueStr);
    this.pivotSidePanelPlugin.update({
      style: { ...this.pivotStyle, [key]: isNaN(value) ? undefined : value },
    });
  }

  updatePivotStyleProperty(key: keyof PivotStyle, value: PivotStyle[keyof PivotStyle]) {
    this.pivotSidePanelPlugin.update({ style: { ...this.pivotStyle, [key]: value } });
  }

  get pivotStyle() {
    const pivot = this.model().getters.getPivotCoreDefinition(this.props.pivotId);
    return pivot.style || {};
  }

  get defaultStyle() {
    return DEFAULT_PIVOT_STYLE;
  }

  get isTabularForm() {
    return this.pivotStyle.tabularForm ?? DEFAULT_PIVOT_STYLE.tabularForm;
  }

  get measurePosition() {
    return this.pivotStyle.measurePosition ?? DEFAULT_PIVOT_STYLE.measurePosition;
  }

  get measurePositionChoices() {
    return [
      { value: "col", label: _t("Columns") },
      { value: "row", label: _t("Rows") },
    ];
  }

  get showMeasureTitleTooltip() {
    return this.measurePosition === "col" ? "" : _t("Only available when measures are in columns");
  }

  get tableConfig(): TableConfig {
    const hasHeaderRow =
      (this.pivotStyle.displayMeasuresRow ?? DEFAULT_PIVOT_STYLE.displayMeasuresRow) ||
      (this.pivotStyle.displayColumnHeaders ?? DEFAULT_PIVOT_STYLE.displayColumnHeaders);
    return {
      hasFilters: false,
      totalRow: this.pivotStyle.displayTotals ?? DEFAULT_PIVOT_STYLE.displayTotals,
      firstColumn: true,
      lastColumn: false,
      styleId: this.pivotStyle.tableStyleId ?? DEFAULT_PIVOT_STYLE.tableStyleId,
      bandedRows: this.pivotStyle.bandedRows ?? DEFAULT_PIVOT_STYLE.bandedRows,
      bandedColumns: this.pivotStyle.bandedColumns ?? DEFAULT_PIVOT_STYLE.bandedColumns,
      numberOfHeaders: hasHeaderRow ? 1 : 0,
    };
  }

  onStylePicked(styleId: string) {
    this.updatePivotStyleProperty("tableStyleId", styleId);
  }

  get tableStyles(): Record<string, TableStyle> {
    return PIVOT_TABLE_PRESETS;
  }

  get displayMeasuresRow() {
    return this.measurePosition === "row"
      ? true
      : this.pivotStyle.displayMeasuresRow ?? DEFAULT_PIVOT_STYLE.displayMeasuresRow;
  }

  get repeatTabularRowHeadersTooltip() {
    return this.isTabularForm ? "" : _t("Only available in tabular form");
  }
}
