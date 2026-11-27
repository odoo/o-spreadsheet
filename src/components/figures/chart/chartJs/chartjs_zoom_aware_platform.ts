import type { DomPlatform } from "chart.js";

/**
 * Chart.js platform that adapts the chart to the spreadsheet zoom
 */
export function createZoomAwareChartJsPlatform(): typeof DomPlatform | undefined {
  const BaseDomPlatform = globalThis.Chart?.DomPlatform;
  if (!BaseDomPlatform) {
    return undefined;
  }
  return class ZoomAwarePlatform extends BaseDomPlatform {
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
  };
}
