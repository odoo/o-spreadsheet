import { ChartOptions } from "chart.js";
import {
  CHART_COLORSCALE_WIDTH,
  CHART_PADDING,
  CHART_PADDING_BOTTOM,
  CHART_PADDING_TOP,
} from "../../../../constants";
import {
  ChartDefinitionWithDataSource,
  ChartRuntimeGenerationArgs,
  ColorGridChartDefinition,
  GenericDefinition,
} from "../../../../types/chart/chart";
import { getColorGridLegendCorner } from "../chart_common";

type ChartLayout = ChartOptions["layout"];

export function getChartLayout(
  definition: GenericDefinition<ChartDefinitionWithDataSource>,
  args: ChartRuntimeGenerationArgs
): ChartLayout {
  return {
    padding: {
      left: CHART_PADDING,
      right: CHART_PADDING,
      top: Math.max(CHART_PADDING_TOP, args.topPadding || 0),
      bottom: CHART_PADDING_BOTTOM,
    },
  };
}

export function getColorGridChartLayout(
  definition: ColorGridChartDefinition,
  args: ChartRuntimeGenerationArgs
): ChartLayout {
  const corner = getColorGridLegendCorner(definition.legendPosition);
  return {
    padding: {
      left:
        CHART_PADDING +
        (corner !== undefined && corner.horizontal === "left" ? CHART_COLORSCALE_WIDTH : 0),
      right:
        CHART_PADDING +
        (corner !== undefined && corner.horizontal === "right" ? CHART_COLORSCALE_WIDTH : 0),
      top: Math.max(CHART_PADDING_TOP, args.topPadding || 0),
      bottom: CHART_PADDING_BOTTOM,
    },
  };
}
