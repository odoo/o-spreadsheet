import { Model } from "../../../src";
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

/** CSS zoom changes the bounding rect of the container, not its layout size */
function mockContainerSize(className: string, width: number, height: number, zoom: number) {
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
