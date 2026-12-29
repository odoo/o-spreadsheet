import { ChartGroupedLabelsPluginOptions } from "../../../../components/figures/chart/chartJs/chartjs_grouped_labels_plugin";
import { ChartRuntimeGenerationArgs } from "../../../../types/chart/chart";
import { Color } from "../../../../types/misc";
import { chartFontColor } from "../chart_common";

export const MAX_GROUPED_LABELS_LEVELS = 3;

export function getChartGroupedLabels(
  definition: { background?: Color; horizontal?: boolean; mergeGroups?: boolean },
  { parentCategories }: Pick<ChartRuntimeGenerationArgs, "parentCategories">
): ChartGroupedLabelsPluginOptions {
  const levels = (parentCategories ?? [])
    .filter((level) => level.length === 1 || new Set(level).size > 1)
    .slice(0, MAX_GROUPED_LABELS_LEVELS);
  return {
    fontColor: chartFontColor(definition.background),
    parentCategories: levels.length ? levels : undefined,
    indexAxis: definition.horizontal ? "y" : "x",
    mergeGroups: definition.mergeGroups ?? true,
  };
}
