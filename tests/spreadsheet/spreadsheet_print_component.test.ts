import { PluginInstance } from "@odoo/owl";
import { createCanvas } from "canvas";
import { Model } from "../../src";
import { SpreadsheetPrint } from "../../src/components/spreadsheet_print/spreadsheet_print";
import { SpreadsheetPrintPlugin } from "../../src/components/spreadsheet_print/spreadsheet_print_owl_plugin";
import { FigureRendererPlugin } from "../../src/components/standalone_grid_canvas/figure_renderer_owl_plugin";
import { DEFAULT_CELL_HEIGHT, DEFAULT_CELL_WIDTH, PRINT_DPR } from "../../src/constants";
import { GridRenderer } from "../../src/owl_plugins/grid_renderer_plugin";
import { OwlPluginGetter } from "../../src/types/spreadsheet_env";
import { MockCanvasRenderingContext2D } from "../setup/canvas.mock";
import { registerCleanup } from "../setup/jest.setup";
import {
  createCarousel,
  createChart,
  createImage,
  createSheet,
  editSelectComponent,
  keyDown,
  setCellContent,
  setSelection,
  simulateClick,
  updateColorScheme,
} from "../test_helpers";
import {
  mountComponent,
  mountSpreadsheet,
  nextTick,
  setGrid,
  toRangeData,
} from "../test_helpers/helpers";
import { OwlPluginSpy, spyPluginCreation } from "../test_helpers/owl_plugins_helpers";
import { getLastZonesRendered } from "../test_helpers/renderer_helpers";

function getPrintIframe() {
  return document.querySelector<HTMLIFrameElement>("iframe.o-print-preview")!;
}

function getPrintPages() {
  return [...getPrintIframe().contentDocument!.body.querySelectorAll(".o-print-page")];
}

function mockIframePrint() {
  const contentWindow = getPrintIframe().contentWindow!;
  const mockPrint = jest.fn();
  contentWindow.print = mockPrint;
  contentWindow.focus = jest.fn(); // Not implemented in jsdom
  return mockPrint;
}

describe("Spreadsheet integration tests", () => {
  test("Can open the print mode with CTRL+P shortcut", async () => {
    await mountSpreadsheet();
    expect(".o-spreadsheet-print").toHaveCount(0);
    await keyDown({ key: "p", ctrlKey: true });
    expect(".o-spreadsheet-print").toHaveCount(1);
  });

  test("Can open the print mode with topbar menu", async () => {
    await mountSpreadsheet();
    expect(".o-spreadsheet-print").toHaveCount(0);
    await simulateClick(".o-topbar-menu[data-id='file']");
    await simulateClick(".o-menu-item[data-name='print']");
    expect(".o-spreadsheet-print").toHaveCount(1);
  });

  test("Can cancel printing", async () => {
    await mountSpreadsheet();
    await keyDown({ key: "p", ctrlKey: true });
    expect(".o-spreadsheet-print").toHaveCount(1);
    const iframePrint = mockIframePrint();

    await simulateClick(".o-print-header button:not(.primary)");
    expect(".o-spreadsheet-print").toHaveCount(0);
    expect(iframePrint).not.toHaveBeenCalled();
  });

  test("Can trigger the browser print dialog", async () => {
    await mountSpreadsheet();
    await keyDown({ key: "p", ctrlKey: true });
    expect(".o-spreadsheet-print").toHaveCount(1);
    const iframePrint = mockIframePrint();

    await simulateClick(".o-print-header button.primary");
    expect(".o-spreadsheet-print").toHaveCount(0);
    expect(iframePrint).toHaveBeenCalledTimes(1);
  });

  test("Printing is always done with a model in light mode", async () => {
    const { model } = await mountSpreadsheet();
    updateColorScheme(model, "dark");
    await nextTick();

    expect(model.getters.isDarkMode()).toBe(true);
    expect(".o-spreadsheet").toHaveStyle({ "color-scheme": "dark" });

    await keyDown({ key: "p", ctrlKey: true });
    expect(".o-spreadsheet-print").toHaveCount(1);
    expect(model.getters.isDarkMode()).toBe(false); // Model in light mode
    expect(".o-spreadsheet").toHaveStyle({ "color-scheme": "dark" }); // UI stays in dark mode

    await simulateClick(".o-print-header button:not(.primary)");
    expect(".o-spreadsheet-print").toHaveCount(0);
    expect(model.getters.isDarkMode()).toBe(true);
    expect(".o-spreadsheet").toHaveStyle({ "color-scheme": "dark" });
  });
});

