import type { Chart, ChartEvent, DomPlatform } from "chart.js";

let zoomAwarePlatform: typeof DomPlatform | undefined;

/** Chart.js platform that converts the zoomed browser values to unzoomed chart values */
export function getZoomAwareChartJsPlatform(): typeof DomPlatform | undefined {
  const BaseDomPlatform = globalThis.Chart?.DomPlatform;
  if (!BaseDomPlatform) {
    return undefined;
  }
  if (!(zoomAwarePlatform?.prototype instanceof BaseDomPlatform)) {
    zoomAwarePlatform = class ZoomAwarePlatform extends BaseDomPlatform {
      private canvas?: HTMLCanvasElement;

      acquireContext(canvas: HTMLCanvasElement, options?: CanvasRenderingContext2DSettings) {
        this.canvas = canvas;
        return super.acquireContext(canvas, options);
      }

      // The canvas is displayed `zoom` times bigger: give it more pixels so it isn't blurry
      getDevicePixelRatio() {
        const zoom = this.canvas ? getCssZoom(this.canvas) : 1;
        return super.getDevicePixelRatio() * zoom;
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
          // exact size, same as the ResizeObserver gives (clientWidth is rounded)
          // if the container gets a padding, subtract it here
          const style = getComputedStyle(container);
          width = parseFloat(style.width) || container.clientWidth;
          height = parseFloat(style.height) || container.clientHeight;
        }
        return super.getMaximumSize(canvas, width, height, aspectRatio);
      }

      // offsetX/offsetY are zoomed: unzoom them so tooltips and clicks target the right element
      addEventListener(chart: Chart, type: string, listener: (event: ChartEvent) => void) {
        // Not mouse events: their listener doesn't receive a ChartEvent
        if (type === "attach" || type === "detach" || type === "resize") {
          return super.addEventListener(chart, type, listener);
        }
        super.addEventListener(chart, type, (event: ChartEvent) => {
          const zoom = getCssZoom(chart.canvas);
          if (event.x !== null && event.y !== null) {
            event.x /= zoom;
            event.y /= zoom;
          }
          listener(event);
        });
      }
    };
  }
  return zoomAwarePlatform;
}

function getCssZoom(element: Element): number {
  if (typeof element.currentCSSZoom === "number") {
    return element.currentCSSZoom;
  }
  // Browsers without currentCSSZoom, like Safari 17
  let zoom = 1;
  for (let el: Element | null = element; el; el = el.parentElement) {
    zoom *= parseFloat(getComputedStyle(el).zoom) || 1;
  }
  return zoom;
}

// Chart.js doesn't detect a zoom change, and caches the pixel ratio until the next update
export function rescaleChartJs(chart: Chart | undefined) {
  if (!chart || chart.currentDevicePixelRatio === chart.platform.getDevicePixelRatio()) {
    return;
  }
  chart.update("none");
  chart.resize();
}
