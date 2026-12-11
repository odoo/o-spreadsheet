import { PluginInstance } from "@odoo/owl";
import { CommandResult, Model, UID } from "../../src";
import { DEFAULT_CELL_HEIGHT, DEFAULT_CELL_WIDTH } from "../../src/constants";
import { parseOSClipboardContent } from "../../src/helpers/clipboard/clipboard_helpers";
import { UuidGenerator } from "../../src/helpers/uuid";
import { ClipboardPlugin } from "../../src/owl_plugins/clipboard_owl_plugin";
import { OwlPluginGetter } from "../../src/types/spreadsheet_env";
import { toChartDataSource } from "../test_helpers/chart_helpers";
import {
  activateSheet,
  addNewChartToCarousel,
  copy,
  createCarousel,
  createChart,
  createImage,
  createSheet,
  cut,
  deleteFigure,
  deleteSheet,
  paste,
  redo,
  selectFigure,
  setCellContent,
  setSelection,
  undo,
  updateChart,
  updateFigure,
} from "../test_helpers/commands_helpers";
import { getCellContent } from "../test_helpers/getters_helpers";
import {
  getFigureDefinition,
  getFigureIds,
  mockChart,
  nextTick,
  target,
} from "../test_helpers/helpers";
import { makeOwlPluginManager } from "../test_helpers/owl_plugins_helpers";

mockChart();

