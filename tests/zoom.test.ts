import { DOMCoordinates, Model } from "../src";
import {
  DEFAULT_CELL_HEIGHT,
  DEFAULT_CELL_WIDTH,
  GROUP_LAYER_WIDTH,
  HEADER_HEIGHT,
  HEADER_WIDTH,
  SCROLLBAR_WIDTH,
  ZOOM_VALUES,
} from "../src/constants";
import { ViewportsPlugin } from "../src/owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../src/owl_plugins/zoom_plugin";
import { Pixel } from "../src/types/misc";
import { SpreadsheetActionEnv } from "../src/types/spreadsheet_env";
import { registerCleanup } from "./setup/jest.setup";
import {
  createSheet,
  freezeColumns,
  freezeRows,
  groupColumns,
  groupRows,
  setCellContent,
  setViewportOffset,
  setZoom,
} from "./test_helpers/commands_helpers";
import {
  clickCell,
  clickHeader,
  hoverCell,
  keyDown,
  rightClickCell,
  triggerPointerEvent,
  triggerWheelEvent,
  zoomWithWheel,
} from "./test_helpers/dom_helper";
import { getSelectionAnchorCellXc } from "./test_helpers/getters_helpers";
import {
  makeSpreadsheetActionTestEnv,
  mountSpreadsheet,
  nextTick,
  typeInComposerGrid,
  useJestFakeTimers,
} from "./test_helpers/helpers";
import { extendMockGetBoundingClientRect } from "./test_helpers/mock_helpers";

let fixture: HTMLElement;
let model: Model;
let env: SpreadsheetActionEnv;

/** Screen rect of the grid container (or the dashboard) when its rect is mocked */
const gridContainer = {
  x: 100,
  y: 50,
  width: 1000 + HEADER_WIDTH,
  height: 1000 + HEADER_HEIGHT,
};

/** Sheet position under the mouse, up to a constant offset (headers scale with the zoom) */
function getSheetPositionUnderMouse(mouse: DOMCoordinates, centeringMargin: Pixel = 0) {
  const zoom = getZoom();
  const { scrollX, scrollY } = getScroll();
  return {
    x: scrollX + (mouse.x - gridContainer.x - centeringMargin) / zoom,
    y: scrollY + (mouse.y - gridContainer.y) / zoom,
  };
}

function getZoom() {
  return env.getPlugin(ZoomPlugin).zoomLevel();
}

function getScroll() {
  return env.getPlugin(ViewportsPlugin).activeSheetScrollInfo;
}

useJestFakeTimers();

afterAll(() => {
  jest.useRealTimers();
});

describe("Spreadsheet zoom tests", () => {
  describe.each(ZOOM_VALUES.map((zoom) => zoom / 100))("Zoom tests selection %s", (zoom) => {
    beforeEach(async () => {
      ({ model, fixture, env } = await mountSpreadsheet());
      setZoom(env, zoom);
      await nextTick();
    });
    test("can render a sheet with zoom", async () => {
      expect(fixture.querySelector(".o-grid-overlay")).not.toBeNull();
    });

    test("can click on a cell to select it", async () => {
      setCellContent(model, "B2", "b2");
      setCellContent(model, "B3", "b3");
      await clickCell(env, "C8", {}, { clickInMiddle: true });
      expect(getSelectionAnchorCellXc(model)).toBe("C8");
    });

    test("can click on the edge of a cell to select it", async () => {
      setCellContent(model, "B2", "b2");
      setCellContent(model, "B3", "b3");
      // by default we click on top left
      await clickCell(env, "C8");
      expect(getSelectionAnchorCellXc(model)).toBe("C8");
      await clickCell(
        env,
        "C8",
        {},
        { offsetX: DEFAULT_CELL_WIDTH * zoom - 1, offsetY: DEFAULT_CELL_HEIGHT * zoom - 1 }
      );
      expect(getSelectionAnchorCellXc(model)).toBe("C8");
    });

    test("can select a COL header", async () => {
      setCellContent(model, "B2", "b2");
      setCellContent(model, "B3", "b3");
      await clickHeader(env, "COL", 2, {});
      expect(getSelectionAnchorCellXc(model)).toBe("C1");
    });

    test("can select a ROW header", async () => {
      setCellContent(model, "B2", "b2");
      setCellContent(model, "B3", "b3");
      await clickHeader(env, "ROW", 2, {});
      expect(getSelectionAnchorCellXc(model)).toBe("A4");
    });

    test("can hover a cell to show its error", async () => {
      setCellContent(model, "A10", "=1/0");
      expect(fixture.querySelector(".o-error-tooltip")).toBeFalsy();
      await hoverCell(env, "A10", 400);
      expect(fixture.querySelector(".o-error-tooltip")).toBeTruthy();
    });
  });
});

