import { Component } from "../../../owl3_compatibility_layer";
import { useLocalStore } from "../../../store_engine/store_hooks";
import { _t } from "../../../translation";
import { ChartDefinition } from "../../../types/chart/chart";
import { SpreadsheetChildEnv } from "../../../types/spreadsheet_env";
import { Store } from "../../../types/store_engine";
import { startChartDragAndDrop } from "../../helpers/chart_drag_and_drop";
import { Section } from "../components/section/section";
import { ChartSuggestionPreview } from "./chart_suggestion_preview";
import { DataAnalysisStore } from "./data_analysis_store";

export class DataAnalysisPanel extends Component<SpreadsheetChildEnv> {
  static template = "o-spreadsheet-DataAnalysisPanel";
  static components = {
    Section,
    ChartSuggestionPreview,
  };

  store!: Store<DataAnalysisStore>;

  setup() {
    this.store = useLocalStore(DataAnalysisStore);
  }

  onStartChartSuggestionDrag(definition: ChartDefinition, ev: PointerEvent) {
    if (ev.button !== 0) {
      return;
    }
    startChartDragAndDrop(this.env, definition, ev);
  }

  get emptyMessage(): string {
    if (!this.store.hasSameRowSpan) {
      return _t(
        "The selected columns don't cover the same rows. Select the same rows in each column to see chart suggestions."
      );
    }
    if (!this.store.hasData) {
      return _t(
        "Select cells containing data to see chart suggestions. Note that the order of selected columns can impact chart suggestions."
      );
    }
    return _t(
      "No chart suggestions available for the selected data. Note that the order of selected columns can impact chart suggestions."
    );
  }
}
