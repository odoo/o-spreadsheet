import { PluginInstance } from "@odoo/owl";
import { Align, ClipboardMIMEType, TransportService } from "../../src";
import { CellComposerPlugin } from "../../src/components/composer/composer/cell_composer_owl_plugin";
import { ComposerFocusPlugin } from "../../src/components/composer/composer_focus_owl_plugin";
import { resetTimeoutDuration } from "../../src/components/helpers/touch_handlers_hook";
import { getDataFilterIcon } from "../../src/components/icons/icons";
import { PaintFormatPlugin } from "../../src/components/paint_format_button/paint_format_plugin";
import { CellPopoverPlugin } from "../../src/components/popover/cell_popover_owl_plugin";
import { SidePanelPlugin } from "../../src/components/side_panel/side_panel/side_panel_plugin";
import {
  DEFAULT_BORDER_DESC,
  DEFAULT_CELL_HEIGHT,
  DEFAULT_CELL_WIDTH,
  FILTERS_COLOR,
  GRID_ICON_EDGE_LENGTH,
  GRID_ICON_MARGIN,
  HEADER_HEIGHT,
  HEADER_WIDTH,
  MESSAGE_VERSION,
  MIN_CELL_TEXT_MARGIN,
  SCROLLBAR_WIDTH,
} from "../../src/constants";
import { functionRegistry } from "../../src/functions/function_registry";
import { toCartesian } from "../../src/helpers/coordinates";
import { buildSheetLink } from "../../src/helpers/misc";
import { handleCopyPasteResult } from "../../src/helpers/ui/paste_interactive";
import { toZone, zoneToXc } from "../../src/helpers/zones";
import { createEmptyWorkbookData } from "../../src/migrations/data";
import { Model } from "../../src/model";
import { ClientFocusPlugin } from "../../src/owl_plugins/client_focus_plugin";
import { ClipboardPlugin } from "../../src/owl_plugins/clipboard_owl_plugin";
import { HighlightPlugin } from "../../src/owl_plugins/highlight_plugin";
import { ImageProviderPlugin } from "../../src/owl_plugins/image_provider_owl_plugin";
import { NavigatorClipboardPlugin } from "../../src/owl_plugins/navigator_clipboard_plugin";
import { NotificationPlugin } from "../../src/owl_plugins/notification_owl_plugin";
import { RendererPlugin } from "../../src/owl_plugins/renderer_plugin";
import {
  ViewportsPlugin,
  ViewportsPluginInstance,
} from "../../src/owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../src/owl_plugins/zoom_plugin";
import { OwlPluginGetter, SpreadsheetActionEnv } from "../../src/types/spreadsheet_env";
import { xmlEscape } from "../../src/xlsx/helpers/xml_helpers";
import { MockFileStore } from "../__mocks__/mock_file_store";
import { mockJsDomForImageProvider } from "../__mocks__/mock_image_provider";
import { MockTransportService } from "../__mocks__/transport_service";
import { registerCleanup } from "../setup/jest.setup";
import { MockClipboardData, getClipboardEvent } from "../test_helpers/clipboard";
import {
  addEqualCf,
  addIconCF,
  copy,
  createChart,
  createImage,
  createSheet,
  createTableWithFilter,
  cut,
  foldHeaderGroup,
  freezeColumns,
  freezeRows,
  groupHeaders,
  hideColumns,
  hideRows,
  merge,
  selectCell,
  selectColumn,
  selectFigure,
  selectHeader,
  selectRow,
  setBorders,
  setCellContent,
  setCellFormat,
  setFormatting,
  setFormulaVisibility,
  setSelection,
  setViewportOffset,
  setZoom,
  undo,
  updateFilter,
  updateTableConfig,
} from "../test_helpers/commands_helpers";
import {
  clickCell,
  clickGridIcon,
  doubleClick,
  edgeScrollDelay,
  focusAndKeyDown,
  getElComputedStyle,
  getGridIconEventPosition,
  gridMouseEvent,
  hoverCell,
  hoverGridIcon,
  keyDown,
  rightClickCell,
  scrollGrid,
  simulateClick,
  triggerMouseEvent,
  triggerPointerEvent,
  triggerTouchEvent,
  triggerWheelEvent,
} from "../test_helpers/dom_helper";
import {
  getBorder,
  getCell,
  getCellContent,
  getCellIcons,
  getCellRawContent,
  getCellStyle,
  getCellText,
  getClipboardVisibleZones,
  getEvaluatedCell,
  getSelectionAnchorCellXc,
  getStyle,
} from "../test_helpers/getters_helpers";
import {
  addToRegistry,
  flattenHighlightRange,
  mockChart,
  mountSpreadsheet,
  nextTick,
  spyModelDispatch,
  target,
  typeInComposerGrid,
  useJestFakeTimers,
} from "../test_helpers/helpers";
import { extendMockGetBoundingClientRect } from "../test_helpers/mock_helpers";

function getVerticalScroll(): number {
  const scrollbar = fixture.querySelector(".o-scrollbar.vertical") as HTMLElement;
  return scrollbar.scrollTop;
}

function getHorizontalScroll(): number {
  const scrollbar = fixture.querySelector(".o-scrollbar.horizontal") as HTMLElement;
  return scrollbar.scrollLeft;
}

let fixture: HTMLElement;
let model: Model;
let env: SpreadsheetActionEnv;
let getPlugin: OwlPluginGetter;
let composerPlugin: PluginInstance<typeof CellComposerPlugin>;
let composerFocusPlugin: PluginInstance<typeof ComposerFocusPlugin>;
let viewPlugin: ViewportsPluginInstance;

useJestFakeTimers();
mockChart();

