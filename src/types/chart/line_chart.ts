import type { ChartConfiguration } from "chart.js";
import { Range } from "../range";
import { AxesDesign } from "./chart";
import { DataSourceChartDefinition } from "./common_chart";

export interface LineChartDefinition<T extends string | Range = Range>
  extends DataSourceChartDefinition<T> {
  readonly type: "line";
  readonly labelsAsText: boolean;
  readonly stacked: boolean;
  readonly cumulative: boolean;
  readonly fillArea?: boolean;
  readonly hideDataMarkers?: boolean;
  readonly zoomable?: boolean;
  readonly axesDesign?: AxesDesign;
  readonly aggregated?: boolean;
}

export type LineChartRuntime = {
  chartJsConfig: ChartConfiguration<"line">;
  masterChartConfig?: ChartConfiguration<"line">;
  customizableSeries: { dataSetId: string; label: string }[];
};
