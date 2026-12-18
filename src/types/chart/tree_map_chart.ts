import { ChartConfiguration } from "chart.js";
import { Color } from "../misc";
import { Range } from "../range";
import { ChartStyle } from "./chart";
import { TreemapDataPoint } from "./chartjs_tree_map_type";
import { DataSourceChartDefinition } from "./common_chart";

export interface TreeMapChartDefinition<T extends string | Range = Range>
  extends DataSourceChartDefinition<T> {
  readonly type: "treemap";
  readonly showHeaders?: boolean;
  readonly headerDesign?: ChartStyle;
  readonly coloringOptions?: TreeMapColoringOptions;
}

export type TreeMapCategoryColorOptions = {
  type: "categoryColor";
  colors: (Color | undefined | null)[];
  useValueBasedGradient: boolean;
};

export type TreeMapColorScaleOptions = {
  type: "colorScale";
  minColor: Color;
  midColor?: Color;
  maxColor: Color;
};

export interface TreeMapGroupColor {
  label: string;
  color: Color;
}

export type TreeMapDataset = Record<string, string | number | undefined>[];

export type TreeMapColoringOptions = TreeMapCategoryColorOptions | TreeMapColorScaleOptions;

export type TreeMapChartRuntime = {
  chartJsConfig: ChartConfiguration;
};

export type TreeMapItem = {
  raw: TreemapDataPoint;
};

export const TreeMapChartDefaults = {
  showHeaders: true,
  headerDesign: {
    align: "center",
    fillColor: "#808080",
    bold: true,
    fontSize: 15,
  } as ChartStyle,
  showData: {
    values: true,
    labels: true,
    valuesDesign: {
      align: "left",
      verticalAlign: "bottom",
      fontSize: 12,
    } as ChartStyle,
  },
  coloringOptions: {
    type: "categoryColor",
    colors: [],
    useValueBasedGradient: true,
  } as TreeMapCategoryColorOptions,
};