describe("Dashboard zoom tests", () => {
  describe.each(ZOOM_VALUES.map((zoom) => zoom / 100))("Zoom tests selection %s", (zoom) => {
    beforeEach(async () => {
      ({ model, fixture, env } = await mountSpreadsheet());
      setZoom(env, zoom);
      setCellContent(model, "C8", "=1/0");
      model.updateMode("dashboard");
      await nextTick();
    });
    test("can render a sheet with zoom", async () => {
      expect(fixture.querySelector(".o-grid-overlay")).not.toBeNull();
    });

    test("can hover a cell to show its error", async () => {
      expect(fixture.querySelector(".o-error-tooltip")).toBeNull();
      await hoverCell(env, "C8", 400);
      expect(fixture.querySelector(".o-error-tooltip")).toBeTruthy();
    });
  });
});

describe("ZoomPlugin", () => {
  test("zoom is clamped to the [0.5, 2] range", () => {
    env = makeSpreadsheetActionTestEnv();
    setZoom(env, 0.4);
    expect(getZoom()).toBe(0.5);
    setZoom(env, 2.1);
    expect(getZoom()).toBe(2);
  });

  test("setting NaN as zoom is cancelled and keeps the current zoom level", () => {
    env = makeSpreadsheetActionTestEnv();
    setZoom(env, 1.5);
    setZoom(env, NaN);
    expect(getZoom()).toBe(1.5);
  });

  test("zoom is rounded to avoid floating point precision issues", () => {
    env = makeSpreadsheetActionTestEnv();
    setZoom(env, 1.1 + 0.1);
    expect(getZoom()).toBe(1.2);
    setZoom(env, 1.23456);
    expect(getZoom()).toBe(1.235);
  });
});

