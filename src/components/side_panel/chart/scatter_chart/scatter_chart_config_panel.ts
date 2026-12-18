import { canChartParseLabels } from "../../../../helpers/figures/charts/runtime/chart_data_extractor";
import { AxesDesign } from "../../../../types/chart/chart";
import { LineChartDefinition } from "../../../../types/chart/line_chart";
import {
  LabelRangeOption,
  MultiLabelsChartConfigPanel,
} from "../building_blocks/generic_side_panel/multi_labels_config_panel";

export class ScatterConfigPanel extends MultiLabelsChartConfigPanel {
  static template = "o-spreadsheet-ScatterConfigPanel";

  get canTreatLabelsAsText() {
    const chart = this.model().getters.getChart(this.props.chartId);
    const definition = chart?.getRangeDefinition();
    const sheetId = chart?.sheetId;
    if (sheetId && definition?.type === "scatter") {
      return canChartParseLabels(chart.getData(this.model().getters, this.props.chartId));
    }
    return false;
  }

  onUpdateLabelsAsText(labelsAsText: boolean) {
    // We reset the axesDesign because there would be nonsense in keeping the min
    // and max values if we have to tread the label as text.
    let axesDesign: AxesDesign | undefined = undefined;
    if ("axesDesign" in this.props.definition) {
      axesDesign = {
        ...this.props.definition.axesDesign,
        x: {
          ...this.props.definition.axesDesign?.x,
          min: undefined,
          max: undefined,
        },
      };
    }
    this.props.updateChart(this.props.chartId, {
      labelsAsText,
      axesDesign,
    });
  }

  protected getChartSpecificLabelRangeOptions(): LabelRangeOption[] {
    if (!this.canTreatLabelsAsText) {
      return [];
    }
    return [
      {
        name: "labelsAsText",
        value: (this.props.definition as LineChartDefinition<string>).labelsAsText,
        label: this.chartTerms.TreatLabelsAsText,
        onChange: this.onUpdateLabelsAsText.bind(this),
      },
    ];
  }
}
