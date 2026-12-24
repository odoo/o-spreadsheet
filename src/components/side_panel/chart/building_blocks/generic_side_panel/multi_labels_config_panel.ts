import { hasMultipleLabelRanges } from "../../../../../helpers/figures/charts/chart_common";
import { ChartDefinitionWithDataSource } from "../../../../../types/chart/chart";
import { ChartSidePanelProps } from "../../common";
import { GenericChartConfigPanel } from "./config_panel";

export interface LabelRangeOption {
  name: string;
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

/**
 * Config panel for chart types that can display a "Group by parent categories"
 * option when several label ranges are set (bar, line, scatter, combo, pyramid, waterfall).
 */
export class MultiLabelsChartConfigPanel<
  P extends ChartSidePanelProps<ChartDefinitionWithDataSource<string>> = ChartSidePanelProps<
    ChartDefinitionWithDataSource<string>
  >
> extends GenericChartConfigPanel<P> {
  getLabelRangeOptions(): LabelRangeOption[] {
    const options = [
      this.getAggregateLabelRangeOption(),
      ...this.getChartSpecificLabelRangeOptions(),
    ];
    if (hasMultipleLabelRanges(this.props.definition)) {
      options.push(this.getGroupByParentCategoriesOption());
    }
    return options;
  }

  protected getChartSpecificLabelRangeOptions(): LabelRangeOption[] {
    return [];
  }

  private getGroupByParentCategoriesOption(): LabelRangeOption {
    return {
      name: "groupByParentCategories",
      label: this.chartTerms.GroupByParentCategories,
      value: !!this.props.definition["groupByParentCategories"],
      onChange: (groupByParentCategories: boolean) => {
        this.props.updateChart(this.props.chartId, { groupByParentCategories });
      },
    };
  }
}