describe("Zoom with ctrl+wheel", () => {
  test("does not open the popover of another cell when the mouse does not move", async () => {
    ({ model, env } = await mountSpreadsheet());
    // E22 is where the mouse would be if its position was not updated after the zoom
    setCellContent(model, "E22", "=1/0");
    await hoverCell(env, "E20", 400);
    const mouseOverE20 = {
      x: HEADER_WIDTH + 4.5 * DEFAULT_CELL_WIDTH,
      y: HEADER_HEIGHT + 19.5 * DEFAULT_CELL_HEIGHT,
    };
    zoomWithWheel(".o-grid", "in", mouseOverE20);
    jest.advanceTimersByTime(600);
    await nextTick();
    expect(".o-error-tooltip").toHaveCount(0);

    await hoverCell(env, "E22", 400);
    expect(".o-error-tooltip").toHaveCount(1);
  });

  test("over a context menu, it zooms nothing", async () => {
    ({ env } = await mountSpreadsheet());
    await rightClickCell(env, "B2");
    const ev = zoomWithWheel(".o-menu", "in");
    expect(ev.defaultPrevented).toBe(true);
    expect(getZoom()).toBe(1);
  });

  test("while editing a cell, it zooms neither the page nor the spreadsheet", async () => {
    ({ env } = await mountSpreadsheet());
    await typeInComposerGrid("hello");
    const ev = zoomWithWheel(".o-grid", "in");
    expect(ev.defaultPrevented).toBe(true);
    expect(getZoom()).toBe(1);

    await keyDown({ key: "Escape" });
    zoomWithWheel(".o-grid", "in");
    expect(getZoom()).toBe(1.1);
  });

  test("a wheel notch zooms the spreadsheet by exactly 10%, instead of the page", async () => {
    ({ env } = await mountSpreadsheet());
    setZoom(env, 1.05);
    const ev = zoomWithWheel(".o-grid", "in");
    expect(ev.defaultPrevented).toBe(true);
    expect(getZoom()).toBe(1.15);
    setZoom(env, 1.05);
    zoomWithWheel(".o-grid", "out");
    expect(getZoom()).toBe(0.95);
  });

  test("a Firefox wheel notch, sent in lines, zooms 10%, a horizontal one does not zoom", async () => {
    ({ env } = await mountSpreadsheet());
    const inLines = { ctrlKey: true, deltaMode: WheelEvent.DOM_DELTA_LINE };
    triggerWheelEvent(".o-grid", { ...inLines, deltaX: 3 });
    expect(getZoom()).toBe(1);
    // 3 lines is a full notch, though as pixels it would be a small trackpad pinch
    triggerWheelEvent(".o-grid", { ...inLines, deltaY: -3 });
    expect(getZoom()).toBe(1.1);
  });

  test.each([
    ["column headers", 400, HEADER_HEIGHT / 2, "scrollX"],
    ["row headers", HEADER_WIDTH / 2, 300, "scrollY"],
    ["frozen rows", 400, HEADER_HEIGHT + 2 * DEFAULT_CELL_HEIGHT, "scrollX"],
    ["frozen columns", HEADER_WIDTH + DEFAULT_CELL_WIDTH, 300, "scrollY"],
  ] as const)("zooming over the %s only changes %s", async (_, x, y, scrolledAxis) => {
    ({ model, env } = await mountSpreadsheet());
    freezeRows(model, 5);
    freezeColumns(model, 2);
    setViewportOffset(env, 500, 1000);
    const before = { ...getScroll() };
    zoomWithWheel(".o-grid", "in", { x, y });
    const after = getScroll();
    const changedAxes = (["scrollX", "scrollY"] as const).filter(
      (axis) => after[axis] !== before[axis]
    );
    expect(changedAxes).toEqual([scrolledAxis]);
  });

  test("follows a trackpad pinch, sent as ctrl+wheel events with small deltas", async () => {
    ({ env } = await mountSpreadsheet());
    // browsers send a pinch of scale s as deltaY = -100 * ln(s)
    triggerWheelEvent(".o-grid", { ctrlKey: true, deltaY: -100 * Math.log(1.05) });
    expect(getZoom()).toBe(1.05);
    triggerWheelEvent(".o-grid", { ctrlKey: true, deltaY: -100 * Math.log(1 / 1.05) });
    expect(getZoom()).toBe(1);
  });

  test("a fast trackpad pinch zooms at most 10% per event", async () => {
    ({ env } = await mountSpreadsheet());
    triggerWheelEvent(".o-grid", { ctrlKey: true, deltaY: -40 });
    expect(getZoom()).toBe(1.1);
    triggerWheelEvent(".o-grid", { ctrlKey: true, deltaY: 40 });
    expect(getZoom()).toBe(1);
  });

  test("on macOS, zooms with ctrl or cmd + wheel", async () => {
    const mockUserAgent = jest.spyOn(navigator, "userAgent", "get");
    mockUserAgent.mockImplementation(() => "Mac");
    registerCleanup(() => mockUserAgent.mockRestore());
    ({ env } = await mountSpreadsheet());
    triggerWheelEvent(".o-grid", { ctrlKey: true, deltaY: -100 });
    expect(getZoom()).toBe(1.1);
    triggerWheelEvent(".o-grid", { metaKey: true, deltaY: -100 });
    expect(getZoom()).toBe(1.2);
  });
});

