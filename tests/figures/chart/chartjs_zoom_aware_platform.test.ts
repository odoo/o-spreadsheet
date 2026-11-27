import { Model } from "../../../src";
import { registerCleanup } from "../../setup/jest.setup";
import { createChart } from "../../test_helpers/commands_helpers";
import { mountSpreadsheet, nextTick } from "../../test_helpers/helpers";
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
function mockContainerSize(className: string, width: number, height: number, zoom: number) {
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
