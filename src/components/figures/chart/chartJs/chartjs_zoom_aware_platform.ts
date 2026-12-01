import type { Chart, ChartEvent, DomPlatform } from "chart.js";

/**
 * Chart.js platform that adapts the chart to the spreadsheet zoom
 */
export function createZoomAwareChartJsPlatform(
  getZoom: () => number
): typeof DomPlatform | undefined {
  const BaseDomPlatform = globalThis.Chart?.DomPlatform;
  if (!BaseDomPlatform) {
    return undefined;
  }
  return class ZoomAwarePlatform extends BaseDomPlatform {
    // The canvas is displayed `zoom` times: scale its pixels too, to match the screen pixels
    getDevicePixelRatio() {
      return super.getDevicePixelRatio() * getZoom();
    }

    // getBoundingClientRect() is zoomed: use the unzoomed container size to avoid a flicker
    getMaximumSize(
      canvas: HTMLCanvasElement,
      width?: number,
      height?: number,
      aspectRatio?: number
    ) {
      const container = canvas.parentElement;
      if ((width === undefined || height === undefined) && container) {
        // exact container size, same as the ResizeObserver gives (clientWidth is rounded)
        const style = getComputedStyle(container);
        width = parseFloat(style.width) || container.clientWidth;
        height = parseFloat(style.height) || container.clientHeight;
      }
      return super.getMaximumSize(canvas, width, height, aspectRatio);
    }

    // offsetX/offsetY are zoomed: unzoom them so tooltips and clicks target the right element
    addEventListener(chart: Chart, type: string, listener: (event: ChartEvent) => void) {
      // Despite the typing, these listeners get (width, height) or nothing, not a ChartEvent
      // https://github.com/chartjs/Chart.js/blob/v4.5.0/src/platform/platform.dom.js#L331-L343
      if (type === "attach" || type === "detach" || type === "resize") {
        return super.addEventListener(chart, type, listener);
      }
      super.addEventListener(chart, type, (event: ChartEvent) => {
        const zoom = getZoom();
        if (event.x !== null && event.y !== null) {
          event.x /= zoom;
          event.y /= zoom;
        }
        listener(event);
      });
    }
  };
}

// Chart.js doesn't detect a zoom change, and caches the pixel ratio until the next update
export function rescaleChartJs(chart: Chart | undefined) {
  if (!chart || chart.currentDevicePixelRatio === chart.platform.getDevicePixelRatio()) {
    return;
  }
  chart.update("none");
  chart.resize();
}
