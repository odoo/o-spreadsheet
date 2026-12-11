import { onMounted, onWillUnmount, signal, usePlugin, useProps } from "@odoo/owl";
import { Chart, ChartConfiguration } from "chart.js/auto";
import {
  chartJsExtensionRegistry,
  registerChartJSExtensions,
} from "../../../../helpers/figures/charts/chart_js_extension";
import { deepCopy, deepEquals } from "../../../../helpers/misc";
import { useEffectAfterPatch } from "../../../../helpers/owl3_helpers";
import { DevicePixelRatioPlugin } from "../../../../owl_plugins/device_pixel_ratio_owl_plugin";
import { ZoomPlugin } from "../../../../owl_plugins/zoom_plugin";
import { ChartJSRuntime } from "../../../../types/chart/chart";
import { OSComponent } from "../../../os_component";
import { types } from "../../../props_validation";
import { ChartAnimationPlugin } from "./chartjs_animation_owl_plugin";
import { chartBackgroundPlugin } from "./chartjs_background_plugin";
import { getCalendarChartController } from "./chartjs_calendar_chart";
import { chartColorScalePlugin } from "./chartjs_colorscale_plugin";
import {
  funnelTooltipPositioner,
  getFunnelChartController,
  getFunnelChartElement,
} from "./chartjs_funnel_chart";
import { geoChartPlugin } from "./chartjs_geo_plugin";
import { chartGroupedLabelsPlugin } from "./chartjs_grouped_labels_plugin";
import { chartMinorGridPlugin } from "./chartjs_minor_grid_plugin";
import { chartShowValuesPlugin } from "./chartjs_show_values_plugin";
import { sunburstHoverPlugin } from "./chartjs_sunburst_hover_plugin";
import { sunburstLabelsPlugin } from "./chartjs_sunburst_labels_plugin";
import { waterfallLinesPlugin } from "./chartjs_waterfall_plugin";
import { createZoomAwareChartJsPlatform, rescaleChartJs } from "./chartjs_zoom_aware_platform";
import { zoomWindowPlugin } from "./zoomable_chart/zoomable_chartjs_plugins";

chartJsExtensionRegistry.add("chartShowValuesPlugin", {
  register: (Chart) => Chart.register(chartShowValuesPlugin),
  unregister: (Chart) => Chart.unregister(chartShowValuesPlugin),
});
chartJsExtensionRegistry.add("chartMinorGridPlugin", {
  register: (Chart) => Chart.register(chartMinorGridPlugin),
  unregister: (Chart) => Chart.unregister(chartMinorGridPlugin),
});
chartJsExtensionRegistry.add("waterfallLinesPlugin", {
  register: (Chart) => Chart.register(waterfallLinesPlugin),
  unregister: (Chart) => Chart.unregister(waterfallLinesPlugin),
});
chartJsExtensionRegistry.add("funnelController", {
  register: (Chart) => Chart.register(getFunnelChartController()),
  unregister: (Chart) => Chart.unregister(getFunnelChartController()),
});
chartJsExtensionRegistry.add("funnelElement", {
  register: (Chart) => Chart.register(getFunnelChartElement()),
  unregister: (Chart) => Chart.unregister(getFunnelChartElement()),
});
chartJsExtensionRegistry.add("funnelTooltipPositioner", {
  register: (Chart) =>
    (Chart.Tooltip.positioners.funnelTooltipPositioner = funnelTooltipPositioner),
  unregister: (Chart) => (Chart.Tooltip.positioners.funnelTooltipPositioner = undefined),
});
chartJsExtensionRegistry.add("sunburstLabelsPlugin", {
  register: (Chart) => Chart.register(sunburstLabelsPlugin),
  unregister: (Chart) => Chart.unregister(sunburstLabelsPlugin),
});
chartJsExtensionRegistry.add("sunburstHoverPlugin", {
  register: (Chart) => Chart.register(sunburstHoverPlugin),
  unregister: (Chart) => Chart.unregister(sunburstHoverPlugin),
});
chartJsExtensionRegistry.add("chartColorScalePlugin", {
  register: (Chart) => Chart.register(chartColorScalePlugin),
  unregister: (Chart) => Chart.unregister(chartColorScalePlugin),
});
chartJsExtensionRegistry.add("calendarController", {
  register: (Chart) => Chart.register(getCalendarChartController()),
  unregister: (Chart) => Chart.unregister(getCalendarChartController()),
});
chartJsExtensionRegistry.add("zoomWindowPlugin", {
  register: (Chart) => Chart.register(zoomWindowPlugin),
  unregister: (Chart) => Chart.unregister(zoomWindowPlugin),
});
chartJsExtensionRegistry.add("chartBackgroundPlugin", {
  register: (Chart) => Chart.register(chartBackgroundPlugin),
  unregister: (Chart) => Chart.unregister(chartBackgroundPlugin),
});
chartJsExtensionRegistry.add("geoChartPlugin", {
  register: (Chart) => Chart.register(geoChartPlugin),
  unregister: (Chart) => Chart.unregister(geoChartPlugin),
});
chartJsExtensionRegistry.add("chartGroupedLabelsPlugin", {
  register: (Chart) => Chart.register(chartGroupedLabelsPlugin),
  unregister: (Chart) => Chart.unregister(chartGroupedLabelsPlugin),
});