describe("Grid component", () => {
  beforeEach(async () => {
    ({ model, fixture, env, viewPlugin, getPlugin } = await mountSpreadsheet());

    composerPlugin = getPlugin(CellComposerPlugin);
    composerFocusPlugin = getPlugin(ComposerFocusPlugin);
  });

  test("simple rendering snapshot", async () => {
    expect(fixture.querySelector(".o-grid")).toMatchSnapshot();
  });

  test("the canvas background is not affected by the dark mode filter", async () => {
    const background = fixture.querySelector(".os-canvas-background")!;
    expect(background).not.toBeNull();
    expect(background.closest(".os-theme-dependant")).toBeNull();
    const canvas = background.querySelector("canvas")!;
    expect(canvas.classList).toContain("os-theme-dependant");
    expect(canvas.classList).toContain("pe-none");
  });

  test("can render a sheet with a merge", async () => {
    const sheet1 = model.getters.getSheetIds()[0];
    merge(model, "B2:B3", sheet1);
    expect(fixture.querySelector(".o-grid-overlay")).not.toBeNull();
  });

  test("scrollbars thickness should be set", async () => {
    expect(getElComputedStyle(".o-scrollbar.horizontal", "height")).toBe(`${SCROLLBAR_WIDTH}px`);
    expect(getElComputedStyle(".o-scrollbar.vertical", "width")).toBe(`${SCROLLBAR_WIDTH}px`);
  });

  test("can click on a cell to select it", async () => {
    setCellContent(model, "B2", "b2");
    setCellContent(model, "B3", "b3");
    await clickCell(env, "C8");
    expect(getSelectionAnchorCellXc(model)).toBe("C8");
  });

  test("can click on a partially vertically scrolled cell to select it", async () => {
    setViewportOffset(env, 0, DEFAULT_CELL_HEIGHT / 2);
    await nextTick();
    expect(
      env
        .getPlugin(ViewportsPlugin)
        .viewports()
        .getVisibleRect(model.getters.getActiveSheetId(), toZone("A1"))
    ).toMatchObject({
      x: HEADER_WIDTH,
      y: HEADER_HEIGHT,
      width: DEFAULT_CELL_WIDTH,
      height: DEFAULT_CELL_HEIGHT / 2,
    });
    triggerMouseEvent(
      ".o-grid-overlay",
      "pointerdown",
      DEFAULT_CELL_WIDTH / 2,
      DEFAULT_CELL_HEIGHT * 0.75 // after row 1
    );
    await nextTick();
    expect(getSelectionAnchorCellXc(model)).toBe("A2");
    triggerMouseEvent(
      ".o-grid-overlay",
      "pointerdown",
      DEFAULT_CELL_WIDTH / 2,
      DEFAULT_CELL_HEIGHT * 0.25 // in row 1
    );
    await nextTick();
    expect(getSelectionAnchorCellXc(model)).toBe("A1");
    expect(
      env
        .getPlugin(ViewportsPlugin)
        .viewports()
        .getVisibleRect(model.getters.getActiveSheetId(), toZone("A1"))
    ).toMatchObject({
      x: HEADER_WIDTH,
      y: HEADER_HEIGHT,
      width: DEFAULT_CELL_WIDTH,
      height: DEFAULT_CELL_HEIGHT,
    });
  });

  test("can click on a partially horizontally scrolled cell to select it", async () => {
    setViewportOffset(env, DEFAULT_CELL_WIDTH / 2, 0);
    await nextTick();
    expect(
      env
        .getPlugin(ViewportsPlugin)
        .viewports()
        .getVisibleRect(model.getters.getActiveSheetId(), toZone("A1"))
    ).toMatchObject({
      x: HEADER_WIDTH,
      y: HEADER_HEIGHT,
      width: DEFAULT_CELL_WIDTH / 2,
      height: DEFAULT_CELL_HEIGHT,
    });
    triggerMouseEvent(
      ".o-grid-overlay",
      "pointerdown",
      DEFAULT_CELL_WIDTH * 0.75, // after col A
      DEFAULT_CELL_HEIGHT / 2
    );
    await nextTick();
    expect(getSelectionAnchorCellXc(model)).toBe("B1");
    triggerMouseEvent(
      ".o-grid-overlay",
      "pointerdown",
      DEFAULT_CELL_WIDTH * 0.25, // in col A
      DEFAULT_CELL_HEIGHT / 2
    );
    await nextTick();
    expect(getSelectionAnchorCellXc(model)).toBe("A1");
    expect(
      env
        .getPlugin(ViewportsPlugin)
        .viewports()
        .getVisibleRect(model.getters.getActiveSheetId(), toZone("A1"))
    ).toMatchObject({
      x: HEADER_WIDTH,
      y: HEADER_HEIGHT,
      width: DEFAULT_CELL_WIDTH,
      height: DEFAULT_CELL_HEIGHT,
    });
  });

  test("can click on resizer, then move selection with keyboard", async () => {
    setCellContent(model, "B2", "b2");
    setCellContent(model, "B3", "b3");
    triggerMouseEvent(".o-overlay", "click", 300, 20);
    await keyDown({ key: "ArrowDown" });
    expect(getSelectionAnchorCellXc(model)).toBe("A2");
  });

  test("can shift-click on a cell to update selection", async () => {
    setCellContent(model, "B2", "b2");
    setCellContent(model, "B3", "b3");
    await clickCell(env, "C8", { shiftKey: true });
    expect(model.getters.getSelectedZones()[0]).toEqual({
      top: 0,
      left: 0,
      bottom: 7,
      right: 2,
    });
  });

  test("Can open the Conditional Format side panel", async () => {
    getPlugin(SidePanelPlugin).open("ConditionalFormatting");
    await nextTick();
    expect(document.querySelectorAll(".o-sidePanel").length).toBe(1);
  });

  test("Can touch the grid to move it", async () => {
    const grid = fixture.querySelector(".o-grid-overlay")!;
    expect(getHorizontalScroll()).toBe(0);
    expect(getVerticalScroll()).toBe(0);
    triggerTouchEvent(grid, "touchstart", { clientX: 150, clientY: 150, identifier: 1 });
    triggerTouchEvent(grid, "touchmove", { clientX: 100, clientY: 120, identifier: 2 });
    jest.advanceTimersByTime(10);
    await nextTick();
    expect(getHorizontalScroll()).toBe(50);
    expect(getVerticalScroll()).toBe(30);
    triggerTouchEvent(grid, "touchmove", { clientX: 80, clientY: 100, identifier: 2 });
    await nextTick();
    expect(getHorizontalScroll()).toBe(70);
    expect(getVerticalScroll()).toBe(50);
  });

  test("Event is stopped if not at the top when scrolling upwards", async () => {
    const grid = fixture.querySelector(".o-grid-overlay")!;
    expect(getHorizontalScroll()).toBe(0);
    expect(getVerticalScroll()).toBe(0);

    const mockCallback = jest.fn(() => {});
    fixture.addEventListener("touchmove", mockCallback);

    triggerTouchEvent(grid, "touchstart", { clientX: 0, clientY: 150, identifier: 1 });
    // move down; we are at the top: ev is prevented
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 120, identifier: 2 });
    expect(mockCallback).toHaveBeenCalledTimes(0);
    jest.advanceTimersByTime(10);
    // move up:; we are not at the top: ev prevented
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 150, identifier: 3 });
    expect(mockCallback).toHaveBeenCalledTimes(0);
    // move up again but we are at the stop: ev not prevented
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 150, identifier: 4 });
    expect(mockCallback).toHaveBeenCalledTimes(1);
  });

  test("Event is stopped if not at the top when scrolling downwards", async () => {
    const grid = fixture.querySelector(".o-grid-overlay")!;
    const { maxOffsetY } = viewPlugin.maximumSheetOffset;
    expect(getHorizontalScroll()).toBe(0);
    expect(getVerticalScroll()).toBe(0);

    const mockCallback = jest.fn(() => {});
    fixture.addEventListener("touchmove", mockCallback);

    triggerTouchEvent(grid, "touchstart", { clientX: 0, clientY: maxOffsetY + 10, identifier: 1 });
    // move down, to scroll all the way down; ev is prevented
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 10, identifier: 2 });
    expect(mockCallback).toHaveBeenCalledTimes(0);
    jest.advanceTimersByTime(10);
    // move down again, we are at the bottom: ev prevented
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 0, identifier: 3 });
    expect(mockCallback).toHaveBeenCalledTimes(1);
  });

  test("Double clicking only opens composer when actually targetting grid overlay", async () => {
    // creating a child  node
    mockChart();
    createChart(model, { type: "bar" }, "chartId");
    await nextTick();
    await simulateClick(".o-figure", 0, 0);
    await nextTick();
    expect(document.activeElement).toBe(fixture.querySelector(".o-figure"));
    // double click on child
    await doubleClick(fixture, ".o-figure");
    expect(composerPlugin.editionMode()).toBe("inactive");
    expect(document.activeElement).toBe(fixture.querySelector(".o-figure"));

    // double click on grid overlay
    await doubleClick(fixture, ".o-grid-overlay");
    expect(composerPlugin.editionMode()).toBe("editing");
    expect(document.activeElement).toBe(fixture.querySelector(".o-grid div.o-composer"));
  });

  test("Double clicking on gridOverlay opens composer in different edition modes", async () => {
    setCellContent(model, "A1", "things");
    merge(model, "A1:A2", model.getters.getActiveSheetId(), true);
    await nextTick();
    // double click A1
    triggerMouseEvent(
      ".o-grid-overlay",
      "dblclick",
      0.5 * DEFAULT_CELL_WIDTH,
      0.5 * DEFAULT_CELL_HEIGHT
    );
    await nextTick();
    expect(composerFocusPlugin.focusMode()).toBe("contentFocus");

    composerPlugin.stopEdition();
    await nextTick();
    expect(composerFocusPlugin.focusMode()).toBe("inactive");

    // double click A2 - still in a non empty cell (in merge)
    triggerMouseEvent(
      ".o-grid-overlay",
      "dblclick",
      0.5 * DEFAULT_CELL_WIDTH,
      1.5 * DEFAULT_CELL_HEIGHT
    );
    await nextTick();
    expect(composerFocusPlugin.focusMode()).toBe("contentFocus");

    composerPlugin.stopEdition();
    await nextTick();
    expect(composerFocusPlugin.focusMode()).toBe("inactive");

    // double click B2
    triggerMouseEvent(
      ".o-grid-overlay",
      "dblclick",
      1.5 * DEFAULT_CELL_WIDTH,
      1.5 * DEFAULT_CELL_HEIGHT
    );
    await nextTick();
    expect(composerFocusPlugin.focusMode()).toBe("cellFocus");
  });

  test("Touch has an inertial scroll", async () => {
    const timeDelta = 100;
    const grid = fixture.querySelector(".o-grid-overlay")!;
    triggerTouchEvent(grid, "touchstart", { clientX: 0, clientY: 150 });
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 150 });
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(0);
    jest.advanceTimersByTime(timeDelta);
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 120 });
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(30);
    triggerTouchEvent(grid, "touchend", { clientX: 0, clientY: 120 });
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(30);
    jest.advanceTimersByTime(timeDelta);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBeGreaterThan(30);
    let previousScrollY = viewPlugin.activeSheetScrollInfo.scrollY;
    jest.advanceTimersByTime(timeDelta);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBeGreaterThan(previousScrollY);
    previousScrollY = viewPlugin.activeSheetScrollInfo.scrollY;
    jest.advanceTimersByTime(timeDelta);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBeGreaterThan(previousScrollY);
    previousScrollY = viewPlugin.activeSheetScrollInfo.scrollY;
    jest.advanceTimersByTime(timeDelta);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBeGreaterThan(previousScrollY);
  });

  test("scroll inertia is reset after some time", async () => {
    const timeDelta = 100;
    const grid = fixture.querySelector(".o-grid-overlay")!;
    triggerTouchEvent(grid, "touchstart", { clientX: 0, clientY: 150 });
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 150 });
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(0);
    jest.advanceTimersByTime(timeDelta);
    triggerTouchEvent(grid, "touchmove", { clientX: 0, clientY: 120 });
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(30);
    jest.advanceTimersByTime(resetTimeoutDuration + 1);
    triggerTouchEvent(grid, "touchend", { clientX: 0, clientY: 120 });
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(30);
    jest.runOnlyPendingTimers();
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(30);
  });

  test("Double clicking on an icon does not open the composer", async () => {
    createTableWithFilter(model, "A1:A2");
    await nextTick();

    const { x, y } = getGridIconEventPosition(env, "A1");
    triggerMouseEvent(".o-grid-overlay", "dblclick", x, y);
    await nextTick();

    expect(composerFocusPlugin.focusMode()).toBe("inactive");
  });

  describe("keybindings", () => {
    test("pressing ENTER put current cell in edit mode", async () => {
      // note: this behaviour is not like excel. Maybe someone will want to
      // change this
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("A1");
      expect(composerPlugin.editionMode()).toBe("editing");
    });

    test("pressing ENTER in edit mode stop editing and move one cell down", async () => {
      await typeInComposerGrid("a");
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("A2");
      expect(composerPlugin.editionMode()).toBe("inactive");
      expect(getCellContent(model, "A1")).toBe("a");
    });

    test.each(["Backspace", "Delete"])("pressing %s remove the content of a cell", async (key) => {
      setCellContent(model, "A1", "test");
      const dispatch = spyModelDispatch(model);
      await keyDown({ key });
      expect(getSelectionAnchorCellXc(model)).toBe("A1");
      expect(composerPlugin.editionMode()).toBe("inactive");
      expect(getCellContent(model, "A1")).toBe("");
      expect(dispatch).toHaveBeenCalledWith("DELETE_UNFILTERED_CONTENT", {
        sheetId: model.getters.getActiveSheetId(),
        target: target("A1"),
      });
    });

    test.each(["Backspace", "Delete"])(
      "pressing %s does not remove the content of a cell in readonly mode",
      async (key) => {
        setCellContent(model, "A1", "test");
        model.updateMode("readonly");
        await keyDown({ key });
        expect(getSelectionAnchorCellXc(model)).toBe("A1");
        expect(composerPlugin.editionMode()).toBe("inactive");
        expect(getCellContent(model, "A1")).toBe("test");
      }
    );

    test("pressing shift+ENTER in edit mode stop editing and move one cell up", async () => {
      selectCell(model, "A2");
      expect(getSelectionAnchorCellXc(model)).toBe("A2");
      await typeInComposerGrid("a");
      await keyDown({ key: "Enter", shiftKey: true });
      expect(getSelectionAnchorCellXc(model)).toBe("A1");
      expect(composerPlugin.editionMode()).toBe("inactive");
      expect(getCellContent(model, "A2")).toBe("a");
    });

    test("pressing shift+ENTER in edit mode in top row stop editing and stay on same cell", async () => {
      await typeInComposerGrid("a");
      await keyDown({ key: "Enter", shiftKey: true });
      expect(getSelectionAnchorCellXc(model)).toBe("A1");
      expect(composerPlugin.editionMode()).toBe("inactive");
      expect(getCellContent(model, "A1")).toBe("a");
    });

    test("pressing TAB move to next cell", async () => {
      await keyDown({ key: "Tab" });
      expect(getSelectionAnchorCellXc(model)).toBe("B1");
    });

    test("Enter after Tab without editing goes below the cell where Tab started", async () => {
      selectCell(model, "B2");
      await keyDown({ key: "Tab" });
      await keyDown({ key: "Tab" });
      await typeInComposerGrid("a");
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("B3");
    });

    test("Shift+Enter after Tab without editing goes above the cell where Tab started", async () => {
      selectCell(model, "B2");
      await keyDown({ key: "Tab" });
      await keyDown({ key: "Tab" });
      await typeInComposerGrid("a");
      await keyDown({ key: "Enter", shiftKey: true });
      expect(getSelectionAnchorCellXc(model)).toBe("B1");
    });

    test("Tab with and without editing can be mixed before Enter", async () => {
      selectCell(model, "B2");
      await typeInComposerGrid("a");
      await keyDown({ key: "Tab" });
      await keyDown({ key: "Tab" });
      await typeInComposerGrid("b");
      await keyDown({ key: "Tab" });
      await keyDown({ key: "Tab" });
      await keyDown({ key: "Enter" }); // starts the edition
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("B3");
    });

    test("Tab sequence is reset when clicking another cell", async () => {
      selectCell(model, "B2");
      await keyDown({ key: "Tab" });
      await clickCell(env, "E5");
      await typeInComposerGrid("a");
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("E6");
    });

    test("pressing shift+TAB move to previous cell", async () => {
      selectCell(model, "B1");
      expect(getSelectionAnchorCellXc(model)).toBe("B1");
      await keyDown({ key: "Tab", shiftKey: true });
      expect(getSelectionAnchorCellXc(model)).toBe("A1");
    });

    test.each([
      { label: "Tab", key: "Tab", shiftKey: false, anchor: "B1", expected: "A2" },
      { label: "Shift+Tab", key: "Tab", shiftKey: true, anchor: "A1", expected: "B2" },
      { label: "Enter", key: "Enter", shiftKey: false, anchor: "A2", expected: "B1" },
      { label: "Shift+Enter", key: "Enter", shiftKey: true, anchor: "A1", expected: "B2" },
    ])(
      "pressing $label cycles within the selection",
      async ({ key, shiftKey, anchor, expected }) => {
        setSelection(model, ["A1:B2"], { anchor });
        await keyDown({ key, shiftKey });
        expect(getSelectionAnchorCellXc(model)).toBe(expected);
        expect(zoneToXc(model.getters.getSelectedZone())).toBe("A1:B2");
      }
    );

    test("pressing TAB skips hidden columns in the selection", async () => {
      setSelection(model, ["A1:C1"]);
      hideColumns(model, ["B"]);
      await keyDown({ key: "Tab" });
      expect(getSelectionAnchorCellXc(model)).toBe("C1");
      expect(zoneToXc(model.getters.getSelectedZone())).toBe("A1:C1");
    });

    test("pressing ENTER skips hidden rows in the selection", async () => {
      setSelection(model, ["A1:A3"]);
      hideRows(model, [1]);
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("A3");
      expect(zoneToXc(model.getters.getSelectedZone())).toBe("A1:A3");
    });

    test("pressing TAB skips merge interior cells in the selection", async () => {
      merge(model, "B1:B3");
      setSelection(model, ["A1:B3"], { anchor: "A1" });
      await keyDown({ key: "Tab" });
      expect(getSelectionAnchorCellXc(model)).toBe("B1");
      await keyDown({ key: "Tab" });
      expect(getSelectionAnchorCellXc(model)).toBe("A2");
      await keyDown({ key: "Tab" });
      expect(getSelectionAnchorCellXc(model)).toBe("A3");
    });

    test("pressing ENTER skips merge interior cells in the selection", async () => {
      merge(model, "A2:C2");
      setSelection(model, ["A1:C2"], { anchor: "A1" });
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("A2");
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("B1");
      await keyDown({ key: "Enter" });
      expect(getSelectionAnchorCellXc(model)).toBe("C1");
    });

    test.each([
      { key: "F4", ctrlKey: false },
      { key: "Y", ctrlKey: true },
    ])("can undo/redo with keyboard CTRL+Z/%s", async (redoKey) => {
      setFormatting(model, "A1", { fillColor: "red" });
      expect(getCell(model, "A1")!.style).toBeDefined();
      await keyDown({ key: "z", ctrlKey: true });
      expect(getCell(model, "A1")).toBeUndefined();
      await nextTick();
      await keyDown({ ...redoKey, bubbles: true });
      expect(getCell(model, "A1")!.style).toBeDefined();
    });

    test("can undo/redo with keyboard (uppercase version)", async () => {
      setFormatting(model, "A1", { fillColor: "red" });
      expect(getCell(model, "A1")!.style).toBeDefined();
      await keyDown({ key: "Z", ctrlKey: true });
      expect(getCell(model, "A1")).toBeUndefined();
      await nextTick();
      await keyDown({ key: "Y", ctrlKey: true });
      expect(getCell(model, "A1")!.style).toBeDefined();
    });

    test("can loop through the selection with CTRL+A", async () => {
      async function pressCtrlA() {
        await keyDown({ key: "A", ctrlKey: true });
      }

      setCellContent(model, "A1", "3");
      setCellContent(model, "A2", "3");

      await pressCtrlA();
      expect(getSelectionAnchorCellXc(model)).toBe("A1");
      expect(zoneToXc(model.getters.getSelectedZone())).toEqual("A1:A2");

      await pressCtrlA();
      expect(getSelectionAnchorCellXc(model)).toBe("A1");
      const sheetId = model.getters.getActiveSheetId();
      expect(model.getters.getSelectedZone()).toEqual(model.getters.getSheetZone(sheetId));

      await pressCtrlA();
      expect(getSelectionAnchorCellXc(model)).toBe("A1");
      expect(zoneToXc(model.getters.getSelectedZone())).toEqual("A1");
    });

    test("toggle bold with Ctrl+B", async () => {
      setCellContent(model, "A1", "hello");
      expect(getCell(model, "A1")!.style).not.toBeDefined();
      await keyDown({ key: "B", ctrlKey: true });
      expect(getCell(model, "A1")!.style).toEqual({ bold: true });
      expect(getStyle(model, "A1")).toEqual({ bold: true });
      await keyDown({ key: "B", ctrlKey: true });
      expect(getCell(model, "A1")!.style).toBeUndefined();
      expect(getStyle(model, "A1")).toEqual({});
    });

    test("toggle Italic with Ctrl+I", async () => {
      setCellContent(model, "A1", "hello");
      expect(getCell(model, "A1")!.style).toBeUndefined();
      await keyDown({ key: "I", ctrlKey: true });
      expect(getCell(model, "A1")!.style).toEqual({ italic: true });
      expect(getStyle(model, "A1")).toEqual({ italic: true });
      await keyDown({ key: "I", ctrlKey: true });
      expect(getCell(model, "A1")!.style).toBeUndefined();
      expect(getStyle(model, "A1")).toEqual({});
    });

    test.each(["B", "I", "U"])("Ctrl+%s is not allowed in readonly mode", async (key) => {
      setCellContent(model, "A1", "hello");
      expect(getCell(model, "A1")!.style).toBeUndefined();
      model.updateMode("readonly");
      await keyDown({ key, ctrlKey: true });
      expect(getCell(model, "A1")!.style).toBeUndefined();
    });

    test("open inserting image window with CTRL+O", async () => {
      const fileStore = new MockFileStore();
      const data = createEmptyWorkbookData();
      const { env } = await mountSpreadsheet({
        model: new Model(data, {
          external: { fileStore },
        }),
      });

      const imageProvider = env.getPlugin(ImageProviderPlugin);
      const requestImage = jest.spyOn(imageProvider, "requestImage");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "O", ctrlKey: true, bubbles: true })
      );
      await nextTick();
      expect(requestImage).toHaveBeenCalled();
    });

    test("set left align with Ctrl+SHIFT+L", async () => {
      setCellContent(model, "A1", "hello");
      expect(getCell(model, "A1")!.style).toBeUndefined();
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "L", ctrlKey: true, shiftKey: true, bubbles: true })
      );
      await nextTick();
      expect(getCell(model, "A1")!.style).toEqual({ align: "left" });
    });

    test("set center align with Ctrl+SHIFT+E", async () => {
      setCellContent(model, "A1", "hello");
      expect(getCell(model, "A1")!.style).toBeUndefined();
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "E", ctrlKey: true, shiftKey: true, bubbles: true })
      );
      await nextTick();
      expect(getCell(model, "A1")!.style).toEqual({ align: "center" });
    });

    test("set right align with Ctrl+SHIFT+R", async () => {
      setCellContent(model, "A1", "hello");
      expect(getCell(model, "A1")!.style).toBeUndefined();
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "R", ctrlKey: true, shiftKey: true, bubbles: true })
      );
      await nextTick();
      expect(getCell(model, "A1")!.style).toEqual({ align: "right" });
    });

    test("clean formatting with CTRL+SHIFT+<", async () => {
      const style = { fillColor: "red", align: "right" as Align, bold: true };
      setCellContent(model, "A1", "hello");
      setFormatting(model, "A1", style);
      expect(getCell(model, "A1")!.style).toEqual(style);
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "<", ctrlKey: true, shiftKey: true, bubbles: true })
      );
      await nextTick();
      expect(getCell(model, "A1")!.style).toBeUndefined();
    });

    test("clean formatting with CTRL+<", async () => {
      const style = { fillColor: "red", align: "right" as Align, bold: true };
      setCellContent(model, "A1", "hello");
      setFormatting(model, "A1", style);
      expect(getCell(model, "A1")!.style).toEqual(style);
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "<", ctrlKey: true, bubbles: true })
      );
      await nextTick();
      expect(getCell(model, "A1")!.style).toBeUndefined();
    });

    test("open a web link with ALT+ENTER", async () => {
      const windowOpen = jest.spyOn(window, "open").mockImplementation();
      setCellContent(model, "A1", "[label](url.com)");
      selectCell(model, "A1");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true })
      );
      expect(windowOpen).toHaveBeenCalledWith("https://url.com", "_blank");
    });

    test("open a sheet link with ALT+ENTER", async () => {
      const sheetId = "42";
      createSheet(model, { sheetId });
      setCellContent(model, "A1", `[label](${buildSheetLink(sheetId)})`);
      expect(model.getters.getActiveSheetId()).not.toBe(sheetId);

      selectCell(model, "A1");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true })
      );
      expect(model.getters.getActiveSheetId()).toBe(sheetId);
    });

    test("can automatically sum with ALT+=", async () => {
      setCellContent(model, "B2", "2");
      selectCell(model, "B5");
      await keyDown({ key: "=", altKey: true });
      expect(document.activeElement).toBe(document.querySelector(".o-grid-composer .o-composer"));
      expect(composerPlugin.editionMode()).toBe("editing");
      expect(composerPlugin.composerSelection).toEqual({ start: 5, end: 10 });
      expect(composerPlugin.currentContent).toBe("=SUM(B2:B4)");
      expect(composerPlugin.highlights[0]?.range.zone).toEqual(toZone("B2:B4"));
    });

    test("ALT+= is disabled in readonly mode", async () => {
      setCellContent(model, "B2", "2");
      selectCell(model, "B5");
      model.updateMode("readonly");
      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.editionMode()).toBe("inactive");
      expect(getCellText(model, "B5")).toBe("");
    });

    test("can automatically sum in an empty sheet with ALT+=", async () => {
      selectCell(model, "B5");
      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.editionMode()).toBe("selecting");
      expect(composerPlugin.composerSelection).toEqual({ start: 5, end: 5 });
      expect(composerPlugin.currentContent).toBe("=SUM()");
    });

    test("can automatically sum multiple zones in an empty sheet with ALT+=", async () => {
      setSelection(model, ["A1:B2", "C4:C6"]);
      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.editionMode()).toBe("selecting");
      expect(composerPlugin.composerSelection).toEqual({ start: 5, end: 5 });
      expect(composerPlugin.currentContent).toBe("=SUM()");
    });

    test("automatically sum zoned xc is merged", async () => {
      setCellContent(model, "B2", "2");
      merge(model, "B2:B4");
      selectCell(model, "B5");
      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.currentContent).toBe("=SUM(B2)");
    });

    test("automatically sum from merged cell", async () => {
      setCellContent(model, "A1", "2");
      merge(model, "B1:B2");
      selectCell(model, "B2");
      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.currentContent).toBe("=SUM(A1)");
      composerPlugin.cancelEdition();
      selectCell(model, "B1");
      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.currentContent).toBe("=SUM(A1)");
    });

    test("automatic sum does not open composer when multiple zones are summed", async () => {
      setCellContent(model, "A1", "2");
      setCellContent(model, "B1", "2");
      setSelection(model, ["A2:B2"]);

      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.editionMode()).toBe("inactive");
      expect(getCellText(model, "A2")).toBe("=SUM(A1)");
      expect(getCellText(model, "B2")).toBe("=SUM(B1)");
    });

    test("automatic sum does not open composer with column full of data", async () => {
      setCellContent(model, "A1", "2");
      setCellContent(model, "A2", "2");
      setSelection(model, ["A1:A2"]);

      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.editionMode()).toBe("inactive");
      expect(getCellText(model, "A3")).toBe("=SUM(A1:A2)");
    });

    test("automatic sum opens composer if selection is one cell even if it's not empty", async () => {
      setCellContent(model, "A2", "2");
      selectCell(model, "A2");
      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.editionMode()).toBe("selecting");
      expect(composerPlugin.currentContent).toBe("=SUM()");
    });

    test("automatic sum opens composer if selection is one merge even if it's not empty", async () => {
      setCellContent(model, "A2", "2");
      merge(model, "A2:A3");
      selectCell(model, "A2");
      await keyDown({ key: "=", altKey: true });
      expect(composerPlugin.editionMode()).toBe("selecting");
      expect(composerPlugin.currentContent).toBe("=SUM()");
    });

    test("Pressing CTRL+HOME moves you to first visible top-left cell", async () => {
      await keyDown({ key: "Home", ctrlKey: true });
      expect(model.getters.getSelectedZone()).toEqual(toZone("A1"));
      hideRows(model, [0]);
      await keyDown({ key: "Home", ctrlKey: true });
      expect(model.getters.getSelectedZone()).toEqual(toZone("A2"));
    });
    test("Pressing CTRL+END moves you to last visible top-left cell", async () => {
      await keyDown({ key: "End", ctrlKey: true });
      expect(model.getters.getSelectedZone()).toEqual(toZone("Z100"));
      hideColumns(model, ["Z", "Y"]);
      await keyDown({ key: "End", ctrlKey: true });
      expect(model.getters.getSelectedZone()).toEqual(toZone("X100"));
    });

    test("Pressing Ctrl+Space selects the columns of the selection", async () => {
      setSelection(model, ["A1:C2"]);
      await keyDown({ key: " ", ctrlKey: true });
      expect(model.getters.getSelectedZone()).toEqual(toZone("A1:C100"));
    });

    test("Pressing Shift+Space selects the rows of the selection", async () => {
      setSelection(model, ["A1:C2"]);
      await keyDown({ key: " ", shiftKey: true });
      expect(model.getters.getSelectedZone()).toEqual(toZone("A1:Z2"));
    });

    test("Pressing Ctrl+Shift+Space selects the whole sheet", async () => {
      await keyDown({
        key: " ",
        ctrlKey: true,
        shiftKey: true,
      });
      expect(model.getters.getSelectedZone()).toEqual(toZone("A1:Z100"));
    });

    test("Pressing CTRL+ALT+= when a column is selected inserts a column left", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfCols = model.getters.getNumberCols(activeSheetId);
      setCellContent(model, "A1", "hello");
      selectColumn(model, 0, "overrideSelection");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "=", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberCols(activeSheetId)).toEqual(numOfCols + 1);
      expect(getSelectionAnchorCellXc(model)).toBe("B1");
      expect(getCellContent(model, "A1")).toBe("");
      expect(getCellContent(model, "B1")).toBe("hello");
    });

    test("Pressing CTRL+ALT+= when multiple columns are selected as one group inserts the same number of columns left", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfCols = model.getters.getNumberCols(activeSheetId);
      setCellContent(model, "A1", "hello");
      selectColumn(model, 0, "overrideSelection");
      selectColumn(model, 1, "updateAnchor");
      selectColumn(model, 2, "updateAnchor");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "=", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberCols(activeSheetId)).toEqual(numOfCols + 3);
      expect(getSelectionAnchorCellXc(model)).toBe("D1");
      expect(getCellContent(model, "A1")).toBe("");
      expect(getCellContent(model, "D1")).toBe("hello");
    });

    test("Pressing CTRL+ALT+= when multiple columns are selected as multiple groups won't insert columns left", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfCols = model.getters.getNumberCols(activeSheetId);
      setCellContent(model, "A1", "hello");
      selectColumn(model, 0, "overrideSelection");
      selectColumn(model, 1, "newAnchor");
      selectColumn(model, 2, "newAnchor");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "=", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberCols(activeSheetId)).toEqual(numOfCols);
    });

    test("Pressing CTRL+ALT+= when a row is selected inserts a row above", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfRows = model.getters.getNumberRows(activeSheetId);
      setCellContent(model, "A1", "hello");
      selectRow(model, 0, "overrideSelection");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "=", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberRows(activeSheetId)).toEqual(numOfRows + 1);
      expect(getSelectionAnchorCellXc(model)).toBe("A2");
      expect(getCellContent(model, "A1")).toBe("");
      expect(getCellContent(model, "A2")).toBe("hello");
    });

    test("Pressing CTRL+ALT+= when multiple rows are selected as one group inserts the same number of rows above", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfRows = model.getters.getNumberRows(activeSheetId);
      setCellContent(model, "A1", "hello");
      selectRow(model, 0, "overrideSelection");
      selectRow(model, 1, "updateAnchor");
      selectRow(model, 2, "updateAnchor");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "=", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberRows(activeSheetId)).toEqual(numOfRows + 3);
      expect(getSelectionAnchorCellXc(model)).toBe("A4");
      expect(getCellContent(model, "A1")).toBe("");
      expect(getCellContent(model, "A4")).toBe("hello");
    });

    test("Pressing CTRL+ALT+= when multiple rows are selected as multiple groups won't insert rows above", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfRows = model.getters.getNumberRows(activeSheetId);
      setCellContent(model, "A1", "hello");
      selectRow(model, 0, "overrideSelection");
      selectRow(model, 1, "newAnchor");
      selectRow(model, 2, "newAnchor");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "=", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberRows(activeSheetId)).toEqual(numOfRows);
    });

    test("Pressing CTRL+ALT+= when both row(s) and column(s) are selected will not work", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfRows = model.getters.getNumberRows(activeSheetId);
      const numOfCols = model.getters.getNumberCols(activeSheetId);
      setCellContent(model, "A1", "hello");
      selectRow(model, 0, "overrideSelection");
      selectColumn(model, 2, "newAnchor");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "=", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberRows(activeSheetId)).toEqual(numOfRows);
      expect(model.getters.getNumberCols(activeSheetId)).toEqual(numOfCols);
      expect(getSelectionAnchorCellXc(model)).toBe("C1");
      expect(getCellContent(model, "A1")).toBe("hello");
    });

    test("Pressing CTRL+ALT+- when a column is selected deletes this column", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfCols = model.getters.getNumberCols(activeSheetId);
      setCellContent(model, "A1", "hello1");
      setCellContent(model, "B1", "hello2");
      setCellContent(model, "C1", "hello3");
      selectColumn(model, 1, "overrideSelection");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "-", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberCols(activeSheetId)).toEqual(numOfCols - 1);
      expect(getCellContent(model, "A1")).toBe("hello1");
      expect(getCellContent(model, "B1")).toBe("hello3");
    });

    test("Pressing CTRL+ALT+- when multiple columns are selected deletes these column", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfCols = model.getters.getNumberCols(activeSheetId);
      setCellContent(model, "A1", "hello1");
      setCellContent(model, "B1", "hello2");
      setCellContent(model, "C1", "hello3");
      selectColumn(model, 0, "overrideSelection");
      selectColumn(model, 2, "newAnchor");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "-", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberCols(activeSheetId)).toEqual(numOfCols - 2);
      expect(getCellContent(model, "A1")).toBe("hello2");
    });

    test("Pressing CTRL+ALT+- when a row is selected deletes this row", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfRows = model.getters.getNumberRows(activeSheetId);
      setCellContent(model, "A1", "hello1");
      setCellContent(model, "A2", "hello2");
      setCellContent(model, "A3", "hello3");
      selectRow(model, 1, "overrideSelection");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "-", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberRows(activeSheetId)).toEqual(numOfRows - 1);
      expect(getCellContent(model, "A1")).toBe("hello1");
      expect(getCellContent(model, "A2")).toBe("hello3");
    });

    test("Pressing CTRL+ALT+- when multiple rows are selected deletes these rows", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfRows = model.getters.getNumberRows(activeSheetId);
      setCellContent(model, "A1", "hello1");
      setCellContent(model, "A2", "hello2");
      setCellContent(model, "A3", "hello3");
      selectRow(model, 0, "overrideSelection");
      selectRow(model, 2, "newAnchor");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "-", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberRows(activeSheetId)).toEqual(numOfRows - 2);
      expect(getCellContent(model, "A1")).toBe("hello2");
    });

    test("Pressing CTRL+ALT+- when both row(s) and column(s) are selected will not work", () => {
      const activeSheetId = model.getters.getActiveSheetId();
      const numOfRows = model.getters.getNumberRows(activeSheetId);
      const numOfCols = model.getters.getNumberCols(activeSheetId);
      setCellContent(model, "A1", "hello");
      selectRow(model, 0, "overrideSelection");
      selectColumn(model, 2, "newAnchor");
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "-", ctrlKey: true, altKey: true, bubbles: true })
      );
      expect(model.getters.getNumberRows(activeSheetId)).toEqual(numOfRows);
      expect(model.getters.getNumberCols(activeSheetId)).toEqual(numOfCols);
      expect(getSelectionAnchorCellXc(model)).toBe("C1");
      expect(getCellContent(model, "A1")).toBe("hello");
    });

    test("Pressing Shift+PageDown activates the next sheet", async () => {
      const sheetId = model.getters.getActiveSheetId();
      createSheet(model, { sheetId: "second", activate: true });
      createSheet(model, { sheetId: "third", position: 2 });

      expect(model.getters.getActiveSheetId()).toBe("second");
      await keyDown({ key: "PageDown", shiftKey: true });
      expect(model.getters.getActiveSheetId()).toBe("third");
      await keyDown({ key: "PageDown", shiftKey: true });
      expect(model.getters.getActiveSheetId()).toBe(sheetId);
    });
    test("Pressing Shift+PageUp activates the previous sheet", async () => {
      const sheetId = model.getters.getActiveSheetId();
      createSheet(model, { sheetId: "second", activate: true });
      createSheet(model, { sheetId: "third", position: 2 });

      expect(model.getters.getActiveSheetId()).toBe("second");
      await keyDown({ key: "PageUp", shiftKey: true });
      expect(model.getters.getActiveSheetId()).toBe(sheetId);
      await keyDown({ key: "PageUp", shiftKey: true });
      expect(model.getters.getActiveSheetId()).toBe("third");
    });

    test("Pressing Shift+F11 insert a new sheet", async () => {
      expect(model.getters.getSheetIds()).toHaveLength(1);
      await keyDown({ key: "F11", shiftKey: true });
      const sheetIds = model.getters.getSheetIds();
      expect(sheetIds).toHaveLength(2);
      expect(model.getters.getActiveSheetId()).toBe(sheetIds[1]);
    });

    test("pressing Ctrl+K opens the link editor", async () => {
      await keyDown({ key: "k", shiftKey: true, ctrlKey: true });
      expect(fixture.querySelector(".o-link-editor")).not.toBeNull();
    });

    test("pressing F9 triggers a full re-evaluation of all cells", async () => {
      let value = 1;
      addToRegistry(functionRegistry, "GETVALUE", {
        description: "Get value",
        compute: () => {
          return { value };
        },
        args: [],
      });
      setCellContent(model, "A1", "=GETVALUE()");
      expect(getEvaluatedCell(model, "A1").value).toBe(1);
      value = 2;
      await keyDown({ key: "F9" });
      expect(getEvaluatedCell(model, "A1").value).toBe(2);
    });

    test("Filter icon is correctly rendered", () => {
      createTableWithFilter(model, "B2:C3");

      const y = DEFAULT_CELL_HEIGHT + 1 + MIN_CELL_TEXT_MARGIN + HEADER_HEIGHT; // +1 to skip grid lines
      const leftB =
        DEFAULT_CELL_WIDTH * 2 - GRID_ICON_EDGE_LENGTH - GRID_ICON_MARGIN + HEADER_WIDTH;
      const leftC =
        DEFAULT_CELL_WIDTH * 3 - GRID_ICON_EDGE_LENGTH - GRID_ICON_MARGIN + HEADER_WIDTH;

      const iconB = getCellIcons(model, "B2")[0];
      const rectB = model.getters.getCellIconRect(
        iconB,
        env
          .getPlugin(ViewportsPlugin)
          .viewports()
          .getRect(model.getters.getActiveSheetId(), toZone("B2"))
      );
      expect(rectB).toMatchObject({ y, x: leftB });
      const iconC = getCellIcons(model, "C2")[0];
      const rectC = model.getters.getCellIconRect(
        iconC,
        env
          .getPlugin(ViewportsPlugin)
          .viewports()
          .getRect(model.getters.getActiveSheetId(), toZone("C2"))
      );
      expect(rectC).toMatchObject({ y, x: leftC });
    });

    test("Filter icon changes when filter is active", () => {
      const activeFilterSVG = getDataFilterIcon(true, true, false);
      const inactiveFilterSVG = getDataFilterIcon(false, true, false);
      createTableWithFilter(model, "A1:A2");
      const sheetId = model.getters.getActiveSheetId();
      expect(getCellIcons(model, "A1")[0].svg).toEqual(inactiveFilterSVG);

      updateFilter(model, "A1", ["5"]);
      expect(model.getters.isFilterActive({ sheetId, ...toCartesian("A1") })).toBeTruthy();
      expect(getCellIcons(model, "A1")[0].svg).toEqual(activeFilterSVG);
    });

    test("Filter icon changes color on high contrast background", () => {
      createTableWithFilter(model, "A1:A2");
      updateTableConfig(model, "A1", { styleId: "None" });
      let icon = getCellIcons(model, "A1")[0];
      expect(icon?.svg?.paths[0].fillColor).toBe(FILTERS_COLOR);

      updateTableConfig(model, "A1", { styleId: "TableStyleLight8" });
      icon = getCellIcons(model, "A1")[0];
      expect(icon?.svg?.paths[0].fillColor).toBe("#defade");

      setFormatting(model, "A1", { fillColor: "#fff" });
      icon = getCellIcons(model, "A1")[0];
      expect(icon?.svg?.paths[0].fillColor).toBe(FILTERS_COLOR);
    });

    test("Clicking on a filter icon correctly open context menu", async () => {
      createTableWithFilter(model, "A1:A2");
      await nextTick();
      await clickGridIcon(env, "A1");
      expect(fixture.querySelectorAll(".o-filter-menu")).toHaveLength(1);
    });
  });

  describe("Grid Scroll", () => {
    test("Can scroll vertically", async () => {
      await scrollGrid({ deltaY: 1000 });
      expect(getVerticalScroll()).toBe(1000);
      expect(getHorizontalScroll()).toBe(0);
    });

    test("Can scroll horizontally using shift key", async () => {
      await scrollGrid({ deltaY: 1500, shiftKey: true });
      expect(getVerticalScroll()).toBe(0);
      expect(getHorizontalScroll()).toBe(1500);
    });

    test("A1 is not set as hovered by default when opening the spreadsheet without mouse events", async () => {
      setCellContent(model, "A1", "=1/0");
      jest.advanceTimersByTime(400);
      await nextTick();
      expect(fixture.querySelector(".o-error-tooltip")).toBeNull();
    });

    test("Scrolling the grid remove hover popover", async () => {
      setCellContent(model, "A10", "=1/0");
      await hoverCell(env, "A10", 400);
      expect(fixture.querySelector(".o-error-tooltip")).not.toBeNull();
      await scrollGrid({ deltaY: 100 });
      const sheetId = model.getters.getActiveSheetId();
      expect(viewPlugin.viewports().isVisibleInViewport({ sheetId, col: 0, row: 9 })).toBe(true);
      expect(fixture.querySelector(".o-error-tooltip")).toBeNull();
    });

    test("Scrolling the grid remove persistent popovers if the cell is outside the viewport", async () => {
      const cellPopovers = getPlugin(CellPopoverPlugin);
      cellPopovers.open({ col: 0, row: 0 }, "LinkEditor");
      await nextTick();
      expect(fixture.querySelector(".o-link-editor")).not.toBeNull();
      await scrollGrid({ deltaY: DEFAULT_CELL_HEIGHT });
      const sheetId = model.getters.getActiveSheetId();
      expect(viewPlugin.viewports().isVisibleInViewport({ sheetId, col: 0, row: 0 })).toBe(false);
      expect(fixture.querySelector(".o-link-editor")).toBeNull();
    });

    test("Scrolling the grid don't remove persistent popovers if the cell is inside the viewport", async () => {
      const cellPopovers = getPlugin(CellPopoverPlugin);
      cellPopovers.open({ col: 0, row: 0 }, "LinkEditor");
      await nextTick();
      expect(fixture.querySelector(".o-link-editor")).not.toBeNull();
      await scrollGrid({ deltaY: DEFAULT_CELL_HEIGHT - 5 });
      const sheetId = model.getters.getActiveSheetId();
      expect(viewPlugin.viewports().isVisibleInViewport({ sheetId, col: 0, row: 0 })).toBe(true);
      expect(fixture.querySelector(".o-link-editor")).not.toBeNull();
    });
  });

  describe("paint format tool with grid selection", () => {
    let paintFormatPlugin: PluginInstance<typeof PaintFormatPlugin>;
    let highlightPlugin: PluginInstance<typeof HighlightPlugin>;

    beforeEach(() => {
      paintFormatPlugin = env.getPlugin(PaintFormatPlugin);
      highlightPlugin = env.getPlugin(HighlightPlugin);
    });

    test("can paste format and borders with mouse once", async () => {
      setCellContent(model, "B2", "b2");
      selectCell(model, "B2");
      setFormatting(model, "B2", { bold: true });
      setBorders(model, "B2", { top: DEFAULT_BORDER_DESC });
      paintFormatPlugin.activate({ persistent: false });
      await gridMouseEvent(env, "pointerdown", "C8");
      expect(getCell(model, "C8")).toBeUndefined();
      await gridMouseEvent(env, "pointerup", "C8");
      expect(getCell(model, "C8")!.style).toEqual({ bold: true });
      expect(getBorder(model, "C8")).toEqual({ top: DEFAULT_BORDER_DESC });

      await gridMouseEvent(env, "pointerdown", "D8");
      expect(getCell(model, "D8")).toBeUndefined();
      await gridMouseEvent(env, "pointerup", "D8");
      expect(getCell(model, "D8")).toBeUndefined();
    });

    test("Paste format works with table style", async () => {
      createTableWithFilter(model, "A1:B2", { styleId: "TableStyleLight11" });
      selectCell(model, "A1");
      paintFormatPlugin.activate({ persistent: false });
      await gridMouseEvent(env, "pointerdown", "C8");
      await gridMouseEvent(env, "pointerup", "C8");

      expect(getCellStyle(model, "C8")).toMatchObject({ fillColor: "#748747" });
    });

    test("Paste format works with conditional format", async () => {
      const sheetId = model.getters.getActiveSheetId();
      addEqualCf(model, "A1", { fillColor: "#0000FF" }, "1", "cf2");
      selectCell(model, "A1");
      paintFormatPlugin.activate({ persistent: false });
      await gridMouseEvent(env, "pointerdown", "C8");
      await gridMouseEvent(env, "pointerup", "C8");

      expect(model.getters.getConditionalFormats(sheetId)[0].ranges).toEqual(["A1", "C8"]);
    });

    test("Pasting format from merged cells applies merge and updates selection", async () => {
      const sheetId = model.getters.getActiveSheetId();
      merge(model, "B1:B3");
      setSelection(model, ["B1:B3"]);

      expect(model.getters.getMerges(sheetId)).toMatchObject([toZone("B1:B3")]);
      expect(model.getters.getSelectedZones()).toMatchObject([toZone("B1:B3")]);

      paintFormatPlugin.activate({ persistent: false });

      await gridMouseEvent(env, "pointerdown", "A1");
      await gridMouseEvent(env, "pointerup", "A1");

      expect(model.getters.getSelectedZones()).toMatchObject([toZone("A1:A3")]);
      expect(model.getters.getMerges(sheetId)).toMatchObject([toZone("B1:B3"), toZone("A1:A3")]);
    });

    test("can keep the paint format mode persistently", async () => {
      setCellContent(model, "B2", "b2");
      selectCell(model, "B2");
      setFormatting(model, "B2", { bold: true });
      paintFormatPlugin.activate({ persistent: true });
      await gridMouseEvent(env, "pointerdown", "C8");
      expect(getCell(model, "C8")).toBeUndefined();
      await gridMouseEvent(env, "pointerup", "C8");
      expect(getCell(model, "C8")!.style).toEqual({ bold: true });

      await gridMouseEvent(env, "pointerdown", "D8");
      expect(getCell(model, "D8")).toBeUndefined();
      await gridMouseEvent(env, "pointerup", "D8");
      expect(getCell(model, "D8")!.style).toEqual({ bold: true });
    });

    test("can paste format with key", async () => {
      setCellContent(model, "B2", "b2");
      selectCell(model, "B2");
      setFormatting(model, "B2", { bold: true });
      paintFormatPlugin.activate({ persistent: false });
      expect(getCell(model, "C2")).toBeUndefined();
      await keyDown({ key: "ArrowRight" });
      expect(getCell(model, "C2")!.style).toEqual({ bold: true });
    });

    test("can not paste format with key in readonly mode", async () => {
      setCellContent(model, "B2", "b2");
      selectCell(model, "B2");
      setFormatting(model, "B2", { bold: true });
      paintFormatPlugin.activate({ persistent: false });
      model.updateMode("readonly");
      expect(getCell(model, "C2")).toBeUndefined();
      await keyDown({ key: "ArrowRight" });
      expect(getCell(model, "C2")).toBeUndefined();
    });

    test("can exit the paint format mode via ESC key", async () => {
      setCellContent(model, "B2", "b2");
      selectCell(model, "B2");
      setFormatting(model, "B2", { bold: true });
      paintFormatPlugin.activate({ persistent: false });
      await keyDown({ key: "Escape" });
      await gridMouseEvent(env, "pointerdown", "C8");
      expect(getCell(model, "C8")).toBeUndefined();
      await gridMouseEvent(env, "pointerup", "C8");
      expect(getCell(model, "C8")).toBeUndefined();
    });

    test("in persistent mode, updating the style of origin cell won't change the copied style", async () => {
      setCellContent(model, "B2", "b2");
      selectCell(model, "B2");
      setFormatting(model, "B2", { bold: true });
      paintFormatPlugin.activate({ persistent: true });
      setFormatting(model, "B2", { bold: false });

      await gridMouseEvent(env, "pointerdown", "D8");
      expect(getCell(model, "D8")).toBeUndefined();
      await gridMouseEvent(env, "pointerup", "D8");
      expect(getCell(model, "D8")!.style).toEqual({ bold: true });
    });

    test("zone to paint is highlighted", async () => {
      selectCell(model, "B2");
      paintFormatPlugin.activate({ persistent: false });
      expect(highlightPlugin.highlights.map(flattenHighlightRange)).toMatchObject([
        { zone: toZone("B2") },
      ]);

      paintFormatPlugin.cancel();
      expect(highlightPlugin.highlights).toEqual([]);
    });

    test("paint format does not destroy clipboard content", async () => {
      const clipboardPlugin = env.getPlugin(ClipboardPlugin);
      setCellContent(model, "A1", "hello");
      setFormatting(model, "A1", { bold: true });
      copy(model, "A1");

      const clipboardContent = await clipboardPlugin.getClipboardTextAndImageContent();
      paintFormatPlugin.activate({ persistent: false });
      expect(await clipboardPlugin.getClipboardTextAndImageContent()).toEqual(clipboardContent);
    });

    test("can paint format after a cut", async () => {
      const clipboardPlugin = env.getPlugin(ClipboardPlugin);
      setCellContent(model, "B2", "b2");
      cut(model, "A1");
      selectCell(model, "B2");
      setFormatting(model, "B2", { bold: true });
      paintFormatPlugin.activate({ persistent: false });
      expect(clipboardPlugin.isCutOperation());

      await gridMouseEvent(env, "pointerdown", "D8");
      await gridMouseEvent(env, "pointerup", "D8");
      expect(getCellStyle(model, "D8")).toEqual({ bold: true });
    });

    test("Paint format does a single history step", async () => {
      selectCell(model, "B2");
      setFormatting(model, "B2", { bold: true });
      setBorders(model, "B2", { top: DEFAULT_BORDER_DESC });

      paintFormatPlugin.activate({ persistent: false });
      await gridMouseEvent(env, "pointerdown", "D8");
      await gridMouseEvent(env, "pointerup", "D8");

      expect(getStyle(model, "D8")).toEqual({ bold: true });
      expect(getBorder(model, "D8")).toEqual({ top: DEFAULT_BORDER_DESC });

      undo(model);
      expect(getStyle(model, "D8")).toEqual({});
      expect(getBorder(model, "D8")).toEqual(null);
    });
  });

  test("closing contextmenu focuses the grid", async () => {
    await rightClickCell(env, "B2");
    await simulateClick(".o-menu div[data-name='add_row_before']");
    expect(fixture.querySelector(".o-menu div[data-name='add_row_before']")).toBeFalsy();
    expect(document.activeElement).toBe(fixture.querySelector(".o-grid div.o-composer"));
  });

  test("Column resize actions use the clicked column", async () => {
    const sheetId = model.getters.getActiveSheetId();
    selectColumn(model, 1, "overrideSelection");
    selectColumn(model, 2, "updateAnchor");
    const dispatch = spyModelDispatch(model);
    const rightClickCellWithClientCoordinates = (xc: string) => {
      const { col, row } = toCartesian(xc);
      return rightClickCell(env, xc, {
        clientX: HEADER_WIDTH + col * DEFAULT_CELL_WIDTH,
        clientY: HEADER_HEIGHT + row * DEFAULT_CELL_HEIGHT,
        bubbles: true,
      });
    };

    await rightClickCellWithClientCoordinates("C5");
    expect(".o-menu-item[data-name='resize_columns']").toHaveCount(1);
    expect(".o-menu-item[data-name='resize_columns'] [data-icon='width']").toHaveCount(1);
    const menuItems = [...fixture.querySelectorAll<HTMLElement>(".o-menu-item")];
    const hideIndex = menuItems.findIndex((item) => item.dataset.name === "hide_columns");
    const resizeIndex = menuItems.findIndex((item) => item.dataset.name === "resize_columns");
    expect(resizeIndex).toBe(hideIndex + 1);
    await simulateClick(".o-menu-item[data-name='resize_columns']");
    expect(".o-menu-item[title='Fit to data']").toHaveCount(1);
    expect(".o-menu-item[title='Custom size']").toHaveCount(1);

    await simulateClick(".o-menu-item[title='Fit to data']");
    expect(dispatch).toHaveBeenCalledWith("AUTORESIZE_COLUMNS", {
      sheetId,
      cols: [1, 2],
    });

    await rightClickCellWithClientCoordinates("C5");
    await simulateClick(".o-menu-item[data-name='resize_columns']");
    await simulateClick(".o-menu-item[title='Custom size']");
    expect(".o-popover").toHaveStyle({
      left: `${HEADER_WIDTH + 2 * DEFAULT_CELL_WIDTH}px`, // column C
      top: `${HEADER_HEIGHT}px`,
    });

    await rightClickCellWithClientCoordinates("D5");
    expect(".o-popover input").toHaveCount(0);
    expect(".o-menu-item[data-name='resize_columns']").toHaveCount(0);
  });

  test("Row resize actions use the clicked row", async () => {
    const sheetId = model.getters.getActiveSheetId();
    selectRow(model, 0, "overrideSelection");
    selectRow(model, 1, "updateAnchor");
    const dispatch = spyModelDispatch(model);
    const contextMenuOptions = { clientY: HEADER_HEIGHT + 10, bubbles: true };

    triggerMouseEvent(".o-row-resizer", "contextmenu", 10, 10, contextMenuOptions);
    await nextTick();
    expect(".o-menu-item[data-name='resize_rows']").toHaveCount(1);
    expect(".o-menu-item[data-name='resize_rows'] [data-icon='height']").toHaveCount(1);
    await simulateClick(".o-menu-item[data-name='resize_rows']");
    expect(".o-menu-item[title='Fit to data']").toHaveCount(1);
    expect(".o-menu-item[title='Custom size']").toHaveCount(1);

    await simulateClick(".o-menu-item[title='Fit to data']");
    expect(dispatch).toHaveBeenCalledWith("AUTORESIZE_ROWS", {
      sheetId,
      rows: [0, 1],
    });

    triggerMouseEvent(".o-row-resizer", "contextmenu", 10, 10, contextMenuOptions);
    await nextTick();
    await simulateClick(".o-menu-item[data-name='resize_rows']");
    await simulateClick(".o-menu-item[title='Custom size']");
    expect(".o-popover").toHaveStyle({
      left: `${HEADER_WIDTH}px`,
      top: `${HEADER_HEIGHT}px`,
    });
  });

  test("can use keyboard to navigate the context menu", async () => {
    await rightClickCell(env, "B2");
    expect(document.activeElement).toHaveClass("o-menu-wrapper");

    await keyDown({ key: "ArrowDown" });
    expect(".o-menu-item-active").toHaveAttribute("data-name", "cut");
    expect(document.activeElement).toHaveAttribute("data-name", "cut");

    await keyDown({ key: "ArrowDown" });
    expect(".o-menu-item-active").toHaveAttribute("data-name", "copy");
    expect(document.activeElement).toHaveAttribute("data-name", "copy");

    await keyDown({ key: "Escape" });
    expect(".o-menu").toHaveCount(0);
    expect(document.activeElement).toBe(fixture.querySelector(".o-grid div.o-composer"));
  });

  test("Duplicating sheet in the bottom bar focus the grid afterward", async () => {
    expect(document.activeElement).toBe(fixture.querySelector(".o-grid div.o-composer"));

    // open and close sheet context menu
    await simulateClick(".o-spreadsheet-bottom-bar .o-all-sheets .o-sheet .o-icon");
    await simulateClick(".o-menu-item[title='Duplicate']");

    expect(document.activeElement).toBe(fixture.querySelector(".o-grid div.o-composer"));
  });

  test("Can open and close the column resize editor from the keyboard context menu", async () => {
    selectColumn(model, 1, "overrideSelection");
    selectColumn(model, 2, "updateAnchor");
    triggerMouseEvent(".o-grid div.o-composer", "contextmenu");
    await nextTick();

    expect(".o-popover").toHaveStyle({
      left: `${HEADER_WIDTH + DEFAULT_CELL_WIDTH}px`,
      top: `${HEADER_HEIGHT}px`,
    });
    await simulateClick(".o-menu-item[data-name='resize_columns']");
    await simulateClick(".o-menu-item[title='Custom size']");
    expect(".o-popover").toHaveStyle({
      left: `${HEADER_WIDTH + DEFAULT_CELL_WIDTH}px`,
      top: `${HEADER_HEIGHT}px`,
    });
    await focusAndKeyDown(".o-popover input", { key: "Escape" });
    expect(".o-popover input").toHaveCount(0);
    expect(document.activeElement).toBe(fixture.querySelector(".o-grid div.o-composer"));
  });

  test("Keyboard context menu follows the active column when its cell is offscreen", async () => {
    selectColumn(model, 1, "overrideSelection");
    selectColumn(model, 3, "updateAnchor");
    await keyDown({ key: "Tab" });
    expect(getSelectionAnchorCellXc(model)).toBe("C1");
    setViewportOffset(env, 0, DEFAULT_CELL_HEIGHT);
    expect(viewPlugin.viewports().isVisibleInViewport(model.getters.getActivePosition())).toBe(
      false
    );

    triggerMouseEvent(".o-grid div.o-composer", "contextmenu");
    await nextTick();

    expect(".o-popover").toHaveStyle({
      left: `${HEADER_WIDTH + 2 * DEFAULT_CELL_WIDTH}px`,
      top: `${HEADER_HEIGHT}px`,
    });
    expect(".o-menu-item[data-name='resize_columns']").toHaveCount(1);
  });

  test("Keyboard context menu opens for an offscreen column selection", async () => {
    selectColumn(model, 1, "overrideSelection");
    selectColumn(model, 3, "updateAnchor");
    await keyDown({ key: "Tab" });
    expect(getSelectionAnchorCellXc(model)).toBe("C1");
    setViewportOffset(env, 5 * DEFAULT_CELL_WIDTH, 0);
    const sheetId = model.getters.getActiveSheetId();
    expect(
      viewPlugin.viewports().isZoneVisibleInViewport(sheetId, model.getters.getSelectedZone())
    ).toBe(false);

    triggerMouseEvent(".o-grid div.o-composer", "contextmenu");
    await nextTick();

    expect(".o-popover").toHaveStyle({
      left: `${HEADER_WIDTH}px`,
      top: `${HEADER_HEIGHT}px`,
    });
    expect(".o-menu-item[data-name='resize_columns']").toHaveCount(1);
  });

  test("Can open context menu with a keyboard input ", async () => {
    const mockGridPosition = {
      x: 40,
      y: 40,
      width: 1000 + HEADER_WIDTH,
      height: 1000 + HEADER_HEIGHT,
    };
    extendMockGetBoundingClientRect({
      "o-grid": () => mockGridPosition,
    });
    const selector = ".o-grid div.o-composer";
    const target = document.querySelector(selector)! as HTMLElement;
    target.focus();
    triggerMouseEvent(selector, "contextmenu", 0, 0, { button: 1, bubbles: true });
    await nextTick();
    expect(fixture.querySelector(".o-menu")).toBeTruthy();
    const popover = fixture.querySelector<HTMLElement>(".o-popover")!;
    expect(parseInt(popover.style.left)).toBe(mockGridPosition.x + HEADER_WIDTH);
    expect(parseInt(popover.style.top)).toBe(mockGridPosition.y + HEADER_HEIGHT);
  });

  test("Mac user use metaKey, not CtrlKey", async () => {
    const mockUserAgent = jest.spyOn(navigator, "userAgent", "get");
    mockUserAgent.mockImplementation(
      () => "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:109.0) Gecko/20100101 Firefox/119.0"
    );
    await keyDown({ key: "A", ctrlKey: true, bubbles: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("A1"));
    await nextTick();
    await keyDown({ key: "A", metaKey: true, bubbles: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("A1:Z100"));
    mockUserAgent.mockRestore();
  });

  test("Hovering an interactive icon changes the cursor", async () => {
    setCellContent(model, "A1", "5");
    addIconCF(model, "A1", ["3", "7"], "arrows");
    createTableWithFilter(model, "B1:B2");
    const overlay = fixture.querySelector<HTMLElement>(".o-grid-overlay")!;
    expect(overlay!.style.cursor).toBe("inherit");

    await hoverGridIcon(env, "B1");
    expect(overlay.style.cursor).toBe("pointer");

    await hoverGridIcon(env, "A1");
    expect(overlay.style.cursor).toBe("inherit");
  });
});

