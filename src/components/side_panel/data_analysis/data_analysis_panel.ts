import { useProps } from "@odoo/owl";
import { provideAndUsePlugin } from "../../../helpers/owl3_helpers";
import { _t } from "../../../translation";
import { ChartDefinition } from "../../../types/chart/chart";
import { useChartDragAndDrop } from "../../helpers/chart_drag_and_drop";
import { NumberInput } from "../../number_input/number_input";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { SidePanelCollapsible } from "../components/collapsible/side_panel_collapsible";
import { Section } from "../components/section/section";
import { ChartSuggestionPreview } from "./chart_suggestion/chart_suggestion_preview";
import { DataAnalysisPlugin } from "./data_analysis_plugin";
import { DateSection } from "./data_statistics/date_section";
import { GeneralStatsSection } from "./data_statistics/general_stats_section";
import { OccurrencesStatistics } from "./data_statistics/occurrences_statistics";

export class DataAnalysisPanel extends OSComponent {
  static template = "o-spreadsheet-DataAnalysisPanel";
  protected props = useProps({ onCloseSidePanel: types.function() });
  static components = {
    Section,
    ChartSuggestionPreview,
    SidePanelCollapsible,
    OccurrencesStatistics,
    GeneralStatsSection,
    DateSection,
    NumberInput,
  };

  dataAnalysisPlugin = provideAndUsePlugin(DataAnalysisPlugin);

  private chartDnd = useChartDragAndDrop();

  onStartChartSuggestionDrag(definition: ChartDefinition, ev: PointerEvent) {
    if (ev.button !== 0) {
      return;
    }
    this.chartDnd.startChartDragAndDrop(ev, definition);
  }

  get emptyMessage(): string {
    if (!this.dataAnalysisPlugin.hasSameRowSpan()) {
      return _t(
        "The selected columns don't cover the same rows. Select the same rows in each column to see suggestions."
      );
    }
    if (!this.dataAnalysisPlugin.hasData()) {
      return _t(
        "Select cells containing data to see suggestions. Note that the order of selected columns can impact suggestions."
      );
    }
    return _t(
      "No suggestions available for the selected data. Note that the order of selected columns can impact suggestions."
    );
  }

  updateIgnoredRows(value: string) {
    const ignoredRows = parseInt(value, 10);
    this.dataAnalysisPlugin.updateIgnoredRows(isNaN(ignoredRows) ? 0 : Math.max(0, ignoredRows));
  }
}
