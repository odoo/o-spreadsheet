import { Model } from "../../../src";
import { registerCleanup } from "../../setup/jest.setup";
import { toChartDataSource } from "../../test_helpers/chart_helpers";
import { createChart } from "../../test_helpers/commands_helpers";
import { click, triggerMouseEvent } from "../../test_helpers/dom_helper";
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
  return fixture.querySelector<HTMLCanvasElement>(canvasSelector)!;
}

/** CSS zoom changes the bounding rect of the container, not its computed size */
function mockContainerSize(className: string, width: number, height: number, zoom = 1) {
  const getComputedStyle = window.getComputedStyle;
  const spy = jest.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = getComputedStyle(element, pseudo);
    if (element.classList.contains(className)) {
      style.width = `${width}px`;
      style.height = `${height}px`;
    }
    return style;
  });
  registerCleanup(() => spy.mockRestore());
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
  const model = new Model();
  const canvas = await mountChart(model, { type: "pie" });
  expect(canvas.style.width).toBe("400px");
  expect(canvas.style.height).toBe("300px");
  model.dispatch("SET_ZOOM", { zoom });
  await nextTick();
  // the canvas has one pixel per screen pixel, so it isn't blurry
  expect([canvas.width, canvas.height]).toEqual([400 * zoom, 300 * zoom]);
});

test.each([0.5, 2])(
  "Zoomable chart slicer is sized from its container layout size at zoom %s",
  async (zoom) => {
    mockContainerSize("o-master-chart-container", 400, 60, zoom);
    const model = new Model();
    const canvas = await mountChart(
      model,
      { type: "line", zoomable: true },
      ".o-master-chart-canvas"
    );
    expect(canvas.style.width).toBe("400px");
    expect(canvas.style.height).toBe("60px");
    model.dispatch("SET_ZOOM", { zoom });
    await nextTick();
    expect([canvas.width, canvas.height]).toEqual([400 * zoom, 60 * zoom]);
  }
);

test.each([0.5, 2])("Hovering a pie slice activates it at zoom %s", async (zoom) => {
  mockContainerSize("o-chart-container", 400, 300);
  const model = createModelFromGrid({ A1: "1", A2: "2", A3: "3" });
  const canvas = await mountChart(model, {
    type: "pie",
    ...toChartDataSource({ dataSets: [{ dataRange: "A1:A3" }] }),
  });
  model.dispatch("SET_ZOOM", { zoom });
  const chart = window.Chart.getChart(canvas)!;
  const { x, y } = chart.getDatasetMeta(0).data[1].tooltipPosition(false);
  // in the browser, the mouse offset on the canvas includes the CSS zoom
  triggerMouseEvent(canvas, "mousemove", x * zoom, y * zoom);
  await nextAnimationFrame();
  expect(chart.getActiveElements()).toMatchObject([{ index: 1 }]);
});

test("Full screen chart is not zoomed", async () => {
  mockContainerSize("o-chart-container", 400, 300);
  const model = createModelFromGrid({ A1: "1", A2: "2", A3: "3" });
  await mountChart(model, {
    type: "pie",
    ...toChartDataSource({ dataSets: [{ dataRange: "A1:A3" }] }),
  });
  model.dispatch("SET_ZOOM", { zoom: 2 });
  model.updateMode("dashboard");
  await nextTick();
  await click(document.body, ".o-figure [data-id='fullScreenChart']");
  const canvas = document.querySelector<HTMLCanvasElement>(".o-fullscreen-figure canvas")!;
  await nextAnimationFrame();
  // the full screen figure is displayed outside of the zoomed dashboard
  expect([canvas.width, canvas.height]).toEqual([400, 300]);
  const chart = window.Chart.getChart(canvas)!;
  const onHover = jest.fn();
  chart.options.onHover = onHover;
  triggerMouseEvent(canvas, "mousemove", 100, 50);
  await nextAnimationFrame();
  expect(onHover).toHaveBeenCalledWith(expect.objectContaining({ x: 100, y: 50 }), [], chart);
});
