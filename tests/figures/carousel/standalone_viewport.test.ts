import { PluginInstance, usePlugin } from "@odoo/owl";
import { Model, UID } from "../../../src";
import { useSpreadsheetEnv } from "../../../src/components/os_component";
import { StandaloneViewport } from "../../../src/components/standalone_viewport/standalone_viewport";
import {
  DEFAULT_CELL_HEIGHT,
  SCROLLBAR_WIDTH,
  TABLE_HOVER_BACKGROUND_COLOR,
  WHEEL_GESTURE_MOVE_THRESHOLD,
  WHEEL_GESTURE_TIMEOUT,
} from "../../../src/constants";
import { buildSheetLink, range } from "../../../src/helpers/misc";
import { zoneToXc } from "../../../src/helpers/zones";
import { CellHoverOverlayPlugin } from "../../../src/owl_plugins/cell_hover_overlay_owl_plugin";
import { DevicePixelRatioPlugin } from "../../../src/owl_plugins/device_pixel_ratio_owl_plugin";
import { FormulaFingerprintPlugin } from "../../../src/owl_plugins/formula_fingerprints_plugin";
import { GridRenderer } from "../../../src/owl_plugins/grid_renderer_plugin";
import { HoveredIconPlugin } from "../../../src/owl_plugins/hovered_icon_plugin";
import { RendererPlugin } from "../../../src/owl_plugins/renderer_plugin";
import { ViewportsPlugin } from "../../../src/owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../../src/owl_plugins/zoom_plugin";
import { PropsOf } from "../../../src/types/props_of";
import { SpreadsheetActionEnv } from "../../../src/types/spreadsheet_env";
import {
  addDataValidation,
  clickAndDrag,
  clickCell,
  clickGridIcon,
  createCarouselWithDataView,
  createSheet,
  deleteFigure,
  deleteRows,
  freezeColumns,
  freezeRows,
  getCellContent,
  hideColumns,
  hoverCell,
  hoverGridIcon,
  resizeRows,
  selectCell,
  setCellContent,
  setFormatting,
  simulateClick,
  triggerWheelEvent,
  updateCarousel,
} from "../../test_helpers";
import {
  mountComponent,
  mountSpreadsheet,
  nextTick,
  setGrid,
  toCellPosition,
  toRangeData,
  useJestFakeTimers,
} from "../../test_helpers/helpers";
import { extendMockGetBoundingClientRect } from "../../test_helpers/mock_helpers";
import { OwlPluginSpy, spyPluginCreation } from "../../test_helpers/owl_plugins_helpers";

let model: Model;
let gridRenderers: OwlPluginSpy<typeof GridRenderer>;

let subActionEnv: SpreadsheetActionEnv;

function getLastRenderedBoxes() {
  const gridRenderer = gridRenderers.getPlugins().at(-1) as GridRenderer;
  return [...gridRenderer["lastRenderBoxes"].values()];
}

beforeEach(() => {
  model = new Model();
  createSheet(model, { sheetId: "sh2", name: "Sheet2" });
  gridRenderers = spyPluginCreation(GridRenderer);
});

afterEach(() => {
  jest.restoreAllMocks();
});

type MountViewportArgs = Omit<Partial<PropsOf<StandaloneViewport>>, "range"> & { sheetId?: UID };

async function mountViewport(zone: string, args: MountViewportArgs = {}) {
  const sheetId = args.sheetId || model.getters.getSheetIds()[0];
  const range = model.getters.getRangeFromSheetXC(sheetId, zone);
  const size = args.size || { width: 1000, height: 1000 };
  const returnValue = await mountComponent(StandaloneViewport, {
    model,
    props: { ...args, range, size },
    callbackInComponentSetup: function (this: StandaloneViewport) {
      this.spEnv = useSpreadsheetEnv();
      subActionEnv = this.spEnv;
    },
  });
  await nextTick();
  return returnValue;
}