describe("Spreadsheet print rendering", () => {
  let model: Model;
  let sheetId: string;
  let gridRenderers: OwlPluginSpy<typeof GridRenderer>;
  let getPlugin: OwlPluginGetter;

  beforeEach(async () => {
    model = new Model();
    sheetId = model.getters.getActiveSheetId();
    gridRenderers = spyPluginCreation(GridRenderer);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function mountSpreadsheetPrint() {
    ({ getPlugin } = await mountComponent(SpreadsheetPrint, { model }));
    await nextTick(); // Need to wait a render for the iframe to be loaded/initialized before we draw the pages
  }

  function getPrintPlugin() {
    return getPlugin(SpreadsheetPrintPlugin);
  }

  /** jsdom implements neither `fetch` nor `createImageBitmap`, which are used to load image figures */
  function mockImageLoading() {
    const imageBitmap = { width: 200, height: 200 } as ImageBitmap;
    const fetchSpy = jest.fn(async () => ({ blob: async () => new Blob([]) } as Response));
    Object.assign(globalThis, { fetch: fetchSpy, createImageBitmap: async () => imageBitmap });
    registerCleanup(() => {
      delete globalThis["fetch" as keyof typeof globalThis];
      delete globalThis["createImageBitmap" as keyof typeof globalThis];
    });
    return { fetchSpy, imageBitmap };
  }

  test("Can print change print scaling", async () => {
    setCellContent(model, "A1", "=RANDARRAY(50, 12)");
    await mountSpreadsheetPrint();
    expect(getPrintPlugin().printScale()).toBe("fitToWidth");
    await editSelectComponent(".o-print-scale", "actualSize");
    expect(getPrintPlugin().printScale()).toBe("actualSize");
  });

  test("Printed pages includes the image figures", async () => {
    const { fetchSpy, imageBitmap } = mockImageLoading();
    const drawImageSpy = jest.spyOn(MockCanvasRenderingContext2D.prototype, "drawImage");

    createImage(model, {
      sheetId,
      figureId: "figureId",
      definition: { path: "image/path.png" },
      size: { width: 200, height: 200 },
    });
    await mountSpreadsheetPrint();

    expect(getPrintPages()).toHaveLength(1);
    expect(getLastZonesRendered(gridRenderers)).toEqual([
      { sheetId, left: 0, top: 0, right: 2, bottom: 8 },
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith("image/path.png");
    expect(drawImageSpy).toHaveBeenCalledWith(imageBitmap, 0, 0, 200, 200);

    // re-rendering the pages reuses the already loaded image
    await simulateClick("input[name='showGridLines']");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(drawImageSpy).toHaveBeenCalledWith(imageBitmap, 0, 0, 200, 200);
  });

  test("Printed pages includes the figures", async () => {
    const drawChartSpy = jest
      .spyOn(FigureRendererPlugin.prototype as any, "drawChart")
      .mockImplementation(() => {});

    setCellContent(model, "A1", "Hello");
    await mountSpreadsheetPrint();
    const figure = { figureId: "figureId", col: 0, row: 0, size: { width: 200, height: 200 } };

    expect(getPrintPages()).toHaveLength(1);
    expect(getLastZonesRendered(gridRenderers)).toEqual([
      { sheetId, left: 0, top: 0, right: 0, bottom: 0 },
    ]);
    expect(drawChartSpy).not.toHaveBeenCalled();

    createChart(model, { type: "bar" }, "chartId", undefined, figure);
    await nextTick();

    expect(getPrintPages()).toHaveLength(1);
    expect(getLastZonesRendered(gridRenderers)).toEqual([
      { sheetId, left: 0, top: 0, right: 2, bottom: 8 },
    ]);
    expect(drawChartSpy).toHaveBeenCalled();
  });

  test("Can change the page layout", async () => {
    setCellContent(model, "A1", "=RANDARRAY(100, 1)");
    await mountSpreadsheetPrint();

    expect(".o-print-layout").toHaveText("A4 (210 x 297 mm)");
    expect(getPrintPages()[0]).toHaveStyle({ height: "1122px", width: "793px" });
    expect(getPrintPlugin().pageLayout()).toBe("A4");

    await editSelectComponent(".o-print-layout", "A3");
    expect(".o-print-layout").toHaveText("A3 (297 x 420 mm)");
    expect(getPrintPages()[0]).toHaveStyle({ height: "1587px", width: "1122px" });
    expect(getPrintPlugin().pageLayout()).toBe("A3");
  });

  test("Can change the page orientation", async () => {
    setCellContent(model, "A1", "=RANDARRAY(80, 1)");
    await mountSpreadsheetPrint();

    expect(".o-badge-selection .selected").toHaveAttribute("data-id", "portrait");
    expect(getPrintPages()[0]).toHaveStyle({ height: "1122px", width: "793px" });
    expect(getPrintPlugin().orientation()).toBe("portrait");

    await simulateClick(".o-badge-selection button[data-id='landscape']");
    expect(".o-badge-selection .selected").toHaveAttribute("data-id", "landscape");
    expect(getPrintPages()[0]).toHaveStyle({ height: "793px", width: "1122px" });
    expect(getPrintPlugin().orientation()).toBe("landscape");
  });

  test("Can hide or show grid lines", async () => {
    setCellContent(model, "A1", "Hello");
    await mountSpreadsheetPrint();

    expect(getPrintPlugin().hideGridLines()).toBe(false);

    await simulateClick("input[name='showGridLines']");
    expect(getPrintPlugin().hideGridLines()).toBe(true);
  });

  test("Can change print selection", async () => {
    setCellContent(model, "A1", "Hello");
    createSheet(model, { name: "Sheet2", sheetId: "Sheet2" });
    setCellContent(model, "A1", "World", "Sheet2");
    await mountSpreadsheetPrint();
    expect(getPrintPlugin().printSelection()).toBe("currentSheet");

    await editSelectComponent(".o-print-selection", "entireWorkbook");
    expect(getPrintPlugin().printSelection()).toBe("entireWorkbook");

    await editSelectComponent(".o-print-selection", "selection");
    expect(getPrintPlugin().printSelection()).toBe("selection");
  });

  test("In dashboard, can only print the active sheet and cannot show the grid lines", async () => {
    setCellContent(model, "A1", "=MUNIT(5)");
    model.updateMode("dashboard");
    await mountSpreadsheetPrint();
    expect(".o-print-selection").toHaveCount(0);
    expect("input[name='showGridLines']").toHaveCount(0);
  });

  test("Mock print page is shown if there is no content to print", async () => {
    await mountSpreadsheetPrint();
    expect(getPrintPages()[0]).toHaveClass("o-empty-print-page");

    setSelection(model, ["B2:D3"]);
    setCellContent(model, "A1", "=MUNIT(5)");
    await editSelectComponent(".o-print-selection", "selection");

    expect(getPrintPages()[0]).not.toHaveClass("o-empty-print-page");

    setSelection(model, ["A25"]);
    await nextTick();
    expect(getPrintPages()[0]).toHaveClass("o-empty-print-page");
  });

  test("Correct @page css is injected in the iframe", async () => {
    await mountSpreadsheetPrint();
    await simulateClick(".o-badge-selection button[data-id='landscape']");

    const iframe = getPrintIframe();
    expect(iframe.contentDocument?.head.textContent).toContain(
      "@page { size: A4 landscape; margin: 50px; }"
    );

    await editSelectComponent(".o-print-layout", "A3");
    expect(iframe.contentDocument?.head.textContent).toContain(
      "@page { size: A3 landscape; margin: 50px; }"
    );
  });

  test("Can print a carousel data view", async () => {
    createSheet(model, { sheetId: "sh2" });
    setGrid(model, { A1: "I'm in the grid" }, sheetId);
    setGrid(model, { A1: "I'm in the carousel", B2: "=MUNIT(4)" }, "sh2");
    createCarousel(
      model,
      {
        title: { text: "My Carousel" },
        items: [{ type: "carouselDataView", rangeData: toRangeData("sh2", "A1:E5") }],
      },
      "fig1",
      sheetId,
      { col: 1, row: 1, size: { width: 400, height: 200 } }
    );

    const canvas = createCanvas(
      DEFAULT_CELL_WIDTH * 6 * PRINT_DPR,
      DEFAULT_CELL_HEIGHT * 10 * PRINT_DPR
    );

    const ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);

    await mountSpreadsheetPrint();

    expect(canvas.toBuffer("image/png")).toMatchImageSnapshot();
  });

  test("Only the page grid renderer draws the printed sheet", async () => {
    createSheet(model, { sheetId: "sh2" });
    createCarousel(
      model,
      { items: [{ type: "carouselDataView", rangeData: toRangeData("sh2", "A1:E5") }] },
      "fig1",
      sheetId,
      { col: 1, row: 1, size: { width: 400, height: 200 } }
    );
    const renderersDrawingPrintedSheet = new Set<PluginInstance<typeof GridRenderer>>();
    const originalDrawLayer = GridRenderer.prototype.drawLayer;
    jest.spyOn(GridRenderer.prototype, "drawLayer").mockImplementation(function (this, ctx, ...a) {
      if (ctx.sheetId === sheetId) {
        renderersDrawingPrintedSheet.add(this);
      }
      return originalDrawLayer.call(this, ctx, ...a);
    });

    await mountSpreadsheetPrint();

    // the carousel data view grid renderer must only draw the carousel range, not the whole page
    expect(renderersDrawingPrintedSheet.size).toBe(1);
  });
});
