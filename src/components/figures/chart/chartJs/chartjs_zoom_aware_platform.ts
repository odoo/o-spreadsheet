import type { DomPlatform } from "chart.js";

let zoomAwarePlatform: typeof DomPlatform | undefined;

/** Chart.js platform that converts the zoomed browser values to unzoomed chart values */
export function getZoomAwareChartJsPlatform(): typeof DomPlatform | undefined {
  const BaseDomPlatform = globalThis.Chart?.DomPlatform;
  if (!BaseDomPlatform) {
    return undefined;
  }
  if (!(zoomAwarePlatform?.prototype instanceof BaseDomPlatform)) {
    zoomAwarePlatform = class ZoomAwarePlatform extends BaseDomPlatform {
      // getBoundingClientRect() is zoomed: use the unzoomed container size to avoid a flicker
      getMaximumSize(
        canvas: HTMLCanvasElement,
        width?: number,
        height?: number,
        aspectRatio?: number
      ) {
        const container = canvas.parentElement;
        if ((width === undefined || height === undefined) && container) {
          // exact size, same as the ResizeObserver gives (clientWidth is rounded)
          // if the container gets a padding, subtract it here
          const style = getComputedStyle(container);
          width = parseFloat(style.width) || container.clientWidth;
          height = parseFloat(style.height) || container.clientHeight;
        }
        return super.getMaximumSize(canvas, width, height, aspectRatio);
      }
    };
  }
  return zoomAwarePlatform;
}
