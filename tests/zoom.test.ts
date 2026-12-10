import { DOMCoordinates, Model } from "../src";
import {
  DEFAULT_CELL_HEIGHT,
  DEFAULT_CELL_WIDTH,
  HEADER_HEIGHT,
  HEADER_WIDTH,
  ZOOM_VALUES,
} from "../src/constants";
import { ViewportsPlugin } from "../src/owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../src/owl_plugins/zoom_plugin";
import { SpreadsheetActionEnv } from "../src/types/spreadsheet_env";
import {
  createSheet,
  freezeColumns,
  freezeRows,
  setCellContent,
  setViewportOffset,
  setZoom,
} from "./test_helpers/commands_helpers";
import { clickCell, clickHeader, hoverCell, zoomWithWheel } from "./test_helpers/dom_helper";
import { getSelectionAnchorCellXc } from "./test_helpers/getters_helpers";
import {
  makeSpreadsheetActionTestEnv,
  mountSpreadsheet,
  nextTick,
  useJestFakeTimers,
} from "./test_helpers/helpers";
import { extendMockGetBoundingClientRect } from "./test_helpers/mock_helpers";

/** Position in the sheet of the point under the mouse (the grid is at the top left of the page) */
function getSheetPositionUnderMouse(env: SpreadsheetActionEnv, mouse: DOMCoordinates) {
  const zoom = env.getPlugin(ZoomPlugin).zoomLevel();
  const { scrollX, scrollY } = getScroll(env);
  return { x: scrollX + mouse.x / zoom, y: scrollY + mouse.y / zoom };
}

function getScroll(env: SpreadsheetActionEnv) {
  return env.getPlugin(ViewportsPlugin).activeSheetScrollInfo;
}

function mockGridScreenSize(env: SpreadsheetActionEnv) {
  extendMockGetBoundingClientRect({
    "o-grid": () => ({ width: (1000 + HEADER_WIDTH) / env.getPlugin(ZoomPlugin).zoomLevel() }),
  });
}

let fixture: HTMLElement;
let model: Model;
let env: SpreadsheetActionEnv;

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
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(0.5);
    setZoom(env, 2.1);
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(2);
  });

  test("setting NaN as zoom is cancelled and keeps the current zoom level", () => {
    env = makeSpreadsheetActionTestEnv();
    setZoom(env, 1.5);
    setZoom(env, NaN);
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1.5);
  });

  test("zoom is rounded to avoid floating point precision issues", () => {
    env = makeSpreadsheetActionTestEnv();
    setZoom(env, 1.1 + 0.1);
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1.2);
    setZoom(env, 1.23456);
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1.235);
  });
});