describe.each(["chart", "image"])("Clipboard for %s figures", (type: string) => {
  let model: Model;
  let clipboardPlugin: PluginInstance<typeof ClipboardPlugin>;
  let getPlugin: OwlPluginGetter;
  let sheetId: UID;
  let figureId: UID;

  beforeEach(async () => {
    ({ model, getPlugin } = makeOwlPluginManager([]));
    clipboardPlugin = getPlugin(ClipboardPlugin);
    sheetId = model.getters.getActiveSheetId();
    figureId = UuidGenerator.uuidv4();
    if (type === "chart") {
      createChart(model, { type: "bar" }, "chartId", undefined, { figureId });
    } else if (type === "image") {
      createImage(model, { figureId });
    }
    await nextTick();
  });

  function getCopiedFigureId(sheet?: UID) {
    const ids = getFigureIds(model, sheet || sheetId, type);
    return ids.find((id) => id !== figureId)!;
  }

  test(`Can copy and paste ${type}`, () => {
    selectFigure(model, figureId);
    copy(model);
    paste(model, "A1");
    const figureIds = getFigureIds(model, sheetId);
    expect(figureIds).toHaveLength(2);
    expect(getFigureDefinition(model, figureId, type)).toEqual(
      getFigureDefinition(model, getCopiedFigureId(), type)
    );
  });

  test("Can cut and paste figure", () => {
    selectFigure(model, figureId);
    const figureDef = getFigureDefinition(model, figureId, type);
    cut(model);
    paste(model, "A1");
    const figureIds = getFigureIds(model, sheetId, type);
    expect(figureIds).toHaveLength(1);
    expect(getFigureDefinition(model, getCopiedFigureId(), type)).toEqual(figureDef);
  });

  test("Clipboard will copy figure instead of cells if a figure is selected", () => {
    setCellContent(model, "A1", "1");
    setSelection(model, ["A1"]);
    selectFigure(model, figureId);
    copy(model);
    paste(model, "A2");
    expect(getCellContent(model, "A2")).toEqual("");
    expect(model.getters.getFigures(sheetId)).toHaveLength(2);
  });

  test("Can copy and paste figure to another sheet", () => {
    selectFigure(model, figureId);
    copy(model);
    createSheet(model, { sheetId: "42" });
    activateSheet(model, "42");
    paste(model, "A1");
    expect(getFigureIds(model, sheetId, type)).toHaveLength(1);
    expect(getFigureIds(model, "42", type)).toHaveLength(1);
    expect(getFigureDefinition(model, figureId, type)).toEqual(
      getFigureDefinition(model, getCopiedFigureId("42"), type)
    );
  });

  test("Figure position is at the first cell of the target", () => {
    selectFigure(model, figureId);
    copy(model);
    paste(model, "C3:C10, B8");
    const copiedFigure = model.getters.getFigure(sheetId, getCopiedFigureId())!;
    const figureUI = model.getters.getFigureUI(sheetId, copiedFigure);
    expect(figureUI.x).toEqual(2 * DEFAULT_CELL_WIDTH);
    expect(figureUI.y).toEqual(2 * DEFAULT_CELL_HEIGHT);
  });

  test("Figure size is copied", () => {
    updateFigure(model, {
      sheetId,
      figureId,
      height: 256,
      width: 257,
      col: 0,
      row: 0,
    });
    selectFigure(model, figureId);
    copy(model);
    paste(model, "A1");
    const copiedFigure = model.getters.getFigure(sheetId, getCopiedFigureId());
    expect(copiedFigure?.height).toEqual(256);
    expect(copiedFigure?.width).toEqual(257);
  });

  test("Can paste deleted %s", () => {
    const figureDef = getFigureDefinition(model, figureId, type);
    selectFigure(model, figureId);
    copy(model);
    deleteFigure(model, figureId, sheetId);
    paste(model, "A1");
    expect(getFigureDefinition(model, getCopiedFigureId(), type)).toEqual(figureDef);
  });

  test("Can cut paste %s on another sheet", () => {
    const figureDef = getFigureDefinition(model, figureId, type);
    selectFigure(model, figureId);
    cut(model);
    createSheet(model, { sheetId: "42" });
    activateSheet(model, "42");
    paste(model, "A1");
    const newFigureId = model.getters.getFigures("42")[0].id;
    expect(getFigureDefinition(model, newFigureId, type)).toEqual(figureDef);
    expect(model.getters.getFigures(sheetId)).toHaveLength(0);
  });

  test("Figure is copied to edge of the sheet", () => {
    updateFigure(model, {
      sheetId,
      figureId,
      height: 256,
      width: 257,
      col: 0,
      row: 0,
    });
    selectFigure(model, figureId);
    copy(model);
    paste(model, "Z100");
    const copiedFigure = model.getters.getFigure(sheetId, getCopiedFigureId())!;
    const figureUI = model.getters.getFigureUI(sheetId, copiedFigure);
    const maxX = model.getters.getColDimensions(
      sheetId,
      model.getters.getNumberCols(sheetId) - 1
    ).end;
    const maxY = model.getters.getRowDimensions(
      sheetId,
      model.getters.getNumberRows(sheetId) - 1
    ).end;
    expect(figureUI.x).toBe(maxX - copiedFigure.width);
    expect(figureUI.y).toBe(maxY - copiedFigure.height);
  });

  test("Can paste a chart with ranges that were deleted between the copy and the paste", () => {
    const { model } = makeOwlPluginManager([]);
    createSheet(model, { sheetId: "sheet2Id", name: "Sheet2" });
    createChart(
      model,
      {
        type: "bar",
        ...toChartDataSource({
          dataSets: [
            { dataRange: "Sheet1!A1:A5", dataSetId: "0" },
            { dataRange: "Sheet2!B1:B5", dataSetId: "1" },
          ],
          labelRanges: ["B1"],
        }),
      },
      "chartId",
      undefined,
      { figureId: "figureId" }
    );
    selectFigure(model, "figureId");
    copy(model);
    deleteSheet(model, "Sheet1");
    paste(model, "A1");
    expect(model.getters.getFigures("sheet2Id")).toHaveLength(1);
    const newChartId = model.getters.getChartIds("sheet2Id")[0];
    expect(model.getters.getChartDefinition(newChartId)).toMatchObject(
      toChartDataSource({
        dataSets: [{ dataRange: "B1:B5", dataSetId: "1" }],
      })
    );
  });

  test("Chart clipboard content is not serialized at copy", async () => {
    selectFigure(model, figureId);
    copy(model);

    const clipboardSpreadsheetContent = await parseOSClipboardContent(
      await clipboardPlugin.getClipboardTextAndImageContent()
    );
    const clipboardData = clipboardSpreadsheetContent.data;
    expect(clipboardData?.figureId).toBe(undefined);
    expect(clipboardData?.copiedFigure).toBe(undefined);
    expect(clipboardData?.copiedChart).toBe(undefined);
  });

  describe("Copied figure highlight", () => {
    test("Figure is shown as copied after a copy", () => {
      expect(clipboardPlugin.showFigureAsCopied(figureId)).toBe(false);
      selectFigure(model, figureId);
      copy(model);
      expect(clipboardPlugin.showFigureAsCopied(figureId)).toBe(true);
    });

    test("Figure is shown as copied after a cut", () => {
      selectFigure(model, figureId);
      cut(model);
      expect(clipboardPlugin.showFigureAsCopied(figureId)).toBe(true);
    });

    test("Figure is no longer shown as copied after a change in the grid", () => {
      selectFigure(model, figureId);
      copy(model);
      setCellContent(model, "A1", "hello");
      expect(clipboardPlugin.showFigureAsCopied(figureId)).toBe(false);
    });
  });

  describe("Paste command result", () => {
    test("Cannot paste with empty target", () => {
      selectFigure(model, figureId);
      copy(model);
      const result = clipboardPlugin.isCommandValid({ type: "PASTE", target: [] });
      expect(result).toBeCancelledBecause(CommandResult.EmptyTarget);
    });

    test("Cannot paste with clipboard options when pasting a figure", () => {
      selectFigure(model, figureId);
      copy(model);
      const result = clipboardPlugin.isCommandValid({
        type: "PASTE",
        target: target("A1"),
        pasteOption: "onlyFormat",
      });
      expect(result).toBeCancelledBecause(CommandResult.WrongFigurePasteOption);
    });
  });
});