describe("Zoom anchoring", () => {
  test("keeps the row under the mouse when the frozen columns fill the view", async () => {
    ({ model, env } = await mountSpreadsheet());
    extendMockGetBoundingClientRect({ "o-grid-container": () => gridContainer });
    freezeColumns(model, 8);
    setZoom(env, 1.3);
    await nextTick();
    setViewportOffset(env, 500, 1000);
    const mouse = { x: 900, y: 600 };
    const sheetPosition = getSheetPositionUnderMouse(mouse);

    // at 140%, the frozen columns leave no space to scroll horizontally
    zoomWithWheel(".o-grid", "in", mouse);
    expect(getScroll().scrollX).toBe(0);
    expect(getSheetPositionUnderMouse(mouse).y).toBeCloseTo(sheetPosition.y);
  });

  test("the point under the mouse does not move, with header groups and max scroll", async () => {
    ({ model, env } = await mountSpreadsheet());
    extendMockGetBoundingClientRect({ "o-grid-container": () => gridContainer });
    groupRows(model, 1, 3);
    groupColumns(model, "B", "D");
    // scrolled to the end, where the scroll is limited the most
    const { maxOffsetX, maxOffsetY } = env.getPlugin(ViewportsPlugin).maximumSheetOffset;
    setViewportOffset(env, maxOffsetX, maxOffsetY);
    const mouse = { x: 500, y: 400 };
    const sheetPosition = getSheetPositionUnderMouse(mouse);

    for (const direction of ["in", "in", "out", "out"] as const) {
      zoomWithWheel(".o-grid", direction, mouse);
      await nextTick();
      const { x, y } = getSheetPositionUnderMouse(mouse);
      expect(x).toBeCloseTo(sheetPosition.x);
      expect(y).toBeCloseTo(sheetPosition.y);
    }
  });

  test("keeps the rows under the mouse when the dashboard sheet is centered", async () => {
    ({ model, env } = await mountSpreadsheet());
    extendMockGetBoundingClientRect({ "o-grid": () => gridContainer });
    // narrower than the dashboard, even at the max zoom
    createSheet(model, { cols: 5, activate: true });
    model.updateMode("dashboard");
    await nextTick();
    const mouse = { x: 500, y: 300 };
    setViewportOffset(env, 0, 1000);
    const sheetPosition = getSheetPositionUnderMouse(mouse);

    for (const direction of ["in", "in", "out", "out"] as const) {
      zoomWithWheel(".o-grid", direction, mouse);
      await nextTick();
      expect(getScroll().scrollX).toBe(0);
      expect(getSheetPositionUnderMouse(mouse).y).toBeCloseTo(sheetPosition.y);
    }
  });

  test("keeps the part of the dashboard under the mouse when the centered sheet becomes wider", async () => {
    ({ model, env } = await mountSpreadsheet());
    extendMockGetBoundingClientRect({ "o-grid": () => gridContainer });
    const sheetWidth = 10 * DEFAULT_CELL_WIDTH;
    createSheet(model, { cols: 10, activate: true });
    model.updateMode("dashboard");
    await nextTick();
    const mouse = { x: 700, y: 300 };
    setViewportOffset(env, 0, 1000);
    const centeringMargin = (gridContainer.width - sheetWidth) / 2;
    const sheetPosition = getSheetPositionUnderMouse(mouse, centeringMargin);

    // at 110%, wider than the dashboard: no longer centered
    zoomWithWheel(".o-grid", "in", mouse);
    const { x, y } = getSheetPositionUnderMouse(mouse);
    expect(x).toBeCloseTo(sheetPosition.x);
    expect(y).toBeCloseTo(sheetPosition.y);
  });

  test("the dashboard does not scroll when Firefox rescales the scrollbar", async () => {
    ({ model, env, fixture } = await mountSpreadsheet());
    model.updateMode("dashboard");
    setViewportOffset(env, 0, 1000);
    await nextTick();
    const dashboard = fixture.querySelector<HTMLElement>(".o-dashboard-grid")!;
    const scrollbar = fixture.querySelector<HTMLElement>(".o-scrollbar.vertical")!;
    // Firefox rescales the scroll when the CSS zoom changes, jsdom does not
    jest.spyOn(dashboard.style, "setProperty").mockImplementation(() => {
      scrollbar.scrollTop /= getZoom();
    });

    zoomWithWheel(".o-grid", "in");
    await nextTick();
    scrollbar.dispatchEvent(new Event("scroll"));
    expect(dashboard.style.setProperty).toHaveBeenCalledWith("zoom", "1.1");
    expect(getScroll().scrollY).toBe(1000);
  });

  test.each(["normal", "dashboard"] as const)(
    "a touch pinch keeps the part of the sheet under the middle of the fingers in place in %s mode",
    async (mode) => {
      ({ model, env } = await mountSpreadsheet());
      extendMockGetBoundingClientRect({
        "o-grid-container": () => gridContainer,
        "o-grid": () => gridContainer,
      });
      model.updateMode(mode);
      await nextTick();
      setViewportOffset(env, 500, 1000);

      const left = { pointerId: 1, x: 450, y: 400 };
      const right = { pointerId: 2, x: 550, y: 450 };
      const triggerFinger = (type: string, { pointerId, x, y }: typeof left) =>
        triggerPointerEvent(".o-grid-overlay", type, x, y, { pointerId, bubbles: true });
      triggerFinger("pointerdown", left);
      triggerFinger("pointerdown", right);

      // the fingers move apart, one at a time
      for (const finger of [right, left, right, left]) {
        finger.x += finger === right ? 40 : -40;
        const middle = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
        const before = getSheetPositionUnderMouse(middle);
        triggerFinger("pointermove", finger);
        await nextTick();
        const after = getSheetPositionUnderMouse(middle);
        expect(after.x).toBeCloseTo(before.x);
        expect(after.y).toBeCloseTo(before.y);
      }
      expect(getZoom()).toBeGreaterThan(1);
    }
  );
});