describe("Multi User selection", () => {
  let transportService: TransportService;
  beforeEach(async () => {
    transportService = new MockTransportService();

    model = new Model({}, { transportService });
    ({ fixture, env, getPlugin, viewPlugin } = await mountSpreadsheet({ model }));
  });

  test("Render collaborative user when hovering the position", async () => {
    const sheetId = model.getters.getActiveSheetId();
    await transportService.sendMessage({
      type: "CLIENT_JOINED",
      version: MESSAGE_VERSION,
      client: { id: "david", name: "David", position: { sheetId, col: 1, row: 1 } },
    });
    await nextTick();
    expect(fixture.querySelector(".o-client-tag")).toBeNull();
    await hoverCell(env, "B2", 400);
    expect(document.querySelectorAll(".o-client-tag")).toHaveLength(1);
    expect(document.querySelector(".o-client-tag")?.textContent).toBe("David");
  });

  test("Do not render multi user selection with invalid sheet", async () => {
    await transportService.sendMessage({
      type: "CLIENT_JOINED",
      version: MESSAGE_VERSION,
      client: { id: "david", name: "David", position: { sheetId: "invalid", col: 1, row: 1 } },
    });
    await nextTick();
    await hoverCell(env, "B2", 400);
    expect(document.querySelectorAll(".o-client-tag")).toHaveLength(0);
  });

  test("Do not render multi user selection with invalid col", async () => {
    const sheetId = model.getters.getActiveSheetId();
    await transportService.sendMessage({
      type: "CLIENT_JOINED",
      version: MESSAGE_VERSION,
      client: {
        id: "david",
        name: "David",
        position: { sheetId: sheetId, col: model.getters.getNumberCols(sheetId), row: 1 },
      },
    });
    await nextTick();
    expect(document.querySelectorAll(".o-client-tag")).toHaveLength(0);
  });

  test("Do not render multi user selection with invalid row", async () => {
    const sheetId = model.getters.getActiveSheetId();
    await transportService.sendMessage({
      type: "CLIENT_JOINED",
      version: MESSAGE_VERSION,
      client: {
        id: "david",
        name: "David",
        position: { sheetId: sheetId, col: 1, row: model.getters.getNumberRows(sheetId) },
      },
    });
    await nextTick();
    expect(document.querySelectorAll(".o-client-tag")).toHaveLength(0);
  });

  test("Render collaborative user when user is focused", async () => {
    const sheetId = model.getters.getActiveSheetId();
    const clientFocusPlugin = env.getPlugin(ClientFocusPlugin);
    clientFocusPlugin.focusClient("david");
    await transportService.sendMessage({
      type: "CLIENT_JOINED",
      version: MESSAGE_VERSION,
      client: { id: "david", name: "David", position: { sheetId, col: 1, row: 1 } },
    });
    await nextTick();
    expect(document.querySelectorAll(".o-client-tag")).toHaveLength(1);
    expect(document.querySelector(".o-client-tag")?.textContent).toBe("David");
  });

  test("Jump to client switch to correct sheet", async () => {
    useJestFakeTimers();
    const clientFocusPlugin = env.getPlugin(ClientFocusPlugin);
    createSheet(model, { sheetId: "AliceSheet", name: "Alice Sheet", position: 1 });
    createSheet(model, { sheetId: "BobSheet", name: "Bob Sheet", position: 2 });

    await transportService.sendMessage({
      type: "CLIENT_JOINED",
      version: MESSAGE_VERSION,
      client: { id: "alice", name: "Alice", position: { sheetId: "AliceSheet", col: 5, row: 5 } },
    });

    await transportService.sendMessage({
      type: "CLIENT_JOINED",
      version: MESSAGE_VERSION,
      client: { id: "bob", name: "Bob", position: { sheetId: "BobSheet", col: 20, row: 20 } },
    });

    clientFocusPlugin.jumpToClient("alice");
    await nextTick();

    expect(clientFocusPlugin.focusedClients()).toContain("alice");
    expect(model.getters.getActiveSheetId()).toBe("AliceSheet");

    jest.advanceTimersByTime(3000 + 100);
    expect(clientFocusPlugin.focusedClients()).not.toContain("alice");

    clientFocusPlugin.jumpToClient("bob");
    await nextTick();

    expect(clientFocusPlugin.focusedClients()).toContain("bob");
    expect(model.getters.getActiveSheetId()).toBe("BobSheet");

    jest.advanceTimersByTime(3000 + 100);
    expect(clientFocusPlugin.focusedClients()).not.toContain("bob");
  });

  test("Render collaborative user with commands", async () => {
    useJestFakeTimers();
    const sheetId = model.getters.getActiveSheetId();
    const clientFocusPlugin = env.getPlugin(ClientFocusPlugin);
    await transportService.sendMessage({
      type: "CLIENT_JOINED",
      version: MESSAGE_VERSION,
      client: { id: "david", name: "David", position: { sheetId, col: 1, row: 1 } },
    });

    clientFocusPlugin.showClientTag();
    await nextTick();
    expect(document.querySelectorAll(".o-client-tag")).toHaveLength(1);
    expect(document.querySelector(".o-client-tag")?.textContent).toBe("David");

    clientFocusPlugin.hideClientTag();
    await nextTick();
    expect(document.querySelectorAll(".o-client-tag")).toHaveLength(0);
  });
});