describe("chart specific Clipboard test", () => {
  test("Can copy paste chart on another sheet", () => {
    const { model } = makeOwlPluginManager([]);
    const chartId = "thisIsAnId";
    createChart(model, { type: "bar" }, chartId);
    updateChart(
      model,
      chartId,
      toChartDataSource({ dataSets: [{ dataRange: "A1:A5" }], labelRanges: ["B1"] })
    );
    const chartDef = model.getters.getChartDefinition(chartId);
    selectFigure(model, model.getters.getFigureIdFromChartId(chartId));
    copy(model);
    createSheet(model, { sheetId: "42" });
    activateSheet(model, "42");
    paste(model, "A1");
    const newChartId = model.getters.getChartIds("42")[0];
    expect(model.getters.getChartDefinition(newChartId)).toEqual({
      ...chartDef,
      ...toChartDataSource({
        dataSets: [{ dataRange: "Sheet1!A1:A5" }],
        labelRanges: ["Sheet1!B1"],
      }),
    });
  });
});

describe("Carousel clipboard test", () => {
  let model: Model;
  let sheetId: UID;

  beforeEach(() => {
    ({ model } = makeOwlPluginManager([]));
    sheetId = model.getters.getActiveSheetId();
  });

  test("Can copy/paste an empty carousel", () => {
    createCarousel(model, { items: [] }, "carouselId");
    selectFigure(model, "carouselId");
    copy(model);
    paste(model, "A1");
    expect(model.getters.getFigures(sheetId)).toHaveLength(2);
    const copiedFigure = model.getters.getFigures(sheetId)[1];

    expect(copiedFigure.tag).toBe("carousel");
    expect(copiedFigure.id).not.toBe("carouselId");
    expect(model.getters.getCarousel(copiedFigure.id).items).toEqual([]);
  });

  test("Can cut/paste an empty carousel", () => {
    createCarousel(model, { items: [] }, "carouselId");
    selectFigure(model, "carouselId");
    cut(model);
    paste(model, "A1");
    expect(model.getters.getFigures(sheetId)).toHaveLength(1);
    const copiedFigure = model.getters.getFigures(sheetId)[0];

    expect(copiedFigure.tag).toBe("carousel");
    expect(copiedFigure.id).not.toBe("carouselId");
    expect(model.getters.getCarousel(copiedFigure.id).items).toEqual([]);
  });

  test("Can copy/paste a carousel with charts", () => {
    createCarousel(model, { items: [] }, "carouselId");
    const chartId = addNewChartToCarousel(model, "carouselId", {
      type: "radar",
      ...toChartDataSource({ dataSets: [{ dataRange: "A1:A5" }] }),
    });
    const chartId2 = addNewChartToCarousel(model, "carouselId", {
      type: "bar",
      ...toChartDataSource({ labelRanges: ["B1"], dataSets: [] }),
    });
    selectFigure(model, "carouselId");
    copy(model);
    paste(model, "A1");

    expect(model.getters.getFigures(sheetId)).toHaveLength(2);
    const copiedFigure = model.getters.getFigures(sheetId)[1];
    const copiedCarousel = model.getters.getCarousel(copiedFigure.id);

    expect(copiedCarousel.items).toEqual([
      { type: "chart", chartId: expect.not.stringMatching(chartId) },
      { type: "chart", chartId: expect.not.stringMatching(chartId2) },
    ]);
    expect(model.getters.getChartDefinition(copiedCarousel.items[0]["chartId"])).toMatchObject({
      type: "radar",
      ...toChartDataSource({ dataSets: [{ dataRange: "A1:A5" }] }),
    });
    expect(model.getters.getChartDefinition(copiedCarousel.items[1]["chartId"])).toMatchObject({
      type: "bar",
      ...toChartDataSource({ labelRanges: ["B1"], dataSets: [] }),
    });
  });

  test("Can copy/paste a carousel with a chart to another sheet", () => {
    createCarousel(model, { items: [] }, "carouselId");
    addNewChartToCarousel(model, "carouselId", {
      type: "line",
      ...toChartDataSource({ dataSets: [{ dataRange: "A1:A5" }] }),
    });
    selectFigure(model, "carouselId");
    copy(model);
    createSheet(model, { sheetId: "42" });
    activateSheet(model, "42");
    paste(model, "A1");

    expect(model.getters.getFigures("42")).toHaveLength(1);
    const copiedFigure = model.getters.getFigures("42")[0];
    const copiedCarousel = model.getters.getCarousel(copiedFigure.id);
    expect(model.getters.getChartDefinition(copiedCarousel.items[0]["chartId"])).toMatchObject({
      type: "line",
      ...toChartDataSource({ dataSets: [{ dataRange: "Sheet1!A1:A5" }] }),
    });
  });

  test("Can undo/redo a carousel copy/paste", () => {
    createCarousel(model, { items: [{ type: "carouselDataView" }] }, "carouselId");
    const chartId = addNewChartToCarousel(model, "carouselId", {
      type: "line",
      ...toChartDataSource({ dataSets: [{ dataRange: "A1:A5" }] }),
    });
    selectFigure(model, "carouselId");
    copy(model);
    paste(model, "A1");

    expect(model.getters.getFigures(sheetId)).toHaveLength(2);
    undo(model);
    expect(model.getters.getFigures(sheetId)).toHaveLength(1);
    redo(model);
    expect(model.getters.getFigures(sheetId)).toHaveLength(2);

    const copiedFigure = model.getters.getFigures(sheetId)[1];
    const copiedCarousel = model.getters.getCarousel(copiedFigure.id);
    expect(copiedCarousel.items).toEqual([
      { type: "carouselDataView" },
      { type: "chart", chartId: expect.not.stringMatching(chartId) },
    ]);
  });
});
