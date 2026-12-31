import type { Plugin, PointElement } from "chart.js";
import { isPointOutsideChartArea } from "../../../../helpers/figures/charts/chart_common";

const hiddenPointsOptions = new WeakMap<PointElement, PointElement["options"]>();

/**
 * ChartJS draws a point if a part of it is inside the chart area, even if its center is
 * outside (eg. a value just below the axis minimum). Hide those points.
 */
export const chartOutOfAreaPointsPlugin: Plugin = {
  id: "chartOutOfAreaPointsPlugin",
  beforeDatasetDraw(chart, { meta }) {
    if (meta.type !== "line") {
      return;
    }
    for (const point of meta.data as PointElement[]) {
      if (isPointOutsideChartArea(point, chart.chartArea)) {
        hiddenPointsOptions.set(point, point.options);
        point.options = { ...point.options, radius: 0 };
      }
    }
  },
  afterDatasetDraw(chart, { meta }) {
    for (const point of meta.data as PointElement[]) {
      const options = hiddenPointsOptions.get(point);
      if (options) {
        point.options = options;
        hiddenPointsOptions.delete(point);
      }
    }
  },
};