describe("Zoom with ctrl+wheel", () => {
  test("zooms in and out by steps of 10%", async () => {
    ({ env } = await mountSpreadsheet());
    zoomWithWheel(".o-grid", "in");
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1.1);
    zoomWithWheel(".o-grid", "out");
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1);
  });

  test("keeps the part of the sheet under the mouse at the same place", async () => {
    ({ env } = await mountSpreadsheet());
    mockGridScreenSize(env);
    const mouse = { x: 400, y: 300 };
    // scrolled to the end, where the scroll is limited the most
    const { maxOffsetX, maxOffsetY } = env.getPlugin(ViewportsPlugin).maximumSheetOffset;
    setViewportOffset(env, maxOffsetX, maxOffsetY);
    const sheetPosition = getSheetPositionUnderMouse(env, mouse);

    for (const direction of ["in", "in", "out", "out"] as const) {
      zoomWithWheel(".o-grid", direction, mouse);
      expect(getSheetPositionUnderMouse(env, mouse).x).toBeCloseTo(sheetPosition.x);
      expect(getSheetPositionUnderMouse(env, mouse).y).toBeCloseTo(sheetPosition.y);
    }
  });

  test("does not scroll the rows when the mouse is over the column headers", async () => {
    ({ env } = await mountSpreadsheet());
    setViewportOffset(env, 500, 1000);
    zoomWithWheel(".o-grid", "in", { x: 400, y: HEADER_HEIGHT / 2 });
    expect(getScroll(env).scrollY).toBe(1000);
  });

  test("does not scroll the columns when the mouse is over the row headers", async () => {
    ({ env } = await mountSpreadsheet());
    setViewportOffset(env, 500, 1000);
    zoomWithWheel(".o-grid", "in", { x: HEADER_WIDTH / 2, y: 300 });
    expect(getScroll(env).scrollX).toBe(500);
  });

  test("does not scroll the rows when the mouse is over frozen rows", async () => {
    ({ model, env } = await mountSpreadsheet());
    freezeRows(model, 5);
    setViewportOffset(env, 500, 1000);
    zoomWithWheel(".o-grid", "in", { x: 400, y: HEADER_HEIGHT + 2 * DEFAULT_CELL_HEIGHT });
    expect(getScroll(env).scrollY).toBe(1000);
  });

  test("does not scroll the columns when the mouse is over frozen columns", async () => {
    ({ model, env } = await mountSpreadsheet());
    freezeColumns(model, 2);
    setViewportOffset(env, 500, 1000);
    zoomWithWheel(".o-grid", "in", { x: HEADER_WIDTH + DEFAULT_CELL_WIDTH, y: 300 });
    expect(getScroll(env).scrollX).toBe(500);
  });

  test("keeps the rows under the mouse when the dashboard sheet is centered", async () => {
    ({ model, env } = await mountSpreadsheet());
    mockGridScreenSize(env);
    // narrower than the dashboard, even at the max zoom
    createSheet(model, { cols: 5, activate: true });
    model.updateMode("dashboard");
    await nextTick();
    const mouse = { x: 500, y: 300 };
    setViewportOffset(env, 0, 1000);
    const sheetPosition = getSheetPositionUnderMouse(env, mouse);

    for (const direction of ["in", "in", "out", "out"] as const) {
      zoomWithWheel(".o-grid", direction, mouse);
      expect(getScroll(env).scrollX).toBe(0);
      expect(getSheetPositionUnderMouse(env, mouse).y).toBeCloseTo(sheetPosition.y);
    }
  });

  test("keeps the part of the dashboard under the mouse when the centered sheet becomes wider", async () => {
    ({ model, env } = await mountSpreadsheet());
    mockGridScreenSize(env);
    createSheet(model, { cols: 10, activate: true });
    model.updateMode("dashboard");
    await nextTick();
    const mouse = { x: 500, y: 300 };
    setViewportOffset(env, 0, 1000);
    // centered: (1048px dashboard - 960px sheet) / 2
    const sheetPosition = { x: mouse.x - 44, y: getSheetPositionUnderMouse(env, mouse).y };

    const ev = zoomWithWheel(".o-grid", "in", mouse);
    expect(ev.defaultPrevented).toBe(true);
    // at 110%, wider than the dashboard: no longer centered
    expect(getSheetPositionUnderMouse(env, mouse).x).toBeCloseTo(sheetPosition.x);
    expect(getSheetPositionUnderMouse(env, mouse).y).toBeCloseTo(sheetPosition.y);
  });

  test("follows a trackpad pinch, sent as ctrl+wheel events with small deltas", async () => {
    ({ env } = await mountSpreadsheet());
    // browsers send a pinch of scale s as deltaY = -100 * ln(s)
    zoomWithWheel(".o-grid", -100 * Math.log(1.05));
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1.05);
    zoomWithWheel(".o-grid", -100 * Math.log(1 / 1.05));
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1);
  });

  test("zooms on a macOS trackpad pinch, sent with the ctrl key and not the cmd key", async () => {
    const mockUserAgent = jest.spyOn(navigator, "userAgent", "get");
    mockUserAgent.mockImplementation(() => "Mac");
    ({ env } = await mountSpreadsheet());
    zoomWithWheel(".o-grid", "in", undefined, { ctrlKey: true });
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1.1);
    zoomWithWheel(".o-grid", "in", undefined, { metaKey: true });
    expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1.21);
    mockUserAgent.mockRestore();
  });
});
