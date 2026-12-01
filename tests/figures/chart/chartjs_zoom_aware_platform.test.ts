import { Model } from "../../../src";
import { createChart } from "../../test_helpers/commands_helpers";
import { triggerMouseEvent } from "../../test_helpers/dom_helper";
import { createModelFromGrid, mountSpreadsheet, nextTick } from "../../test_helpers/helpers";
import { extendMockGetBoundingClientRect } from "../../test_helpers/mock_helpers";

async function mountChart(
  model: Model,
  definition: Parameters<typeof createChart>[1],
  canvasSelector = ".o-figure-canvas"
) {
  const { fixture } = await mountSpreadsheet({ model });
  createChart(model, definition);
  await nextTick();
  const canvas = fixture.querySelector<HTMLCanvasElement>(canvasSelector)!;
  // jsdom does not implement CSS zoom: give the canvas the zoom of the grid, like a browser
  Object.defineProperty(canvas, "currentCSSZoom", {
    get: () => model.getters.getViewportZoomLevel(),
  });
  return canvas;
}

/** CSS zoom changes the bounding rect of the container, not its layout size */
function mockContainerSize(className: string, width: number, height: number, zoom = 1) {
  for (const [property, size] of [
    ["clientWidth", width],
    ["clientHeight", height],
  ] as const) {
    const spy = jest.spyOn(HTMLDivElement.prototype, property, "get");
    // keep the default size mocked in jest.setup.ts for the other elements
    const defaultSize = spy.getMockImplementation()!;
    spy.mockImplementation(function (this: HTMLDivElement) {
      return this.classList.contains(className) ? size : defaultSize.call(this);
    });
  }
  extendMockGetBoundingClientRect({
    [className]: () => ({ width: width * zoom, height: height * zoom }),
  });
}

/** Chart.js resizes and handles the events in an animation frame */
function nextAnimationFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

test.each([0.5, 2])("Chart is sized from its container layout size at zoom %s", async (zoom) => {
  // the browser zooms the bounding rect of the container, not its layout size
  mockContainerSize("o-chart-container", 400, 300, zoom);
  const canvas = await mountChart(new Model(), { type: "pie" });
  expect(canvas.style.width).toBe("400px");
  expect(canvas.style.height).toBe("300px");
});

test.each([0.5, 2])(
  "Zoomable chart slicer is sized from its container layout size at zoom %s",
  async (zoom) => {
    mockContainerSize("o-master-chart-container", 400, 60, zoom);
    const canvas = await mountChart(
      new Model(),
      { type: "line", zoomable: true },
      ".o-master-chart-canvas"
    );
    expect(canvas.style.width).toBe("400px");
    expect(canvas.style.height).toBe("60px");
  }
);

test.each([0.5, 2])("Hovering a pie slice activates it at zoom %s", async (zoom) => {
  mockContainerSize("o-chart-container", 400, 300);
  const model = createModelFromGrid({ A1: "1", A2: "2", A3: "3" });
  const canvas = await mountChart(model, { type: "pie", dataSets: [{ dataRange: "A1:A3" }] });
  model.dispatch("SET_ZOOM", { zoom });
  const chart = window.Chart.getChart(canvas)!;
  const { x, y } = chart.getDatasetMeta(0).data[1].tooltipPosition(false);
  // in the browser, the mouse offset on the canvas includes the CSS zoom
  triggerMouseEvent(canvas, "mousemove", x * zoom, y * zoom);
  await nextAnimationFrame();
  expect(chart.getActiveElements()).toMatchObject([{ index: 1 }]);
});

test.each([0.5, 2])("Chart has enough pixels to be sharp at zoom %s", async (zoom) => {
  mockContainerSize("o-chart-container", 400, 300);
  const model = new Model();
  const canvas = await mountChart(model, { type: "pie" });
  await nextAnimationFrame();
  expect([canvas.width, canvas.height]).toEqual([400, 300]);
  model.dispatch("SET_ZOOM", { zoom });
  await nextTick();
  expect([canvas.width, canvas.height]).toEqual([400 * zoom, 300 * zoom]);
  expect(canvas.style.width).toBe("400px");
  expect(canvas.style.height).toBe("300px");
});

test("Zoomable chart slicer has enough pixels to be sharp at zoom 2", async () => {
  mockContainerSize("o-master-chart-container", 400, 60);
  const model = new Model();
  const canvas = await mountChart(
    model,
    { type: "line", zoomable: true },
    ".o-master-chart-canvas"
  );
  await nextAnimationFrame();
  model.dispatch("SET_ZOOM", { zoom: 2 });
  await nextTick();
  expect([canvas.width, canvas.height]).toEqual([800, 120]);
});