export class ChartJsComponent extends OSComponent {
  static template = "o-spreadsheet-ChartJsComponent";

  protected props = useProps({
    chartId: types.string(),
    isFullScreen: types.boolean().optional(),
  });

  protected canvas = signal.ref(HTMLCanvasElement);
  protected chart?: Chart;
  protected currentRuntime!: ChartJSRuntime;
  protected chartAnimationPlugin = usePlugin(ChartAnimationPlugin);
  protected zoomPlugin = usePlugin(ZoomPlugin);

  devicePixelRatioPlugin = usePlugin(DevicePixelRatioPlugin);

  get chartRuntime(): ChartJSRuntime {
    const runtime = this.model().getters.getChartRuntime(this.props.chartId);
    if (!("chartJsConfig" in runtime)) {
      throw new Error("Unsupported chart runtime");
    }
    return runtime;
  }

  setup() {
    onMounted(() => {
      registerChartJSExtensions();
      const runtime = this.chartRuntime;
      this.currentRuntime = runtime;
      // Note: chartJS modify the runtime in place, so it's important to give it a copy
      this.createChart(deepCopy(runtime));
    });
    onWillUnmount(this.unmount.bind(this));

    useEffectAfterPatch(() => {
      const runtime = this.chartRuntime;
      if (
        runtime !== this.currentRuntime &&
        (!("errorMessage" in this.chartRuntime) || !this.chartRuntime.errorMessage)
      ) {
        if (runtime.chartJsConfig.type !== this.currentRuntime.chartJsConfig.type) {
          this.chart?.destroy();
          this.createChart(deepCopy(runtime));
        } else {
          this.updateChartJs(deepCopy(runtime));
        }
        this.currentRuntime = runtime;
      }
      // Re-run on device pixel ratio changes (the zoom is subscribed to through the platform)
      this.devicePixelRatioPlugin.devicePixelRatio();
      this.rescaleCharts();
    });
  }

  protected rescaleCharts() {
    rescaleChartJs(this.chart);
  }

  protected unmount() {
    this.chart?.destroy();
  }

  protected createChart(chartRuntime: ChartJSRuntime) {
    if (!globalThis.Chart) {
      throw new Error("Chart.js library is not loaded");
    }
    const animationPlugin = this.chartAnimationPlugin;
    let chartData = chartRuntime.chartJsConfig as ChartConfiguration<any>;
    if (animationPlugin.areAnimationsEnabled) {
      const chartType = this.model().getters.getChartDefinition(this.props.chartId)?.type;
      if (chartType && animationPlugin.animationPlayed[this.animationChartId] !== chartType) {
        chartData = this.enableAnimationInChartData(chartData);
        animationPlugin.disableAnimationForChart(this.animationChartId, chartType);
      }
    }

    const canvas = this.canvas();
    if (!canvas) {
      return;
    }
    this.chart = this.createChartJsInstance(canvas, chartData);
  }

  protected createChartJsInstance(canvas: HTMLCanvasElement, config: ChartConfiguration<any>) {
    return new globalThis.Chart!(canvas.getContext("2d")!, {
      ...config,
      platform: createZoomAwareChartJsPlatform(() => this.zoom),
    });
  }

  // The full screen figure is displayed outside of the zoomed grid
  private get zoom(): number {
    return this.props.isFullScreen ? 1 : this.zoomPlugin.zoomLevel();
  }

  protected updateChartJs(chartRuntime: ChartJSRuntime) {
    let chartData = chartRuntime.chartJsConfig as ChartConfiguration<any>;
    if (this.chartAnimationPlugin.areAnimationsEnabled) {
      const chartType = this.model().getters.getChartDefinition(this.props.chartId)?.type;
      if (chartType && this.hasChartDataChanged()) {
        chartData = this.enableAnimationInChartData(chartData);
        this.chartAnimationPlugin.disableAnimationForChart(this.animationChartId, chartType);
      }
    }

    if (chartData.data && chartData.data.datasets) {
      this.chart!.data = chartData.data;
      if (chartData.options?.plugins?.title) {
        this.chart!.config.options!.plugins!.title = chartData.options.plugins.title;
      }
    } else {
      this.chart!.data.datasets = [];
    }
    this.chart!.config.options = chartData.options;
    this.chart!.update();
  }

  private hasChartDataChanged() {
    return !deepEquals(
      this.getChartDataInRuntime(this.currentRuntime),
      this.getChartDataInRuntime(this.chartRuntime)
    );
  }

  protected enableAnimationInChartData(
    chartData: ChartConfiguration<any>
  ): ChartConfiguration<any> {
    return {
      ...chartData,
      options: { ...chartData.options, animation: { animateRotate: true } },
    };
  }

  private getChartDataInRuntime(runtime: ChartJSRuntime) {
    const data = runtime.chartJsConfig.data;
    return {
      labels: data.labels,
      dataset: data.datasets.map((dataset) => ({
        data: dataset.data,
        label: dataset.label,
        tree: dataset.tree,
        labelsAndValues: dataset.labelsAndValues,
      })),
    };
  }

  get animationChartId() {
    return this.props.isFullScreen ? this.props.chartId + "-fullscreen" : this.props.chartId;
  }
}
