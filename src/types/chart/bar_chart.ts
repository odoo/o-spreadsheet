import { ChartConfiguration } from "chart.js";
import { Range } from "../range";
import { AxesDesign } from "./chart";
import { DataSourceChartDefinition } from "./common_chart";

export interface BarChartDefinition<T extends string | Range = Range>
  extends DataSourceChartDefinition<T> {
  readonly type: "bar";
  readonly stacked: boolean;
  readonly horizontal?: boolean;
  readonly zoomable?: boolean;
  readonly showTotalLine?: boolean;
  readonly axesDesign?: AxesDesign;
  readonly aggregated?: boolean;
}

export type BarChartRuntime = {
  chartJsConfig: ChartConfiguration<"bar" | "line">;
  masterChartConfig?: ChartConfiguration<"bar">;
  customizableSeries: { dataSetId: string; label: string }[];
};