describe("Events on Grid update viewport correctly", () => {
  beforeEach(async () => {
    ({ model, fixture, env, getPlugin, viewPlugin } = await mountSpreadsheet());
  });

  test("Vertical scroll", async () => {
    triggerWheelEvent(".o-grid", { deltaY: 1200 });
    await nextTick();
    expect(viewPlugin.activeMainViewport).toMatchObject({
      top: 52,
      bottom: 94,
      left: 0,
      right: 10,
    });
    expect(viewPlugin.activeSheetScrollInfo).toMatchObject({
      scrollX: 0,
      scrollY: 1200,
    });
  });
  test("Horizontal scroll", async () => {
    triggerWheelEvent(".o-grid", { deltaY: 200, shiftKey: true });
    await nextTick();
    expect(viewPlugin.activeMainViewport).toMatchObject({
      top: 0,
      bottom: 42,
      left: 2,
      right: 12,
    });
    expect(viewPlugin.activeSheetScrollInfo).toMatchObject({
      scrollX: 200,
      scrollY: 0,
    });
  });
  test("Move selection with keyboard", async () => {
    await clickCell(env, "I1");
    expect(getSelectionAnchorCellXc(model)).toBe("I1");
    const viewport = viewPlugin.activeMainViewport;
    await keyDown({ key: "ArrowRight" });
    expect(getSelectionAnchorCellXc(model)).toBe("J1");
    expect(viewPlugin.activeMainViewport).toMatchObject(viewport);
    await keyDown({ key: "ArrowRight" });
    expect(getSelectionAnchorCellXc(model)).toBe("K1");

    expect(viewPlugin.activeMainViewport).toMatchObject({
      ...viewport,
      // the viewport snapped to display K1 entirely
      left: 0,
      right: 10,
    });
    const sheetDim = viewPlugin.sheetViewDimension;
    expect(viewPlugin.activeSheetScrollInfo).toMatchObject({
      scrollX: 11 * DEFAULT_CELL_WIDTH - sheetDim.width,
    });
  });
  test("Move selection horizontally (left to right) through pane division resets the scroll", async () => {
    freezeColumns(model, 3);
    triggerWheelEvent(document.activeElement!, { deltaY: 4 * DEFAULT_CELL_WIDTH, shiftKey: true });

    await clickCell(env, "C1");
    expect(viewPlugin.activeMainViewport.left).toEqual(7);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(4 * DEFAULT_CELL_WIDTH);
    await keyDown({ key: "ArrowRight", shiftKey: false });
    expect(model.getters.getSelectedZone()).toEqual(toZone("D1"));
    expect(viewPlugin.activeMainViewport.left).toEqual(3);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(0);
  });

  test("Move selection horizontally (right to left) through pane division does not reset the scroll", async () => {
    freezeColumns(model, 3);
    triggerWheelEvent(document.activeElement!, { deltaY: 4 * DEFAULT_CELL_WIDTH, shiftKey: true });
    await clickCell(env, "H1");
    expect(model.getters.getSelectedZone()).toEqual(toZone("H1"));

    expect(viewPlugin.activeMainViewport.left).toEqual(7);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(4 * DEFAULT_CELL_WIDTH);
    await keyDown({ key: "ArrowLeft", shiftKey: false });
    expect(model.getters.getSelectedZone()).toEqual(toZone("G1"));
    expect(viewPlugin.activeMainViewport.left).toEqual(6);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(3 * DEFAULT_CELL_WIDTH);
    triggerWheelEvent(document.activeElement!, { deltaY: -4 * DEFAULT_CELL_WIDTH, shiftKey: true });
    await clickCell(env, "D1");
    await keyDown({ key: "ArrowLeft", shiftKey: false });
    expect(model.getters.getSelectedZone()).toEqual(toZone("C1"));
    expect(viewPlugin.activeMainViewport.left).toEqual(3);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(0);
  });

  test("Move selection vertically (top to bottom) through pane division resets the scroll", async () => {
    freezeRows(model, 3);
    triggerWheelEvent(document.activeElement!, { deltaY: 4 * DEFAULT_CELL_HEIGHT });
    await clickCell(env, "A3");
    expect(viewPlugin.activeMainViewport.top).toEqual(7);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(4 * DEFAULT_CELL_HEIGHT);
    await keyDown({ key: "ArrowDown", shiftKey: false });
    expect(model.getters.getSelectedZone()).toEqual(toZone("A4"));
    expect(viewPlugin.activeMainViewport.top).toEqual(3);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(0);
  });

  test("Move selection vertically (bottom to top) through pane division does not reset the scroll", async () => {
    freezeRows(model, 3);
    triggerWheelEvent(document.activeElement!, { deltaY: 4 * DEFAULT_CELL_HEIGHT });
    await clickCell(env, "A8");
    expect(viewPlugin.activeMainViewport.top).toEqual(7);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(4 * DEFAULT_CELL_HEIGHT);
    await keyDown({ key: "ArrowUp", shiftKey: false });
    expect(model.getters.getSelectedZone()).toEqual(toZone("A7"));
    expect(viewPlugin.activeMainViewport.top).toEqual(6);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(3 * DEFAULT_CELL_HEIGHT);
    triggerWheelEvent(document.activeElement!, { deltaY: -4 * DEFAULT_CELL_HEIGHT });
    await clickCell(env, "A4");
    await keyDown({ key: "ArrowUp", shiftKey: false });
    expect(model.getters.getSelectedZone()).toEqual(toZone("A3"));
    expect(viewPlugin.activeMainViewport.top).toEqual(3);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(0);
  });

  test("Alter selection with keyboard", async () => {
    await clickCell(env, "I1");
    expect(getSelectionAnchorCellXc(model)).toBe("I1");
    const viewport = viewPlugin.activeMainViewport;
    await keyDown({ key: "ArrowRight", shiftKey: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("I1:J1"));
    expect(viewPlugin.activeMainViewport).toMatchObject(viewport);
    await keyDown({ key: "ArrowRight", shiftKey: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("I1:K1"));
    expect(viewPlugin.activeMainViewport).toMatchObject({
      ...viewport,
      left: 0,
      right: 10,
    });
    expect(viewPlugin.activeSheetScrollInfo).toMatchObject({
      scrollX: 71,
    });
  });

  test("Alter selection horizontally (left to right) through pane division resets the scroll", async () => {
    freezeColumns(model, 3);
    triggerWheelEvent(document.activeElement!, { deltaY: 4 * DEFAULT_CELL_WIDTH, shiftKey: true });
    await clickCell(env, "C1");
    expect(viewPlugin.activeMainViewport.left).toEqual(7);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(4 * DEFAULT_CELL_WIDTH);
    await keyDown({ key: "ArrowRight", shiftKey: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("C1:D1"));
    expect(viewPlugin.activeMainViewport.left).toEqual(3);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(0);
  });

  test("Alter selection horizontally (right to left) through pane division does not reset the scroll", async () => {
    freezeColumns(model, 3);
    triggerWheelEvent(document.activeElement!, { deltaY: 4 * DEFAULT_CELL_WIDTH, shiftKey: true });
    await clickCell(env, "H1");
    expect(viewPlugin.activeMainViewport.left).toEqual(7);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(4 * DEFAULT_CELL_WIDTH);
    await keyDown({ key: "ArrowLeft", shiftKey: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("G1:H1"));
    expect(viewPlugin.activeMainViewport.left).toEqual(6);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(3 * DEFAULT_CELL_WIDTH);
    triggerWheelEvent(document.activeElement!, { deltaY: -4 * DEFAULT_CELL_WIDTH, shiftKey: true });
    await clickCell(env, "D1");
    await keyDown({ key: "ArrowLeft", shiftKey: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("C1:D1"));
    expect(viewPlugin.activeMainViewport.left).toEqual(3);
    expect(viewPlugin.activeSheetScrollInfo.scrollX).toEqual(0);
  });

  test("Alter selection vertically (top to bottom) through pane division resets the scroll", async () => {
    freezeRows(model, 3);
    triggerWheelEvent(document.activeElement!, { deltaY: 4 * DEFAULT_CELL_HEIGHT });
    await clickCell(env, "A3");
    expect(viewPlugin.activeMainViewport.top).toEqual(7);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(4 * DEFAULT_CELL_HEIGHT);
    await keyDown({ key: "ArrowDown", shiftKey: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("A3:A4"));
    expect(viewPlugin.activeMainViewport.top).toEqual(3);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(0);
  });

  test("Alter selection vertically (bottom to to) through pane division does not reset the scroll", async () => {
    freezeRows(model, 3);
    triggerWheelEvent(document.activeElement!, { deltaY: 4 * DEFAULT_CELL_HEIGHT });
    await clickCell(env, "A8");
    expect(viewPlugin.activeMainViewport.top).toEqual(7);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(4 * DEFAULT_CELL_HEIGHT);
    await keyDown({ key: "ArrowUp", shiftKey: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("A7:A8"));
    expect(viewPlugin.activeMainViewport.top).toEqual(6);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(3 * DEFAULT_CELL_HEIGHT);
    triggerWheelEvent(document.activeElement!, { deltaY: -4 * DEFAULT_CELL_HEIGHT });
    await clickCell(env, "A4");
    await keyDown({ key: "ArrowUp", shiftKey: true });
    expect(model.getters.getSelectedZone()).toEqual(toZone("A3:A4"));
    expect(viewPlugin.activeMainViewport.top).toEqual(3);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toEqual(0);
  });

  test("Scroll viewport then alter selection with keyboard from penultimate cell to last cell does not shift viewport", async () => {
    await simulateClick(".o-grid-overlay"); // gain focus on grid element
    const { width } = viewPlugin.mainViewportRect;
    const { width: viewportWidth } = viewPlugin.sheetViewDimensionWithHeaders;
    triggerWheelEvent(document.activeElement!, { deltaY: width - viewportWidth, shiftKey: true });
    const viewport = viewPlugin.activeMainViewport;
    selectCell(model, "Y1");
    await nextTick();
    expect(viewPlugin.activeMainViewport).toMatchObject(viewport);
    await keyDown({ key: "ArrowRight", shiftKey: true });
    expect(viewPlugin.activeMainViewport).toMatchObject(viewport);
  });

  test("A resize of the grid DOM element impacts the viewport", async () => {
    expect(viewPlugin.sheetViewDimension).toMatchObject({
      width: 1000 - SCROLLBAR_WIDTH,
      height: 1000 - SCROLLBAR_WIDTH,
    });
    // mock a resizing of the grid DOM element. can occur if resizing the browser or opening the sidePanel
    extendMockGetBoundingClientRect({
      "o-spreadsheet": () => ({ x: 0, y: 0, width: 800, height: 650 }),
      "o-grid": () => ({ x: 0, y: 0, width: 800, height: 650 }),
    });
    // force a triggering of all resizeObservers to ensure the grid is resized
    //@ts-ignore
    window.resizers.resize();
    await nextTick();

    expect(viewPlugin.sheetViewDimension).toMatchObject({
      width: 800 - HEADER_WIDTH - SCROLLBAR_WIDTH,
      height: 650 - HEADER_HEIGHT - SCROLLBAR_WIDTH,
    });
  });

  test("Scroll viewport then alter selection with mouse from penultimate cell to last cell does not shift viewport", async () => {
    await simulateClick(".o-grid-overlay"); // gain focus on grid element
    const { width } = viewPlugin.mainViewportRect;
    const { width: viewportWidth } = viewPlugin.sheetViewDimensionWithHeaders;
    triggerWheelEvent(document.activeElement!, {
      deltaY: width - viewportWidth + HEADER_WIDTH,
      shiftKey: true,
    });
    const viewport = viewPlugin.activeMainViewport;
    expect(viewPlugin.activeMainViewport).toMatchObject(viewport);
    await clickCell(env, "Y1", { shiftKey: true });
    expect(viewPlugin.activeMainViewport).toMatchObject(viewport);
  });

  test("Partially scrolled (horizontally) cell becomes fully visible when selected with the keyboard", async () => {
    setViewportOffset(env, DEFAULT_CELL_WIDTH / 2, 0);
    await clickCell(env, "B1");
    await nextTick();
    expect(
      env
        .getPlugin(ViewportsPlugin)
        .viewports()
        .getVisibleRect(model.getters.getActiveSheetId(), toZone("A1"))
    ).toMatchObject({
      x: HEADER_WIDTH,
      y: HEADER_HEIGHT,
      width: DEFAULT_CELL_WIDTH / 2,
      height: DEFAULT_CELL_HEIGHT,
    });
    await keyDown({ key: "ArrowLeft" });
    expect(
      env
        .getPlugin(ViewportsPlugin)
        .viewports()
        .getVisibleRect(model.getters.getActiveSheetId(), toZone("A1"))
    ).toMatchObject({
      x: HEADER_WIDTH,
      y: HEADER_HEIGHT,
      width: DEFAULT_CELL_WIDTH,
      height: DEFAULT_CELL_HEIGHT,
    });
  });

  test("Partially scrolled (vertically) cell becomes fully visible when selected with the keyboard", async () => {
    const offset = Math.round(DEFAULT_CELL_HEIGHT / 2);
    setViewportOffset(env, 0, offset);
    await nextTick();
    await clickCell(env, "A2"); //++ cassé
    expect(model.getters.getSelectedZone()).toEqual(toZone("A2"));

    expect(
      env
        .getPlugin(ViewportsPlugin)
        .viewports()
        .getVisibleRect(model.getters.getActiveSheetId(), toZone("A1"))
    ).toMatchObject({
      x: HEADER_WIDTH,
      y: HEADER_HEIGHT,
      width: DEFAULT_CELL_WIDTH,
      height: DEFAULT_CELL_HEIGHT - offset,
    });
    await keyDown({ key: "ArrowUp" });
    expect(
      env
        .getPlugin(ViewportsPlugin)
        .viewports()
        .getVisibleRect(model.getters.getActiveSheetId(), toZone("A1"))
    ).toMatchObject({
      x: HEADER_WIDTH,
      y: HEADER_HEIGHT,
      width: DEFAULT_CELL_WIDTH,
      height: DEFAULT_CELL_HEIGHT,
    });
  });
});

describe("Edge-Scrolling on mouseMove in selection", () => {
  beforeEach(async () => {
    useJestFakeTimers();
    ({ model, fixture, env, getPlugin, viewPlugin } = await mountSpreadsheet());
  });

  test("Can edge-scroll horizontally", async () => {
    const { width, height } = viewPlugin.sheetViewDimension;
    const y = height / 2;
    triggerMouseEvent(".o-grid-overlay", "pointerdown", width / 2, y);
    triggerMouseEvent(".o-grid-overlay", "pointermove", 1.5 * width, y);
    const advanceTimer = edgeScrollDelay(0.5 * width, 5);

    jest.advanceTimersByTime(advanceTimer);
    triggerMouseEvent(".o-grid-overlay", "pointerup", 1.5 * width, y);

    expect(viewPlugin.activeMainViewport).toMatchObject({
      left: 6,
      right: 16,
      top: 0,
      bottom: 42,
    });

    triggerMouseEvent(".o-grid-overlay", "pointerdown", width / 2, y);
    triggerMouseEvent(".o-grid-overlay", "pointermove", -0.5 * width, y);
    const advanceTimer2 = edgeScrollDelay(0.5 * width, 2);

    jest.advanceTimersByTime(advanceTimer2);
    triggerMouseEvent(".o-grid-overlay", "pointerup", -0.5 * width, y);

    expect(viewPlugin.activeMainViewport).toMatchObject({
      left: 3,
      right: 13,
      top: 0,
      bottom: 42,
    });
  });

  test("Can edge-scroll vertically", async () => {
    const { width, height } = viewPlugin.sheetViewDimensionWithHeaders;
    const x = width / 2;
    triggerMouseEvent(".o-grid-overlay", "pointerdown", x, height / 2);
    triggerMouseEvent(".o-grid-overlay", "pointermove", x, 1.5 * height);
    const advanceTimer = edgeScrollDelay(0.5 * height, 5);

    jest.advanceTimersByTime(advanceTimer);
    triggerMouseEvent(".o-grid-overlay", "pointerup", x, 1.5 * height);

    expect(viewPlugin.activeMainViewport).toMatchObject({
      left: 0,
      right: 10,
      top: 6,
      bottom: 48,
    });

    triggerMouseEvent(".o-grid-overlay", "pointerdown", x, height / 2);
    triggerMouseEvent(".o-grid-overlay", "pointermove", x, -0.5 * height);
    const advanceTimer2 = edgeScrollDelay(0.5 * height, 2);

    jest.advanceTimersByTime(advanceTimer2);
    triggerMouseEvent(".o-grid-overlay", "pointerup", x, -0.5 * height);

    expect(viewPlugin.activeMainViewport).toMatchObject({
      left: 0,
      right: 10,
      top: 3,
      bottom: 45,
    });
  });
});

describe("Copy paste keyboard shortcut", () => {
  let clipboardData: MockClipboardData;
  let sheetId: string;
  let getOwlPlugin: OwlPluginGetter;
  const fileStore = new MockFileStore();
  beforeEach(async () => {
    clipboardData = new MockClipboardData();
    ({
      model,
      fixture,
      env,
      viewPlugin,
      getPlugin: getOwlPlugin,
    } = await mountSpreadsheet({
      model: new Model({}, { external: { fileStore } }),
    }));
    sheetId = model.getters.getActiveSheetId();
  });

  test("Default paste is prevented when handled by the grid", async () => {
    clipboardData.setText("Excalibur");
    const pasteEvent = getClipboardEvent("paste", clipboardData);
    document.body.dispatchEvent(pasteEvent);
    expect(pasteEvent.defaultPrevented).toBeTruthy();
  });

  test("Can paste from OS", async () => {
    clipboardData.setData(ClipboardMIMEType.PlainText, "Excalibur");
    selectCell(model, "A1");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A1")).toEqual("Excalibur");
  });

  test("Can not paste in read-only mode", async () => {
    clipboardData.setData(ClipboardMIMEType.PlainText, "Excalibur");
    model.updateMode("readonly");
    selectCell(model, "A1");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A1")).toEqual("");
  });

  test("Can copy/paste cells", async () => {
    setCellContent(model, "A1", "things");
    selectCell(model, "A1");
    document.body.dispatchEvent(getClipboardEvent("copy", clipboardData));
    await nextTick();
    const clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    const clipboardContent = clipboardData.content;
    const clipboardPlugin = env.getPlugin(ClipboardPlugin);
    //@ts-ignore
    const clipboardHtmlData = JSON.stringify(clipboardPlugin.getSheetData());
    const clipboardId = clipboardPlugin.getClipboardId();
    expect(clipboardContent).toMatchObject({
      "text/plain": "things",
      "text/html": `<div data-osheet-clipboard-id='${clipboardId}' data-osheet-clipboard='${xmlEscape(
        clipboardHtmlData
      )}'>things</div>`,
    });
    selectCell(model, "A2");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A2")).toEqual("things");
  });

  test("Can cut/paste cells", async () => {
    setCellContent(model, "A1", "things");
    selectCell(model, "A1");
    document.body.dispatchEvent(getClipboardEvent("cut", clipboardData));
    await nextTick();
    const clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    const clipboardContent = clipboardData.content;
    const clipboardPlugin = env.getPlugin(ClipboardPlugin);
    //@ts-ignore
    const clipboardHtmlData = JSON.stringify(clipboardPlugin.getSheetData());
    const clipboardId = clipboardPlugin.getClipboardId();
    expect(clipboardContent).toMatchObject({
      "text/plain": "things",
      "text/html": `<div data-osheet-clipboard-id='${clipboardId}' data-osheet-clipboard='${xmlEscape(
        clipboardHtmlData
      )}'>things</div>`,
    });
    selectCell(model, "A2");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A1")).toEqual("");
    expect(getCellContent(model, "A2")).toEqual("things");
  });

  test("Pasting twice in the cut cell does not clear its content", async () => {
    setCellContent(model, "A1", "hello");
    selectCell(model, "A1");
    document.body.dispatchEvent(getClipboardEvent("cut", clipboardData));
    await nextTick();
    let osClipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (osClipboard.status !== "ok") {
      throw new Error("The clipboard should be readable");
    }
    clipboardData.content = osClipboard.content;
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A1")).toEqual("hello");

    osClipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (osClipboard.status !== "ok") {
      throw new Error("The clipboard should be readable");
    }
    expect(osClipboard.content[ClipboardMIMEType.PlainText]).toBe("");
    clipboardData.content = osClipboard.content;
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A1")).toEqual("hello");
  });

  test("cut zone gets cleared on paste if content/style is altered after cut", async () => {
    setCellContent(model, "A1", "things");
    setFormatting(model, "A1", { bold: true });
    selectCell(model, "A1");
    document.body.dispatchEvent(getClipboardEvent("cut", clipboardData));
    await nextTick();
    const clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    setCellContent(model, "A1", "new content");
    setFormatting(model, "A1", { bold: false });
    selectCell(model, "A2");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A2")).toEqual("things");
    expect(getStyle(model, "A2")).toEqual({ bold: true });
    expect(getCell(model, "A1")).toBe(undefined);
  });

  test("Cut of a formula cell, and enabling showFormulas should return content", async () => {
    setFormulaVisibility(model, true);
    setCellContent(model, "A1", "1");
    setCellFormat(model, "A1", "m/d/yyyy");
    document.body.dispatchEvent(getClipboardEvent("cut", clipboardData));
    await nextTick();
    const clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    const clipboardContent = clipboardData.content;
    expect(clipboardContent[ClipboardMIMEType.PlainText]).toEqual(getCellContent(model, "A1"));
    setFormulaVisibility(model, false);
    selectCell(model, "A2");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A2")).toEqual("12/31/1899");
  });

  test("Cut of a formula cell, or non-formula cell with showFormulas should return its formattedValue", async () => {
    setCellContent(model, "A1", "1");
    setCellFormat(model, "A1", "m/d/yyyy");
    document.body.dispatchEvent(getClipboardEvent("cut", clipboardData));
    await nextTick();
    let clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    let clipboardContent = clipboardData.content;
    expect(clipboardContent[ClipboardMIMEType.PlainText]).toEqual(
      getEvaluatedCell(model, "A1").formattedValue
    );
    selectCell(model, "A2");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "A2")).toEqual("12/31/1899");

    setFormulaVisibility(model, true);
    setCellContent(model, "B1", "1");
    selectCell(model, "B1");
    document.body.dispatchEvent(getClipboardEvent("cut", clipboardData));
    await nextTick();
    clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    clipboardContent = clipboardData.content;
    expect(clipboardContent[ClipboardMIMEType.PlainText]).toEqual(
      getEvaluatedCell(model, "B1").formattedValue
    );
    setFormulaVisibility(model, false);
    selectCell(model, "B2");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(getCellContent(model, "B2")).toEqual("1");
  });

  test("can paste as value with CTRL+SHIFT+V", async () => {
    const content = "things";
    setCellContent(model, "A1", content);
    setFormatting(model, "A1", { fillColor: "red", align: "right", bold: true });
    selectCell(model, "A1");
    const ev = getClipboardEvent("copy", clipboardData);
    document.body.dispatchEvent(ev);
    await nextTick();
    const clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    // Fake OS clipboard should have the same content
    // to make paste come from spreadsheet clipboard
    // which support paste as values
    await getOwlPlugin(NavigatorClipboardPlugin).write(clipboardData.content);
    selectCell(model, "A2");
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "V", ctrlKey: true, bubbles: true, shiftKey: true })
    );
    await nextTick();

    expect(getCellContent(model, "A2")).toEqual(content);
    expect(getCell(model, "A2")!.style).toBeUndefined();
  });

  test("can copy and paste above cell(s) using CTRL+D", async () => {
    setCellContent(model, "B1", "b1");
    setCellContent(model, "B2", "b2");
    selectCell(model, "B2");
    await keyDown({ key: "D", ctrlKey: true });
    expect(getCellRawContent(model, "B2")).toBe("b1");

    setCellContent(model, "B2", "b2");
    setCellContent(model, "C1", "c1");
    setCellContent(model, "D1", "d1");
    setSelection(model, ["B2:D2"]);
    await keyDown({ key: "D", ctrlKey: true });
    expect(getCellRawContent(model, "B2")).toBe("b1");
    expect(getCellRawContent(model, "C2")).toBe("c1");
    expect(getCellRawContent(model, "D2")).toBe("d1");
  });

  test("can not copy and paste above cell(s) using CTRL+D in readonly mode", async () => {
    setCellContent(model, "B1", "b1");
    setCellContent(model, "B2", "b2");
    model.updateMode("readonly");
    selectCell(model, "B2");
    await keyDown({ key: "D", ctrlKey: true });
    expect(getCellRawContent(model, "B2")).toBe("b2");

    setCellContent(model, "B2", "b2");
    setCellContent(model, "C1", "c1");
    setCellContent(model, "D1", "d1");
    setSelection(model, ["B2:D2"]);
    await keyDown({ key: "D", ctrlKey: true });
    expect(getCellRawContent(model, "B2")).toBe("b2");
    expect(getCellRawContent(model, "C2")).toBeUndefined();
    expect(getCellRawContent(model, "D2")).toBeUndefined();
  });

  test("raise error if copied zone contains merged cells", () => {
    setCellContent(model, "A1", "a1");
    merge(model, "A2:A3");
    setSelection(model, ["A1:A3"]);
    handleCopyPasteResult(env, { type: "COPY_PASTE_CELLS_ON_ZONE" });
    const notificationPlugin = getOwlPlugin(NotificationPlugin);
    expect(notificationPlugin.raiseError).toHaveBeenCalled();
  });

  test("can copy and paste cell(s) on left using CTRL+R", async () => {
    setCellContent(model, "A2", "a2");
    setCellContent(model, "B2", "b2");
    selectCell(model, "B2");
    await keyDown({ key: "R", ctrlKey: true });
    expect(getCellRawContent(model, "B2")).toBe("a2");

    setCellContent(model, "A3", "a3");
    setCellContent(model, "A4", "a4");
    setSelection(model, ["B2:B4"]);
    await keyDown({ key: "R", ctrlKey: true });
    expect(getCellRawContent(model, "B2")).toBe("a2");
    expect(getCellRawContent(model, "B3")).toBe("a3");
    expect(getCellRawContent(model, "B4")).toBe("a4");
  });

  test("can copy and paste cell(s) on zone using CTRL+ENTER", async () => {
    setCellContent(model, "A1", "a1");
    setSelection(model, ["A1:B2"]);
    await keyDown({ key: "Enter", ctrlKey: true });
    expect(getCellRawContent(model, "A1")).toBe("a1");
    expect(getCellRawContent(model, "A2")).toBe("a1");
    expect(getCellRawContent(model, "B1")).toBe("a1");
    expect(getCellRawContent(model, "B2")).toBe("a1");
  });

  test("Alt+T -> Table", async () => {
    setSelection(model, ["A1:A5"]);
    await keyDown({ key: "T", altKey: true });
    expect(model.getters.getTable({ sheetId, row: 0, col: 0 })).toMatchObject({
      range: { zone: toZone("A1:A5") },
    });
  });

  test("Clipboard visible zones (copy) will be cleaned after hitting esc", async () => {
    const clipboardPlugin = env.getPlugin(ClipboardPlugin);
    setCellContent(model, "A1", "things");
    selectCell(model, "A1");
    copy(model, "A1");
    selectCell(model, "A2");
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(1);
    await keyDown({ key: "Escape" });
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(0);
  });

  test("Clipboard visible zones (cut) will be cleaned after hitting esc", async () => {
    const clipboardPlugin = env.getPlugin(ClipboardPlugin);
    setCellContent(model, "A1", "things");
    selectCell(model, "A1");
    cut(model, "A1");
    selectCell(model, "A2");
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(1);
    await keyDown({ key: "Escape" });
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(0);
  });

  test("When there is a opened cell popover, hitting esc key will only close the popover and not clean the clipboard visible zones", async () => {
    const clipboardPlugin = env.getPlugin(ClipboardPlugin);
    setCellContent(model, "A1", "things");
    createTableWithFilter(model, "A1:A2");
    selectCell(model, "A1");
    copy(model, "A1");
    selectCell(model, "A2");
    await nextTick();
    await clickGridIcon(env, "A1");
    expect(fixture.querySelectorAll(".o-filter-menu")).toHaveLength(1);
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(1);
    await keyDown({ key: "Escape" });
    expect(fixture.querySelectorAll(".o-filter-menu")).toHaveLength(0);
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(1);

    await keyDown({ key: "Escape" });
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(0);
  });

  test("When there is a opened context menu, hitting esc key will only close the menu and not clean the clipboard visible zones", async () => {
    const clipboardPlugin = env.getPlugin(ClipboardPlugin);
    setCellContent(model, "A1", "things");
    copy(model, "A1");
    await rightClickCell(env, "A2");
    expect(fixture.querySelectorAll(".o-menu")).toHaveLength(1);
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(1);

    await keyDown({ key: "Escape" });
    expect(fixture.querySelectorAll(".o-menu")).toHaveLength(0);
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(1);
    await keyDown({ key: "Escape" });
    expect(getClipboardVisibleZones(clipboardPlugin).length).toBe(0);
  });

  test("Can copy/paste chart", async () => {
    selectCell(model, "A1");
    createChart(model, { type: "bar" }, "chartId", undefined, { figureId: "figureId" });
    selectFigure(model, "figureId");
    document.body.dispatchEvent(getClipboardEvent("copy", clipboardData));
    await nextTick();
    const clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    const clipboardContent = clipboardData.content;
    expect(clipboardContent).toMatchObject({
      "text/plain": "\t",
    });
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(model.getters.getChartIds(sheetId)).toHaveLength(2);
  });

  test("Can cut/paste chart", async () => {
    selectCell(model, "A1");
    createChart(model, { type: "bar" }, "chartId", undefined, { figureId: "figureId" });
    selectFigure(model, "figureId");
    document.body.dispatchEvent(getClipboardEvent("cut", clipboardData));
    await nextTick();
    const clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
    if (clipboard.status === "ok") {
      clipboardData.content = clipboard.content;
    }
    const clipboardContent = clipboardData.content;
    expect(clipboardContent).toMatchObject({
      "text/plain": "\t",
    });

    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    expect(model.getters.getChartIds(sheetId)).toHaveLength(1);
    expect(model.getters.getChartIds(sheetId)[0]).not.toEqual("chartId");
  });

  test.each<"cut" | "copy">(["copy", "cut"])(
    "%s a chart doesn't  push it in the clipboard",
    async (operation) => {
      mockChart();
      selectCell(model, "A1");
      createChart(model, { type: "bar" }, "chartId", undefined, { figureId: "figId" });
      selectFigure(model, "figId");
      document.body.dispatchEvent(getClipboardEvent(operation, clipboardData));
      await nextTick();
      const clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
      if (clipboard.status !== "ok") {
        throw new Error("Clipboard read failed");
      }
      const clipboardContent = clipboard.content;

      const clipboardPlugin = env.getPlugin(ClipboardPlugin);
      //@ts-ignore
      const clipboardHtmlData = JSON.stringify(clipboardPlugin.getSheetData());
      const clipboardId = clipboardPlugin.getClipboardId();

      expect(clipboardContent).toMatchObject({
        "text/plain": "\t",
        "text/html": `<div data-osheet-clipboard-id='${clipboardId}' data-osheet-clipboard='${xmlEscape(
          clipboardHtmlData
        )}'>\t</div>`,
      });
    }
  );

  test.each<"cut" | "copy">(["copy", "cut"])(
    "%s an image pushes it in the clipboard as attachment",
    async (operation) => {
      selectCell(model, "A1");
      createImage(model, { figureId: "imageId" });
      selectFigure(model, "imageId");
      document.body.dispatchEvent(getClipboardEvent(operation, clipboardData));
      await nextTick();
      // copying to the clipboard might take more than one tick
      let clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
      while (clipboard.status === "ok" && Object.keys(clipboard.content).length === 0) {
        await nextTick();
        clipboard = await getOwlPlugin(NavigatorClipboardPlugin).read!();
      }
      if (clipboard.status !== "ok") {
        throw new Error("Clipboard read failed");
      }
      const clipboardContent = clipboard.content;

      const clipboardPlugin = env.getPlugin(ClipboardPlugin);
      //@ts-ignore
      const clipboardHtmlData = JSON.stringify(clipboardPlugin.getSheetData());
      const clipboardId = clipboardPlugin.getClipboardId();
      //@ts-ignore
      const imgData = (await clipboardPlugin.readFileAsDataURL(
        new Blob([], { type: "image/png" })
      )) as string;

      expect(clipboardContent).toMatchObject({
        "text/plain": "\t",
        "text/html": `<div data-osheet-clipboard-id='${clipboardId}' data-osheet-clipboard='${xmlEscape(
          clipboardHtmlData
        )}'><img src="${xmlEscape(imgData)}" /></div>`,
        "image/png": expect.any(Blob),
      });
    }
  );

  test("Paste an image from the clipboard uploads it on the server and adds it to the sheet", async () => {
    mockJsDomForImageProvider();
    const image = new File(["image"], "image.png", { type: "image/png" });
    clipboardData.setData("image/png", image);
    selectCell(model, "A1");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();
    const figures = model.getters.getFigures(sheetId);
    expect(figures).toHaveLength(1);

    expect(model.getters.getFigure(sheetId, figures[0].id)).toMatchObject({});
  });

  test("Pasting an OS clipboard with both text and image will only paste the text", async () => {
    const image = new File(["image"], "image.png", { type: "image/png" });
    clipboardData.setData("image/png", image);
    clipboardData.setData(ClipboardMIMEType.PlainText, "Hi !");
    selectCell(model, "A1");
    document.body.dispatchEvent(getClipboardEvent("paste", clipboardData));
    await nextTick();

    expect(getCellContent(model, "A1")).toEqual("Hi !");
    expect(model.getters.getFigures(sheetId)).toHaveLength(0);
  });
});

describe("Header grouping shortcuts", () => {
  let sheetId: string;

  beforeEach(async () => {
    ({ model, fixture } = await mountSpreadsheet());
    sheetId = model.getters.getActiveSheetId();
  });

  describe.each(["COL", "ROW"] as const)("With selected header", (dimension) => {
    test("ALT+SHIFT+ARROWRIGHT: group selected header", async () => {
      selectHeader(model, dimension, 1, "overrideSelection");
      await keyDown({ key: "ArrowRight", altKey: true, shiftKey: true });
      expect(model.getters.getHeaderGroups(sheetId, dimension)).toMatchObject([
        { start: 1, end: 1 },
      ]);
    });

    test("ALT+SHIFT+ARROWLEFT: ungroup selected header", async () => {
      groupHeaders(model, dimension, 1, 1);
      selectHeader(model, dimension, 1, "overrideSelection");
      await keyDown({ key: "ArrowLeft", altKey: true, shiftKey: true });
      expect(model.getters.getHeaderGroups(sheetId, dimension)).toMatchObject([]);
    });

    test("ALT+SHIFT+ARROWUP: fold selected header", async () => {
      groupHeaders(model, dimension, 1, 1);
      selectHeader(model, dimension, 1, "overrideSelection");
      await keyDown({ key: "ArrowUp", altKey: true, shiftKey: true });
      expect(model.getters.isGroupFolded(sheetId, dimension, 1, 1)).toBe(true);
    });

    test("ALT+SHIFT+ARROWDOWN: unfold selected header", async () => {
      groupHeaders(model, dimension, 1, 1);
      foldHeaderGroup(model, dimension, 1, 1);
      selectHeader(model, dimension, 1, "overrideSelection");
      await keyDown({ key: "ArrowDown", altKey: true, shiftKey: true });
      expect(model.getters.isGroupFolded(sheetId, dimension, 1, 1)).toBe(false);
    });
  });

  describe("With selected zone ", () => {
    test("ALT+SHIFT+ARROWRIGHT: open group context menu", async () => {
      setSelection(model, ["A1:B2"]);
      await keyDown({ key: "ArrowRight", altKey: true, shiftKey: true });
      await nextTick();
      expect(fixture.querySelectorAll(".o-menu")).toHaveLength(1);
      expect(fixture.querySelector('.o-menu-item[data-name="group_columns"]')).toBeTruthy();
      expect(fixture.querySelector('.o-menu-item[data-name="group_rows"]')).toBeTruthy();
    });

    test("ALT+SHIFT+ARROWLEFT: open ungroup context menu", async () => {
      setSelection(model, ["A1:B2"]);
      groupHeaders(model, "COL", 1, 2);
      groupHeaders(model, "ROW", 1, 2);
      await keyDown({ key: "ArrowLeft", altKey: true, shiftKey: true });
      await nextTick();
      expect(fixture.querySelectorAll(".o-menu")).toHaveLength(1);
      expect(fixture.querySelector('.o-menu-item[data-name="ungroup_columns"]')).toBeTruthy();
      expect(fixture.querySelector('.o-menu-item[data-name="ungroup_rows"]')).toBeTruthy();
    });

    test("ALT+SHIFT+ARROWUP: fold column and row groups", async () => {
      setSelection(model, ["A1:B2"]);
      groupHeaders(model, "COL", 1, 2);
      groupHeaders(model, "ROW", 1, 2);
      await keyDown({ key: "ArrowUp", altKey: true, shiftKey: true });
      expect(model.getters.isGroupFolded(sheetId, "COL", 1, 2)).toBe(true);
      expect(model.getters.isGroupFolded(sheetId, "ROW", 1, 2)).toBe(true);
    });

    test("ALT+SHIFT+ARROWDOWN: unfold column and row groups", async () => {
      setSelection(model, ["A1:B2"]);
      groupHeaders(model, "COL", 1, 2);
      groupHeaders(model, "ROW", 1, 2);
      foldHeaderGroup(model, "COL", 1, 2);
      foldHeaderGroup(model, "ROW", 1, 2);
      await keyDown({ key: "ArrowDown", altKey: true, shiftKey: true });
      expect(model.getters.isGroupFolded(sheetId, "COL", 1, 2)).toBe(false);
      expect(model.getters.isGroupFolded(sheetId, "ROW", 1, 2)).toBe(false);
    });
  });

  describe("With the whole sheet selected", () => {
    beforeEach(() => {
      const sheetSize = model.getters.getSheetZone(sheetId);
      setSelection(model, [zoneToXc(sheetSize)]);
    });

    test("ALT+SHIFT+ARROWUP: fold all groups", async () => {
      groupHeaders(model, "COL", 1, 2);
      groupHeaders(model, "ROW", 1, 2);

      await keyDown({ key: "ArrowUp", altKey: true, shiftKey: true });
      expect(model.getters.isGroupFolded(sheetId, "COL", 1, 2)).toBe(true);
      expect(model.getters.isGroupFolded(sheetId, "ROW", 1, 2)).toBe(true);
    });

    test("ALT+SHIFT+ARROWDOWN: unfold all groups", async () => {
      groupHeaders(model, "COL", 1, 2);
      groupHeaders(model, "ROW", 1, 2);
      foldHeaderGroup(model, "COL", 1, 2);
      foldHeaderGroup(model, "ROW", 1, 2);

      await keyDown({ key: "ArrowDown", altKey: true, shiftKey: true });
      expect(model.getters.isGroupFolded(sheetId, "COL", 1, 2)).toBe(false);
      expect(model.getters.isGroupFolded(sheetId, "ROW", 1, 2)).toBe(false);
    });
  });
});

describe("Can select de-select zones", () => {
  beforeEach(async () => {
    ({ model, fixture, env, getPlugin, viewPlugin } = await mountSpreadsheet());
  });
  test("Can select a zone", async () => {
    await gridMouseEvent(env, "pointerdown", "A1");
    await gridMouseEvent(env, "pointermove", "C3");
    await gridMouseEvent(env, "pointerup", "C3");
    expect(model.getters.getSelectedZones()).toEqual([toZone("A1:C3")]);
  });

  test("Can de-select cell from selection", async () => {
    await gridMouseEvent(env, "pointerdown", "A1");
    await gridMouseEvent(env, "pointermove", "C3");
    await gridMouseEvent(env, "pointerup", "C3");
    expect(model.getters.getSelectedZones()).toEqual([{ left: 0, right: 2, top: 0, bottom: 2 }]);

    await gridMouseEvent(env, "pointerdown", "B2", { ctrlKey: true });
    await gridMouseEvent(env, "pointerup", "B2", { ctrlKey: true });
    expect(model.getters.getSelectedZones()).toEqual([
      toZone("A3:C3"),
      toZone("C2"),
      toZone("A2"),
      toZone("A1:C1"),
    ]);
  });

  test("Can select a zone and de-select a overlap zone", async () => {
    await gridMouseEvent(env, "pointerdown", "A1");
    await gridMouseEvent(env, "pointermove", "D4");
    await gridMouseEvent(env, "pointerup", "D4");
    expect(model.getters.getSelectedZones()).toEqual([{ left: 0, right: 3, top: 0, bottom: 3 }]);

    await gridMouseEvent(env, "pointerdown", "B2", { ctrlKey: true });
    await gridMouseEvent(env, "pointermove", "C3", { ctrlKey: true });
    await gridMouseEvent(env, "pointerup", "C3", { ctrlKey: true });
    expect(model.getters.getSelectedZones()).toEqual([
      toZone("A4:D4"),
      toZone("D2:D3"),
      toZone("A2:A3"),
      toZone("A1:D1"),
    ]);
  });

  test("Selecting a zone from the bottom-right to top left leaves the anchor in the bottom-right", async () => {
    await gridMouseEvent(env, "pointerdown", "B2");
    await gridMouseEvent(env, "pointermove", "A1");
    await gridMouseEvent(env, "pointerup", "A1");

    expect(model.getters.getSelectedZones()).toEqual([toZone("A1:B2")]);
    expect(model.getters.getActivePosition()).toMatchObject({ col: 1, row: 1 });
  });
});

test("Can pinch to zoom in", async () => {
  ({ model, fixture, env, getPlugin, viewPlugin } = await mountSpreadsheet());

  const grid = fixture.querySelector(".o-grid-overlay")!;
  const moveDistance = 30;

  // first we have to move the pointer enough to trigger the pinch zoom which
  // required to move the pointers form at least 30 px apart
  const startDelta = Math.ceil(Math.sqrt(30 ** 2 / 2));

  const secondPointerStartX = 100 + startDelta;
  const secondPointerStartY = 100 + startDelta;

  triggerPointerEvent(grid, "pointerdown", 100, 100, { pointerId: 1, bubbles: true });
  triggerPointerEvent(grid, "pointerdown", 100, 100, { pointerId: 2, bubbles: true });
  triggerPointerEvent(grid, "pointermove", secondPointerStartX, secondPointerStartY, {
    pointerId: 2,
    bubbles: true,
  });

  // zoom in 30 px of distance
  triggerPointerEvent(
    grid,
    "pointermove",
    secondPointerStartX + moveDistance,
    secondPointerStartY + moveDistance,
    {
      pointerId: 2,
      bubbles: true,
    }
  );

  await nextTick();
  expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBeCloseTo(1.54);

  // go back to initial
  triggerPointerEvent(grid, "pointermove", secondPointerStartX, secondPointerStartY, {
    pointerId: 2,
    bubbles: true,
  });
  await nextTick();
  expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBeCloseTo(1);

  // // pinch to zoom out - closer pointers
  triggerPointerEvent(grid, "pointermove", 110, 110, {
    pointerId: 1,
    bubbles: true,
  });
  await nextTick();
  expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBeCloseTo(0.74);

  // go back to initial
  triggerPointerEvent(grid, "pointermove", 100, 100, {
    pointerId: 1,
    bubbles: true,
  });
  expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBeCloseTo(1);
});

test("pinch to zoom stops on pointerup", async () => {
  ({ model, fixture, env, getPlugin, viewPlugin } = await mountSpreadsheet());

  const grid = fixture.querySelector(".o-grid-overlay")!;
  const moveDistance = 30;

  // first we have to move the pointer enough to trigger the pinch zoom which
  // required to move the pointers form at least 30 px apart
  const startDelta = Math.ceil(Math.sqrt(30 ** 2 / 2));

  const secondPointerStartX = 100 + startDelta;
  const secondPointerStartY = 100 + startDelta;

  triggerPointerEvent(grid, "pointerdown", 100, 100, { pointerId: 1, bubbles: true });
  triggerPointerEvent(grid, "pointerdown", 100, 100, { pointerId: 2, bubbles: true });
  triggerPointerEvent(grid, "pointermove", secondPointerStartX, secondPointerStartY, {
    pointerId: 2,
    bubbles: true,
  });

  triggerPointerEvent(
    grid,
    "pointermove",
    secondPointerStartX + moveDistance,
    secondPointerStartY + moveDistance,
    {
      pointerId: 2,
      bubbles: true,
    }
  );

  await nextTick();
  expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBeCloseTo(1.54);

  triggerPointerEvent(window, "pointerup", secondPointerStartX, secondPointerStartY, {
    pointerId: 2,
    bubbles: true,
  });
  await nextTick();
  // go back to initial
  triggerPointerEvent(grid, "pointermove", secondPointerStartX, secondPointerStartY, {
    pointerId: 2,
    bubbles: true,
  });
  await nextTick();
  expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBeCloseTo(1.54);
});

test("Cannot pinch to zoom with right-click", async () => {
  ({ model, fixture, env, getPlugin, viewPlugin } = await mountSpreadsheet());
  const grid = fixture.querySelector(".o-grid-overlay")!;

  // first we have to move the pointer enough to trigger the pinch zoom which
  // required to move the pointers form at least 30 px apart
  const startDelta = Math.ceil(Math.sqrt(30 ** 2 / 2));

  const secondPointerStartX = 100 + startDelta;
  const secondPointerStartY = 100 + startDelta;

  triggerPointerEvent(grid, "pointerdown", 100, 100, { pointerId: 1, bubbles: true, button: 1 });
  triggerPointerEvent(grid, "pointerdown", 100, 100, { pointerId: 2, bubbles: true, button: 1 });
  triggerPointerEvent(grid, "pointermove", secondPointerStartX, secondPointerStartY, {
    pointerId: 2,
    bubbles: true,
    button: 1,
  });
  expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1);
  triggerPointerEvent(grid, "pointermove", secondPointerStartX + 100, secondPointerStartY + 100, {
    pointerId: 2,
    bubbles: true,
    button: 1,
  });
  expect(env.getPlugin(ZoomPlugin).zoomLevel()).toBe(1);
});

describe("Grid canvas", () => {
  beforeEach(async () => {
    ({ model, fixture, env, getPlugin, viewPlugin } = await mountSpreadsheet(
      { model: new Model() },
      { useRealRender: true }
    ));
  });

  function setVisibilityState(visibilityState: DocumentVisibilityState) {
    Object.defineProperty(document, "visibilityState", {
      value: visibilityState,
      configurable: true,
    });
    registerCleanup(() => {
      delete (document as any).visibilityState;
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  test("the grid is drawn again when the tab becomes visible", async () => {
    const drawSpy = jest.spyOn(env.getPlugin(RendererPlugin), "draw");
    setVisibilityState("visible");
    await nextTick();
    expect(drawSpy).toHaveBeenCalled();
  });

  test("the grid is not drawn when the tab becomes hidden", async () => {
    const drawSpy = jest.spyOn(env.getPlugin(RendererPlugin), "draw");
    setVisibilityState("hidden");
    await nextTick();
    expect(drawSpy).not.toHaveBeenCalled();
  });

  test("the grid is drawn again when the canvas context is restored", async () => {
    const drawSpy = jest.spyOn(env.getPlugin(RendererPlugin), "draw");
    const canvas = fixture.querySelector(".os-canvas-background canvas")!;
    canvas.dispatchEvent(new Event("contextrestored"));
    await nextTick();
    expect(drawSpy).toHaveBeenCalled();
  });

  test("the grid is drawn again after having been drawn with an empty size", async () => {
    const drawSpy = jest.spyOn(env.getPlugin(RendererPlugin), "draw");
    viewPlugin.resizeSheetView({ width: 0, height: 0, gridOffsetX: 0, gridOffsetY: 0 });
    await nextTick();
    expect(drawSpy).not.toHaveBeenCalled(); // there's nothing to draw on an empty canvas

    viewPlugin.resizeSheetView({ width: 100, height: 200, gridOffsetX: 0, gridOffsetY: 0 });
    await nextTick();
    expect(drawSpy).toHaveBeenCalled();
  });

  test("the grid is drawn again when the zoom changes", async () => {
    const drawSpy = jest.spyOn(env.getPlugin(RendererPlugin), "draw");
    setZoom(env, 2);
    await nextTick();
    expect(drawSpy).toHaveBeenCalled();
  });

  test("the grid is drawn again when the viewport is scrolled", async () => {
    const drawSpy = jest.spyOn(env.getPlugin(RendererPlugin), "draw");
    setViewportOffset(env, 0, DEFAULT_CELL_HEIGHT);
    await nextTick();
    expect(drawSpy).toHaveBeenCalled();
  });

  test("the grid is drawn again when the sheet view is resized", async () => {
    const drawSpy = jest.spyOn(env.getPlugin(RendererPlugin), "draw");
    viewPlugin.resizeSheetView({ width: 500, height: 400, gridOffsetX: 0, gridOffsetY: 0 });
    await nextTick();
    expect(drawSpy).toHaveBeenCalled();
  });

  test("the grid is only drawn once the DOM is up to date with the change", async () => {
    const drawSpy = jest.spyOn(env.getPlugin(RendererPlugin), "draw");
    setCellContent(model, "A1", "hello");

    // the reactive effects have run, but the DOM is not patched yet: drawing now could paint on a
    // canvas that the pending patch is about to remove
    await Promise.resolve();
    await Promise.resolve();
    expect(drawSpy).not.toHaveBeenCalled();

    await nextTick();
    expect(drawSpy).toHaveBeenCalled();
  });
});