describe("Standalone viewport", () => {
  test("Can use a standalone viewport to display a range", async () => {
    setGrid(model, { A1: "Hello", A2: "World" });
    await mountViewport("A1:A2");

    expect(getLastRenderedBoxes().map((box) => box.content?.textLines.join())).toEqual([
      "Hello",
      "World",
    ]);
  });

  test("Can use a standalone viewport to display a range of another sheet", async () => {
    setGrid(model, { A1: "Hello", A2: "World" }, "sh2");
    await mountViewport("A1:A2", { sheetId: "sh2" });

    expect(getLastRenderedBoxes().map((box) => box.content?.textLines.join())).toEqual([
      "Hello",
      "World",
    ]);
  });

  test("Cells are rendered to fill the viewport vertically", async () => {
    setGrid(model, { A1: "Hello", B1: "World" });
    await mountViewport("A1:B1");

    expect(getLastRenderedBoxes()).toMatchObject([
      { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 500, x: 0, y: 0 },
      { id: "B1", height: DEFAULT_CELL_HEIGHT, width: 500, x: 500, y: 0 },
    ]);
  });

  test("Default column size depends on max col width", async () => {
    setGrid(model, { A1: "Hello", B1: "ThisIsALongText" });
    await mountViewport("A1:B1");

    expect(getLastRenderedBoxes()).toMatchObject([
      { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 321, x: 0, y: 0 },
      { id: "B1", height: DEFAULT_CELL_HEIGHT, width: 679, x: 321, y: 0 },
    ]);

    setCellContent(model, "A1", "ThisIsALongText");
    await nextTick();

    expect(getLastRenderedBoxes()).toMatchObject([
      { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 500, x: 0, y: 0 },
      { id: "B1", height: DEFAULT_CELL_HEIGHT, width: 500, x: 500, y: 0 },
    ]);
  });

  test("Default column size is correct with empty cells", async () => {
    setFormatting(model, "A1:B2", { fillColor: "#ccaacc" });
    await mountViewport("A1:B2");

    expect(getLastRenderedBoxes()).toMatchObject([
      { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 500, x: 0, y: 0 },
      { id: "B1", height: DEFAULT_CELL_HEIGHT, width: 500, x: 500, y: 0 },
      { id: "A2", height: DEFAULT_CELL_HEIGHT, width: 500, x: 0, y: DEFAULT_CELL_HEIGHT },
      { id: "B2", height: DEFAULT_CELL_HEIGHT, width: 500, x: 500, y: DEFAULT_CELL_HEIGHT },
    ]);
  });

  test("Can use custom column weight", async () => {
    setGrid(model, { A1: "Hello", B1: "Hello" });
    await mountViewport("A1:B1", { columnWeights: [1, 3] });

    expect(getLastRenderedBoxes()).toMatchObject([
      { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 0, y: 0 },
      { id: "B1", height: DEFAULT_CELL_HEIGHT, width: 750, x: 250, y: 0 },
    ]);
  });

  test("Hidden columns are taken into account", async () => {
    setGrid(model, { A1: "Hello", B1: "Hello", C1: "Hello", D1: "Hello" });
    await mountViewport("A1:D1");

    expect(getLastRenderedBoxes()).toMatchObject([
      { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 0, y: 0 },
      { id: "B1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 250, y: 0 },
      { id: "C1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 500, y: 0 },
      { id: "D1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 750, y: 0 },
    ]);

    hideColumns(model, ["B", "C"]);
    await nextTick();

    expect(getLastRenderedBoxes()).toMatchObject([
      { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 500, x: 0, y: 0 },
      { id: "D1", height: DEFAULT_CELL_HEIGHT, width: 500, x: 500, y: 0 },
    ]);
  });

  test("Standalone viewport has no scrollbar if not needed", async () => {
    setGrid(model, { A1: "Hello", A2: "World" });
    await mountViewport("A1:A2");

    expect(".o-scrollbar").toHaveCount(0);
  });

  test("Columns fill the whole width when no scrollbar is needed", async () => {
    setGrid(model, { A1: "Hello", B1: "World" });
    // smaller than the default sheet view size, so the viewport is only sized by the component
    await mountViewport("A1:B1", { size: { width: 1000, height: 100 } });

    expect(".o-scrollbar").toHaveCount(0);
    expect(getLastRenderedBoxes()).toMatchObject([
      { id: "A1", width: 500, x: 0 },
      { id: "B1", width: 500, x: 500 },
    ]);
  });

  test("Columns leave room for the scrollbar when it appears", async () => {
    setGrid(model, { A1: "Hello", A2: "World", A3: "!" });
    await mountViewport("A1:A3", { size: { width: 1000, height: DEFAULT_CELL_HEIGHT * 3 } });

    expect(".o-scrollbar").toHaveCount(0);
    expect(getLastRenderedBoxes()[0]).toMatchObject({ id: "A1", width: 1000 });

    resizeRows(model, [0], 100);
    await nextTick();

    expect(".o-scrollbar").toHaveCount(1);
    expect(getLastRenderedBoxes()[0]).toMatchObject({ id: "A1", width: 1000 - SCROLLBAR_WIDTH });
  });

  test("Standalone viewport have a functional scrollbar if too small", async () => {
    setGrid(model, { A1: "Hello", A2: "World", A3: "!" });
    await mountViewport("A1:A3", { size: { width: 1000, height: 30 } });
    const viewPlugin = subActionEnv.getPlugin(ViewportsPlugin);

    expect(".o-scrollbar").toHaveCount(1);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(0);

    // Wheel event on viewport
    triggerWheelEvent(".o-standalone-viewport", { deltaY: 10 });
    await nextTick();
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(10);

    // Scroll event on scrollbar
    const scrollBar = document.querySelector<HTMLElement>(".o-scrollbar")!;
    scrollBar.scrollTop = 20;
    scrollBar.dispatchEvent(new Event("scroll"));
    await nextTick();
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(20);
  });

  test("Scrollbar is re-synced after the browser resets its scroll", async () => {
    setGrid(model, { A1: "Hello", A2: "World", A3: "!" });
    await mountViewport("A1:A3", { size: { width: 1000, height: 30 } });
    triggerWheelEvent(".o-standalone-viewport", { deltaY: 20 });
    await nextTick();
    const scrollBar = document.querySelector<HTMLElement>(".o-scrollbar")!;
    expect(scrollBar.scrollTop).toBe(20);

    // The browser resets the scroll without scroll event when the element is moved in the DOM
    scrollBar.scrollTop = 0;
    // Trigger a re-render that doesn't change the scroll offset
    setCellContent(model, "A1", "Hi");
    await nextTick();
    expect(scrollBar.scrollTop).toBe(20);
  });

  test("Standalone viewport scrollbar works with frozen rows", async () => {
    const cellHeight = DEFAULT_CELL_HEIGHT;
    setGrid(model, { A1: "=RANDARRAY(10,1)" });
    freezeRows(model, 2);
    await mountViewport("A2:A10", { size: { width: 1000, height: cellHeight * 5 } });
    const viewPlugin = subActionEnv.getPlugin(ViewportsPlugin);

    expect(".o-scrollbar").toHaveCount(1);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(0);
    expect(getLastRenderedBoxes().map((box) => box.id)).toEqual(["A2", "A3", "A4", "A5", "A6"]);

    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight * 2 });
    await nextTick();
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(cellHeight * 2);
    expect(getLastRenderedBoxes().map((box) => box.id)).toEqual(["A2", "A5", "A6", "A7", "A8"]);
  });

  test("Scrollbar is displayed if the main viewport is smaller than the container but there is frozen rows", async () => {
    const cellHeight = DEFAULT_CELL_HEIGHT;
    setGrid(model, { A1: "=RANDARRAY(10,1)" });
    freezeRows(model, 4);
    await mountViewport("A2:A10", { size: { width: 1000, height: cellHeight * 8 } });
    const viewPlugin = subActionEnv.getPlugin(ViewportsPlugin);

    expect(viewPlugin.mainViewportCoordinates.y).toBe(cellHeight * 3); // Three frozen rows in A2:A10
    expect(viewPlugin.mainViewportRect.height).toBe(cellHeight * 6); // 6 non-frozen rows in A2:A10
    expect(".o-scrollbar").toHaveCount(1);
  });

  test("Standalone viewport does not scroll to follow the selection", async () => {
    setGrid(model, { A1: "Hello", A2: "World", A3: "!" });
    await mountViewport("A1:A3", { size: { width: 1000, height: 30 } });
    const viewPlugin = subActionEnv.getPlugin(ViewportsPlugin);
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(0);

    selectCell(model, "A3");
    await nextTick();
    expect(viewPlugin.activeSheetScrollInfo.scrollY).toBe(0);
  });

  test("Double clicking on a cell selects the cell", async () => {
    setGrid(model, { A1: "Hello", A2: "World" }, "sh2");
    await mountViewport("A1:A2", { sheetId: "sh2" });

    expect(model.getters.getActiveSheetId()).not.toEqual("sh2");
    expect(zoneToXc(model.getters.getSelectedZone())).toEqual("A1");
    await clickCell(subActionEnv, "A2", {}, { doubleClick: true });
    expect(model.getters.getActiveSheetId()).toEqual("sh2");
    expect(zoneToXc(model.getters.getSelectedZone())).toEqual("A2");
  });

  test("Can hover and click on an icon inside a standalone viewport", async () => {
    setGrid(model, { A1: "FALSE" }, "sh2");
    addDataValidation(model, "A1:A2", "id", { type: "isBoolean", values: [] }, "blocking", "sh2");

    await mountViewport("A1:A2", { sheetId: "sh2" });
    const iconPlugin = subActionEnv.getPlugin(HoveredIconPlugin);
    expect(iconPlugin.hoveredIcon()).toBeUndefined();

    await hoverGridIcon(subActionEnv, "A1");
    expect(iconPlugin.hoveredIcon()).toMatchObject({
      position: { sheetId: "sh2", col: 0, row: 0 },
    });

    await clickGridIcon(subActionEnv, "A1");
    expect(getCellContent(model, "A1", "sh2")).toEqual("TRUE");
  });

  test("Can use clickable cells inside standalone viewport", async () => {
    createSheet(model, { sheetId: "sh3" });
    setCellContent(model, "A1", `[label](${buildSheetLink("sh3")})`, "sh2");
    model.updateMode("dashboard");

    await mountViewport("A1", { sheetId: "sh2" });
    expect(".o-dashboard-clickable-cell").toHaveCount(1);

    await simulateClick(".o-dashboard-clickable-cell");
    expect(model.getters.getActiveSheetId()).toEqual("sh3");
  });

  test("Can use cell popover in standalone viewport", async () => {
    jest.useFakeTimers();
    setCellContent(model, "A1", "=0/0", "sh2");

    await mountViewport("A1", { sheetId: "sh2" });
    expect(".o-popover").toHaveCount(0);

    await hoverCell(subActionEnv, "A1", 500);
    expect(".o-popover").toHaveCount(1);
    expect(".o-popover").toHaveText("ErrorThe divisor must be different from zero.");
    jest.useRealTimers();
  });

  test("Trying to display a that does not exist in every sheet", async () => {
    const firstSheetId = model.getters.getActiveSheetId();

    deleteRows(model, range(0, 50), "sh2");
    await mountViewport("Z100", { sheetId: firstSheetId });
    expect(1).toBe(1);
  });

  test("Can use a standalone viewport with a zoomed sheet", async () => {
    const sheetId = model.getters.getActiveSheetId();
    setGrid(model, { A1: "Hello", B1: "Hello" });
    createCarouselWithDataView(model, toRangeData(sheetId, "A1:B1"), "carouselId", sheetId, {
      size: { width: 1048, height: 1061 }, // Add some padding so the carousel content is exactly 1000x1000
    });
    const originalSetup = StandaloneViewport.prototype["setup"];
    let subZoomPlugin!: PluginInstance<typeof ZoomPlugin>;
    const spy = jest
      .spyOn(StandaloneViewport.prototype, "setup")
      .mockImplementation(function (this: StandaloneViewport) {
        originalSetup.call(this);
        subActionEnv = this.spEnv;
        this.spEnv = useSpreadsheetEnv();
        subZoomPlugin = usePlugin(ZoomPlugin);
      });
    const { env } = await mountSpreadsheet({ model });

    const mainZoomPlugin = env.getPlugin(ZoomPlugin);
    const standaloneViewportPlugin = subActionEnv.getPlugin(ViewportsPlugin);

    mainZoomPlugin.setZoom(2);
    await nextTick();
    expect(subZoomPlugin.zoomLevel()).toEqual(2);
    expect(standaloneViewportPlugin.sheetViewDimension).toEqual({ width: 1000, height: 1000 });

    mainZoomPlugin.setZoom(0.5);
    await nextTick();
    expect(subZoomPlugin.zoomLevel()).toEqual(0.5);
    expect(standaloneViewportPlugin.sheetViewDimension).toEqual({ width: 1000, height: 1000 });
    spy.mockRestore();
  });

  test("Row is highlighted when hovering a cell", async () => {
    jest.useFakeTimers();
    setGrid(model, { A1: "Hello", B1: "World", C1: "!" }, "sh2");

    await mountViewport("A1:C3", { sheetId: "sh2" });
    const overlayPlugin = subActionEnv.getPlugin(CellHoverOverlayPlugin);
    expect(overlayPlugin.overlayColors().get(toCellPosition("sh2", "A1"))).toBeUndefined();

    await hoverCell(subActionEnv, "A1", 500);
    const color = TABLE_HOVER_BACKGROUND_COLOR;

    expect(overlayPlugin.overlayColors().get(toCellPosition("sh2", "A1"))).toEqual(color);
    expect(overlayPlugin.overlayColors().get(toCellPosition("sh2", "B1"))).toEqual(color);
    expect(overlayPlugin.overlayColors().get(toCellPosition("sh2", "C1"))).toEqual(color);
    expect(overlayPlugin.overlayColors().get(toCellPosition("sh2", "A2"))).toBeUndefined();
    expect(overlayPlugin.overlayColors().get(toCellPosition("sh2", "B2"))).toBeUndefined();
    expect(overlayPlugin.overlayColors().get(toCellPosition("sh2", "C2"))).toBeUndefined();
    jest.useRealTimers();
  });

  test("Hovered row is updated under the still pointer when the wheel gesture ends", async () => {
    useJestFakeTimers();
    setGrid(model, { A1: "=SEQUENCE(5)" }, "sh2");
    await mountViewport("A1:A5", { sheetId: "sh2", size: { width: 1000, height: 50 } });
    extendMockGetBoundingClientRect({ "o-grid-overlay": () => ({ width: 1000, height: 50 }) });
    const isHovered = (xc: string) =>
      subActionEnv.getPlugin(CellHoverOverlayPlugin).overlayColors().has(toCellPosition("sh2", xc));

    await hoverCell(subActionEnv, "A1", 0);
    triggerWheelEvent(".o-grid-overlay", { deltaY: DEFAULT_CELL_HEIGHT * 2, clientY: 10 });
    jest.advanceTimersByTime(WHEEL_GESTURE_TIMEOUT - 1);
    await nextTick();
    expect(isHovered("A1")).toBe(true);

    jest.advanceTimersByTime(1);
    await nextTick();
    expect(isHovered("A1")).toBe(false);
    expect(isHovered("A3")).toBe(true);
    jest.useRealTimers();
  });

  test("Hovered row is cleared when the wheel gesture moved the viewport away from the pointer", async () => {
    useJestFakeTimers();
    setGrid(model, { A1: "Hello" }, "sh2");
    await mountViewport("A1", { sheetId: "sh2" });
    let overlayY = 0;
    extendMockGetBoundingClientRect({ "o-grid-overlay": () => ({ y: overlayY, height: 1000 }) });

    await hoverCell(subActionEnv, "A1", 0);
    triggerWheelEvent(".o-grid-overlay", { deltaY: DEFAULT_CELL_HEIGHT, clientX: 50, clientY: 10 });
    await nextTick();
    overlayY = -2000; // simulates the grid scrolling the figure away
    jest.advanceTimersByTime(WHEEL_GESTURE_TIMEOUT);
    await nextTick();
    const overlayColors = subActionEnv.getPlugin(CellHoverOverlayPlugin).overlayColors();
    expect(overlayColors.has(toCellPosition("sh2", "A1"))).toBe(false);
    jest.useRealTimers();
  });

  test("Standalone viewport is drawn again when the formula fingerprints are toggled", async () => {
    setGrid(model, { A1: "=1" });
    await mountViewport("A1:A2");
    const rendererPlugin = subActionEnv.getPlugin(RendererPlugin);

    let drawCount = 0;
    rendererPlugin.register({ renderingLayers: ["Background"], drawLayer: () => drawCount++ });

    const fingerprints = subActionEnv.getPlugin(FormulaFingerprintPlugin);
    fingerprints.enable();
    await nextTick();
    expect(drawCount).toBe(1);

    fingerprints.disable();
    await nextTick();
    expect(drawCount).toBe(2);
  });

  test("Standalone viewport is drawn with the device pixel ratio", async () => {
    const { getPlugin } = await mountViewport("A1:A2");
    const rendererPlugin = getPlugin(RendererPlugin);

    let lastDpr = 0;
    rendererPlugin.register({
      renderingLayers: ["Background"],
      drawLayer: (ctx) => (lastDpr = ctx.dpr),
    });

    setCellContent(model, "A1", "Hello");
    await nextTick();
    expect(lastDpr).toEqual(1);

    subActionEnv.getPlugin(DevicePixelRatioPlugin).devicePixelRatio.set(2);
    setCellContent(model, "A1", "There");
    await nextTick();
    expect(lastDpr).toEqual(2);
  });

  test("Animation is cancelled when the standalone viewport is destroyed", async () => {
    const { app, getPlugin } = await mountViewport("A1:A2");
    jest.spyOn(window, "requestAnimationFrame").mockReturnValue(42);
    const cancelAnimationFrameSpy = jest.spyOn(window, "cancelAnimationFrame");

    getPlugin(RendererPlugin).startAnimation("animation");
    app.destroy();

    expect(cancelAnimationFrameSpy).toHaveBeenCalledWith(42);
  });

  describe("Column resize", () => {
    test("Can increase the size of a column", async () => {
      setGrid(model, { A1: "Hello", B1: "Hello", C1: "Hello", D1: "Hello" });
      const onResizeColumns = jest.fn();
      const { fixture } = await mountViewport("A1:D1", { onResizeColumns, canResizeColumns: true });

      const resizers = fixture.querySelectorAll<HTMLElement>(".o-col-resizer");
      expect(resizers).toHaveLength(3);
      expect([...resizers].map((r) => r.style.left)).toEqual(["250px", "500px", "750px"]);

      await clickAndDrag(resizers[1], { x: 100, y: 0 }, { x: 250, y: 0 }, true);
      expect(onResizeColumns).toHaveBeenLastCalledWith([250, 350, 200, 200]);
    });

    test("When increasing the size of a column, columns on the right shrink relative to their weight", async () => {
      setGrid(model, { A1: "Hello", B1: "Hello", C1: "Hello" });
      const onResizeColumns = jest.fn();
      const { fixture } = await mountViewport("A1:C1", {
        onResizeColumns,
        canResizeColumns: true,
        columnWeights: [250, 500, 250],
      });

      const resizers = fixture.querySelectorAll<HTMLElement>(".o-col-resizer");
      expect(resizers).toHaveLength(2);
      expect([...resizers].map((r) => r.style.left)).toEqual(["250px", "750px"]);

      await clickAndDrag(resizers[0], { x: 100, y: 0 }, { x: 250, y: 0 }, true);
      expect(onResizeColumns).toHaveBeenLastCalledWith([350, 430, 219]);
    });

    test("Can decrease the size of a column", async () => {
      setGrid(model, { A1: "Hello", B1: "Hello", C1: "Hello", D1: "Hello" });
      const onResizeColumns = jest.fn();
      const { fixture } = await mountViewport("A1:D1", { onResizeColumns, canResizeColumns: true });

      const resizers = fixture.querySelectorAll<HTMLElement>(".o-col-resizer");
      expect(resizers).toHaveLength(3);
      expect([...resizers].map((r) => r.style.left)).toEqual(["250px", "500px", "750px"]);

      await clickAndDrag(resizers[0], { x: -150, y: 0 }, { x: 250, y: 0 }, true);
      expect(onResizeColumns).toHaveBeenLastCalledWith([100, 300, 300, 300]);
    });

    test("When decreasing the size of a column, columns on the right grow relative to their weight", async () => {
      setGrid(model, { A1: "Hello", B1: "Hello", C1: "Hello" });
      const onResizeColumns = jest.fn();
      const { fixture } = await mountViewport("A1:C1", {
        onResizeColumns,
        canResizeColumns: true,
        columnWeights: [250, 500, 250],
      });

      const resizers = fixture.querySelectorAll<HTMLElement>(".o-col-resizer");
      expect(resizers).toHaveLength(2);
      expect([...resizers].map((r) => r.style.left)).toEqual(["250px", "750px"]);

      await clickAndDrag(resizers[0], { x: -150, y: 0 }, { x: 250, y: 0 }, true);
      expect(onResizeColumns).toHaveBeenLastCalledWith([100, 600, 300]);
    });

    test("Cannot make the resized column too small", async () => {
      setGrid(model, { A1: "Hello", B1: "Hello", C1: "Hello", D1: "Hello" });
      const onResizeColumns = jest.fn();
      const { fixture } = await mountViewport("A1:D1", { onResizeColumns, canResizeColumns: true });

      const resizers = fixture.querySelectorAll<HTMLElement>(".o-col-resizer");
      await clickAndDrag(resizers[0], { x: -500, y: 0 }, { x: 250, y: 0 }, true);
      expect(onResizeColumns).toHaveBeenLastCalledWith([50, 316, 316, 316]);
    });

    test("Increasing the size of a column cannot make the other columns too small", async () => {
      setGrid(model, { A1: "Hello", B1: "Hello", C1: "Hello", D1: "Hello" });
      const onResizeColumns = jest.fn();
      const { fixture } = await mountViewport("A1:D1", { onResizeColumns, canResizeColumns: true });

      const resizers = fixture.querySelectorAll<HTMLElement>(".o-col-resizer");
      await clickAndDrag(resizers[0], { x: 750, y: 0 }, { x: 250, y: 0 }, true);
      expect(onResizeColumns).toHaveBeenLastCalledWith([850, 50, 50, 50]);
    });

    test("Viewports are updated when updating column weights with a frozen pane present", async () => {
      const sheetId = model.getters.getActiveSheetId();
      setGrid(model, { A1: "Hello", B1: "Hello", C1: "Hello", D1: "Hello" });
      createCarouselWithDataView(model, toRangeData(sheetId, "A1:D1"), "carouselId", sheetId, {
        size: { width: 1048, height: 1053 }, // Add some padding so the carousel content is exactly 1000x1000
      });
      freezeColumns(model, 2);
      await mountSpreadsheet({ model });
      await nextTick();

      expect(getLastRenderedBoxes()).toMatchObject([
        { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 0, y: 0 },
        { id: "B1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 250, y: 0 },
        { id: "C1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 500, y: 0 },
        { id: "D1", height: DEFAULT_CELL_HEIGHT, width: 250, x: 750, y: 0 },
      ]);

      updateCarousel(model, "carouselId", {
        items: [
          {
            type: "carouselDataView",
            rangeData: toRangeData(sheetId, "A1:D1"),
            columnWeights: [300, 300, 200, 200],
          },
        ],
      });
      await nextTick();
      expect(getLastRenderedBoxes()).toMatchObject([
        { id: "A1", height: DEFAULT_CELL_HEIGHT, width: 300, x: 0, y: 0 },
        { id: "B1", height: DEFAULT_CELL_HEIGHT, width: 300, x: 300, y: 0 },
        { id: "C1", height: DEFAULT_CELL_HEIGHT, width: 200, x: 600, y: 0 },
        { id: "D1", height: DEFAULT_CELL_HEIGHT, width: 200, x: 800, y: 0 },
      ]);
    });
  });
});

describe("Wheel gesture ownership between a data view and the grid", () => {
  const cellHeight = DEFAULT_CELL_HEIGHT;
  afterEach(() => jest.useRealTimers());

  // Mounts a spreadsheet with a data view showing 2 of its 20 rows
  async function mountDataViewInGrid() {
    useJestFakeTimers();
    const sheetId = model.getters.getActiveSheetId();
    setGrid(model, { A1: "=SEQUENCE(20)" });
    createCarouselWithDataView(model, toRangeData(sheetId, "A1:A20"), "carouselId", sheetId, {
      size: { width: 1048, height: 61 + cellHeight * 2 }, // the content is exactly 2 rows high
    });
    const viewportsPlugins = spyPluginCreation(ViewportsPlugin);
    const { env } = await mountSpreadsheet({ model });
    const grid = env.getPlugin(ViewportsPlugin);
    const dataView = viewportsPlugins.getPlugins().at(-1)!;
    expect(dataView).not.toBe(grid);
    return (axis: "scrollX" | "scrollY" = "scrollY") => ({
      grid: grid.activeSheetScrollInfo[axis],
      dataView: dataView.activeSheetScrollInfo[axis],
    });
  }

  test("The data view scrolls instead of the grid", async () => {
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight });
    expect(scroll()).toEqual({ grid: 0, dataView: cellHeight });
  });

  test("The grid scrolls when the gesture starts on a data view at its scroll end", async () => {
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight * 100 });
    jest.advanceTimersByTime(WHEEL_GESTURE_TIMEOUT);
    const { dataView } = scroll();

    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight });
    expect(scroll()).toEqual({ grid: cellHeight, dataView });
  });

  test("Scrolling up, the data view scrolls until its top, then the grid", async () => {
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-grid", { deltaY: cellHeight * 2 });
    jest.advanceTimersByTime(WHEEL_GESTURE_TIMEOUT);
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight });
    jest.advanceTimersByTime(WHEEL_GESTURE_TIMEOUT);

    triggerWheelEvent(".o-standalone-viewport", { deltaY: -cellHeight });
    expect(scroll()).toEqual({ grid: cellHeight * 2, dataView: 0 });
    jest.advanceTimersByTime(WHEEL_GESTURE_TIMEOUT);
    triggerWheelEvent(".o-standalone-viewport", { deltaY: -cellHeight });
    expect(scroll()).toEqual({ grid: cellHeight, dataView: 0 });
  });

  test("The grid scrolls horizontally on a data view that cannot", async () => {
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-standalone-viewport", { deltaY: 50, shiftKey: true });
    expect(scroll("scrollX")).toEqual({ grid: 50, dataView: 0 });
  });

  test("The grid scrolls on a data view filled by its frozen rows", async () => {
    freezeRows(model, 4);
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight });
    expect(scroll()).toEqual({ grid: cellHeight, dataView: 0 });
  });

  test("The data view keeps the gesture once at its scroll end", async () => {
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight * 100 });
    jest.advanceTimersByTime(WHEEL_GESTURE_TIMEOUT - 1);
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight });
    expect(scroll().grid).toBe(0);

    jest.advanceTimersByTime(WHEEL_GESTURE_TIMEOUT);
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight });
    expect(scroll().grid).toBe(cellHeight);
  });

  test("The gesture ends when the pointer moves away from where it started", async () => {
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight * 100 });
    triggerWheelEvent(".o-standalone-viewport", {
      deltaY: cellHeight,
      clientX: WHEEL_GESTURE_MOVE_THRESHOLD,
    });
    expect(scroll().grid).toBe(0);

    triggerWheelEvent(".o-standalone-viewport", {
      deltaY: cellHeight,
      clientX: WHEEL_GESTURE_MOVE_THRESHOLD + 1,
    });
    expect(scroll().grid).toBe(cellHeight);
  });

  test("The grid keeps the gesture when a data view comes under the pointer", async () => {
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-grid", { deltaY: cellHeight });
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight });
    expect(scroll()).toEqual({ grid: cellHeight * 2, dataView: 0 });
  });

  test("A data view unmounted during its gesture gives it back to the grid", async () => {
    const scroll = await mountDataViewInGrid();
    triggerWheelEvent(".o-standalone-viewport", { deltaY: cellHeight });
    deleteFigure(model, "carouselId");
    await nextTick();

    triggerWheelEvent(".o-grid", { deltaY: cellHeight });
    expect(scroll().grid).toBe(cellHeight);
  });
});