describe("Grid size at any zoom", () => {
  test("the sheet view fills the grid container, with header groups", async () => {
    ({ model, env } = await mountSpreadsheet());
    extendMockGetBoundingClientRect({ "o-grid-container": () => gridContainer });
    groupRows(model, 1, 3);
    groupColumns(model, "B", "D");
    // one layer of header groups with a 1px margin on each side
    const headerGroupsSize = GROUP_LAYER_WIDTH + 2;

    for (const zoom of [0.5, 1, 1.5, 2]) {
      setZoom(env, zoom);
      await nextTick();
      window.resizers.resize();
      const { width, height } = env.getPlugin(ViewportsPlugin).sheetViewDimension;
      const usedWidth = (headerGroupsSize + HEADER_WIDTH + width) * zoom + SCROLLBAR_WIDTH;
      const usedHeight = (headerGroupsSize + HEADER_HEIGHT + height) * zoom + SCROLLBAR_WIDTH;
      // the sheet view is rounded down to a sheet pixel
      expect(gridContainer.width - usedWidth).toBeBetween(0, zoom);
      expect(gridContainer.height - usedHeight).toBeBetween(0, zoom);
    }
  });

  test("the dashboard sheet view fills the dashboard", async () => {
    ({ model, env } = await mountSpreadsheet());
    extendMockGetBoundingClientRect({ "o-grid": () => gridContainer });
    model.updateMode("dashboard");

    for (const zoom of [0.5, 1, 1.5, 2]) {
      setZoom(env, zoom);
      await nextTick();
      window.resizers.resize();
      const { width, height } = env.getPlugin(ViewportsPlugin).sheetViewDimension;
      // the sheet view is rounded down to a sheet pixel
      expect(gridContainer.width - width * zoom - SCROLLBAR_WIDTH).toBeBetween(0, zoom);
      expect(gridContainer.height - height * zoom - SCROLLBAR_WIDTH).toBeBetween(0, zoom);
    }
  });
});
