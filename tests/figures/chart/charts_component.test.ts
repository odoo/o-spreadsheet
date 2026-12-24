import {
  CHART_TYPES,
  ChartDefinitionWithDataSource,
  ChartType,
  CommandResult,
  CreateFigureCommand,
  Model,
  TrendConfiguration,
  UID,
} from "../../../src";
import { ChartPanel } from "../../../src/components/side_panel/chart/main_chart_panel/main_chart_panel";
import { SidePanelPlugin } from "../../../src/components/side_panel/side_panel/side_panel_plugin";
import { ChartTerms } from "../../../src/components/translations_terms";
import { LINE_DATA_POINT_RADIUS } from "../../../src/constants";
import { ColorGenerator, toHex } from "../../../src/helpers/color";
import { deepCopy } from "../../../src/helpers/misc";
import { toZone } from "../../../src/helpers/zones";
import { App } from "../../../src/owl3_compatibility_layer";
import { DevicePixelRatioPlugin } from "../../../src/owl_plugins/device_pixel_ratio_owl_plugin";
import { HighlightPlugin } from "../../../src/owl_plugins/highlight_plugin";
import { NavigatorClipboardPlugin } from "../../../src/owl_plugins/navigator_clipboard_plugin";
import { chartSubtypeRegistry } from "../../../src/registries/chart_subtype_registry";
import { BarChartDefinition, BarChartRuntime } from "../../../src/types/chart/bar_chart";
import { GaugeChartDefinition } from "../../../src/types/chart/gauge_chart";
import { LineChartDefinition } from "../../../src/types/chart/line_chart";
import { PieChartDefinition, PieChartRuntime } from "../../../src/types/chart/pie_chart";
import {
  ScorecardChartDefinition,
  ScorecardChartRuntime,
} from "../../../src/types/chart/scorecard_chart";
import { OwlPluginGetter, SpreadsheetActionEnv } from "../../../src/types/spreadsheet_env";
import { xmlEscape } from "../../../src/xlsx/helpers/xml_helpers";
import { registerCleanup } from "../../setup/jest.setup";
import {
  getChartConfiguration,
  openChartConfigSidePanel,
  openChartDesignSidePanel,
  toChartDataSource,
} from "../../test_helpers/chart_helpers";
import {
  copy,
  createBubbleChart,
  createCalendarChart,
  createChart,
  createGaugeChart,
  createHeatmapChart,
  createScorecardChart,
  createSheet,
  deleteFigure,
  deleteSheet,
  paste,
  resizeAnchorZone,
  selectCell,
  selectFigure,
  setCellContent,
  setCellFormat,
  setFormat,
  setFormatting,
  undo,
  updateChart,
  updateChartDataSource,
} from "../../test_helpers/commands_helpers";
import { TEST_CHART_DATA } from "../../test_helpers/constants";
import {
  click,
  clickAndDrag,
  clickCell,
  doubleClick,
  editSelectComponent,
  focusAndKeyDown,
  keyDown,
  setCheckboxValueAndTrigger,
  setInputValueAndTrigger,
  simulateClick,
  triggerMouseEvent,
} from "../../test_helpers/dom_helper";
import { getCellContent, getChartDataSource } from "../../test_helpers/getters_helpers";
import {
  createModelFromGrid,
  editStandaloneComposer,
  mockChart,
  mockGeoJsonService,
  mockNotificationMethods,
  mountComponent,
  mountSpreadsheet,
  nextTick,
  setGrid,
  spyModelDispatch,
  textContentAll,
} from "../../test_helpers/helpers";
import { extendMockGetBoundingClientRect } from "../../test_helpers/mock_helpers";

beforeEach(() => {
  extendMockGetBoundingClientRect({
    "o-popover": () => ({ height: 0, width: 0 }),
    "o-figure-menu-item": () => ({ top: 500, left: 500 }),
  });
});
type AllChartType = ChartType | "basicChart";

function createTestChart(
  type: AllChartType,
  newChartId: UID = chartId,
  partialFigure: Partial<CreateFigureCommand> = {}
) {
  switch (type) {
    case "scorecard":
      createScorecardChart(model, TEST_CHART_DATA.scorecard, newChartId, undefined, partialFigure);
      break;
    case "combo":
      createChart(model, TEST_CHART_DATA.combo, newChartId, undefined, partialFigure);
      break;
    case "funnel":
      createChart(model, TEST_CHART_DATA.funnel, newChartId, undefined, partialFigure);
      break;
    case "gauge":
      createGaugeChart(model, TEST_CHART_DATA.gauge, newChartId, undefined, partialFigure);
      break;
    case "basicChart":
      createChart(model, TEST_CHART_DATA.basicChart, newChartId, undefined, partialFigure);
      break;
    case "calendar":
      createCalendarChart(model, TEST_CHART_DATA.calendar, newChartId, undefined, partialFigure);
      break;
    case "bubble":
      createBubbleChart(model, TEST_CHART_DATA.bubble, newChartId, undefined, partialFigure);
      break;
    case "heatmap":
      createHeatmapChart(model, TEST_CHART_DATA.heatmap, newChartId, undefined, partialFigure);
      break;
    default:
      createChart(
        model,
        { ...TEST_CHART_DATA.basicChart, type },
        chartId,
        undefined,
        partialFigure
      );
      break;
  }
}

function errorMessages(): string[] {
  return textContentAll(".o-validation-error");
}

async function changeChartType(type: string) {
  triggerMouseEvent(".o-type-selector", "pointerdown");
  await nextTick();
  await click(fixture, `.o-chart-type-item[data-id="${type}"]`);
}

async function mountChartSidePanel(id: UID = chartId, _model: Model = model) {
  const props = { chartId: id, onCloseSidePanel: () => {} };
  ({ fixture, env, getPlugin } = await mountComponent(ChartPanel, { props, model: _model }));
}

let fixture: HTMLElement;
let model: Model;
let mockChartData = mockChart();
let app: App;
const chartId = "someuuid";
let sheetId: string;
let getPlugin: OwlPluginGetter;

let env: SpreadsheetActionEnv;

const TEST_CHART_TYPES = ["basicChart", "scorecard", "gauge", "combo"] as const;
// scorecard's key value and gauge's metric are edited with a composer, not a SelectionInput:
// they have no separate confirm/cancel button, so they don't fit the tests below.
const SELECTION_INPUT_CHART_TYPES = TEST_CHART_TYPES.filter(
  (type) => type !== "scorecard" && type !== "gauge"
);

describe("charts", () => {
  beforeEach(async () => {
    mockChartData = mockChart();
    sheetId = "Sheet1";
    const data = {
      sheets: [
        {
          name: sheetId,
          colNumber: 10,
          rowNumber: 10,
          rows: {},
          cells: {
            B1: "first column dataset",
            C1: "second column dataset",
            B2: "10",
            B3: "11",
            B4: "12",
            B5: "13",
            C2: "20",
            C3: "19",
            C4: "18",
            A2: "P1",
            A3: "P2",
            A4: "P3",
            A5: "P4",
          },
        },
      ],
    };
    model = new Model(data, { external: { geoJsonService: mockGeoJsonService } });
  });

  test.each(CHART_TYPES)("Can open a chart sidePanel", async (chartType) => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    createTestChart(chartType);
    await openChartConfigSidePanel(model, env, chartId);
    expect(fixture.querySelector(".o-figure")).toBeTruthy();
  });

  test.each(TEST_CHART_TYPES)("can export a chart %s", (chartType) => {
    createTestChart(chartType, undefined, {
      size: { height: 335, width: 536 },
      figureId: "figureId",
    });
    const data = model.exportData();
    const activeSheetId = model.getters.getActiveSheetId();
    const sheet = data.sheets.find((s) => s.id === activeSheetId)!;
    expect(sheet.figures).toMatchObject([
      {
        data: {
          chartId,
          ...TEST_CHART_DATA[chartType],
        },
        id: "figureId",
        height: 335,
        tag: "chart",
        width: 536,
        col: 0,
        row: 0,
        offset: {
          x: 0,
          y: 0,
        },
      },
    ]);
  });

  test.each(TEST_CHART_TYPES)("charts have a menu button", async (chartType) => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    createTestChart(chartType);
    await nextTick();
    expect(fixture.querySelector(".o-figure")).not.toBeNull();
    expect(fixture.querySelector(".o-chart-menu-item")).not.toBeNull();
  });

  test.each(TEST_CHART_TYPES)(
    "%s have an info button if there is an annotation text or link",
    async (chartType) => {
      await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
        model,
      }));
      createTestChart(chartType);
      updateChart(model, chartId, { annotationText: "This is an annotation text" });
      await nextTick();
      expect(fixture.querySelector(".o-figure")).not.toBeNull();
      expect(".o-chart-menu-item[data-id='chartInfo']").toHaveCount(1);
    }
  );

  test("charts do not have an info button if there is no annotation text or link", async () => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    createTestChart("calendar");
    await nextTick();
    expect(fixture.querySelector(".o-figure")).not.toBeNull();
    expect(fixture.querySelector(".o-chart-menu-item[data-id='chartInfo']")).toBeNull();
  });

  test.each(TEST_CHART_TYPES)("%s have an info button in dashboard mode", async (chartType) => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    createTestChart(chartType);
    updateChart(model, chartId, { annotationText: "This is an annotation text" });
    model.updateMode("dashboard");
    await nextTick();
    expect(fixture.querySelector(".o-figure")).not.toBeNull();
    expect(".o-chart-menu-item[data-id='chartInfo']").toHaveCount(1);
  });

  test.each(TEST_CHART_TYPES)("%s have a menu button in readonly mode", async (chartType) => {
    ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({ model }));
    createTestChart(chartType);
    model.updateMode("readonly");
    await nextTick();
    expect(fixture.querySelector(".o-figure")).not.toBeNull();
    expect(".o-chart-menu-item").toHaveCount(1);
  });

  test.each(TEST_CHART_TYPES)("%s have an info button in readonly mode", async (chartType) => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    createTestChart(chartType);
    updateChart(model, chartId, { annotationText: "This is an annotation text" });
    model.updateMode("readonly");
    await nextTick();
    expect(fixture.querySelector(".o-figure")).not.toBeNull();
    expect(fixture.querySelector(".o-chart-menu-item")).toHaveAttribute("data-id", "chartInfo");
  });

  describe("annotation text and/or link are displayed when clicking on info button", () => {
    test.each(["normal", "readonly", "dashboard"] as const)(
      "basicChart: text and link are displayed",
      async (mode) => {
        await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
          model,
        }));
        createTestChart("basicChart");
        updateChart(model, chartId, {
          annotationText: "This is an annotation text",
          annotationLink: "https://www.odoo.com",
        });
        model.updateMode(mode);
        await nextTick();
        await click(fixture.querySelector(".o-chart-menu-item[data-id='chartInfo']")!);
        expect(fixture.querySelector("[data-test-id='annotation-text']")).toHaveText(
          "This is an annotation text"
        );
        expect(fixture.querySelector(".o-button-link")).toHaveText(" See more ");
        expect(fixture.querySelector(".o-button-link")).toHaveAttribute(
          "href",
          "https://www.odoo.com"
        );
      }
    );

    test.each(["normal", "readonly", "dashboard"] as const)(
      "basicChart: only link is displayed in %s mode",
      async (mode) => {
        await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
          model,
        }));
        createTestChart("basicChart");
        updateChart(model, chartId, { annotationLink: "https://www.odoo.com" });
        model.updateMode(mode);
        await nextTick();
        await click(fixture.querySelector(".o-chart-menu-item[data-id='chartInfo']")!);
        expect(fixture.querySelector("[data-test-id='annotation-text']")).toBeNull();
        expect(fixture.querySelector(".o-button-link")).toHaveText(" See more ");
        expect(fixture.querySelector(".o-button-link")).toHaveAttribute(
          "href",
          "https://www.odoo.com"
        );
      }
    );
    test.each(["normal", "readonly", "dashboard"] as const)(
      "basicChart: only text is displayed in %s mode",
      async (mode) => {
        await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
          model,
        }));
        createTestChart("basicChart");
        updateChart(model, chartId, { annotationText: "This is an annotation text" });
        model.updateMode(mode);
        await nextTick();
        await click(fixture.querySelector(".o-chart-menu-item[data-id='chartInfo']")!);
        expect(fixture.querySelector("[data-test-id='annotation-text']")).toHaveText(
          "This is an annotation text"
        );
        expect(fixture.querySelector(".o-button-link")).toBeNull();
      }
    );
  });

  test("withHttps helper adds https if the url does not start with https", async () => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    createTestChart("basicChart");
    updateChart(model, chartId, { annotationLink: "javascript:alert('hello world')" });
    // https://javascript:alert is not valid and adding https prevent javascript injection
    await nextTick();
    await click(fixture.querySelector(".o-chart-menu-item")!);
    expect(fixture.querySelector(".o-button-link")).toHaveAttribute(
      "href",
      "https://javascript:alert('hello world')"
    );
  });

  test.each(TEST_CHART_TYPES)("Click on Edit button will prefill sidepanel", async (chartType) => {
    createTestChart(chartType);
    await mountChartSidePanel();

    expect(fixture.querySelector(".o-chart")).toBeTruthy();
    const panelChartType = fixture.querySelectorAll(".o-chart .o-input")[0];
    switch (chartType) {
      case "combo":
        const dataSeries = fixture.querySelectorAll(".o-chart .o-data-series")[0];
        const hasTitle = (
          fixture.querySelector("input[name=dataSetsHaveTitle]") as HTMLInputElement
        ).checked;
        const labels = fixture.querySelector(".o-data-labels");
        expect(panelChartType.textContent).toBe("Combo");
        expect((dataSeries.querySelector(" .o-selection input") as HTMLInputElement).value).toBe(
          TEST_CHART_DATA.basicChart.dataSource.dataSets[0].dataRange
        );
        expect(hasTitle).toBe(true);
        expect((labels!.querySelector(".o-selection input") as HTMLInputElement).value).toBe(
          TEST_CHART_DATA.basicChart.dataSource.labelRanges?.[0]
        );
        break;
      case "basicChart": {
        const dataSeries = fixture.querySelectorAll(".o-chart .o-data-series")[0];
        const hasTitle = (
          fixture.querySelector("input[name=dataSetsHaveTitle]") as HTMLInputElement
        ).checked;
        const labels = fixture.querySelector(".o-data-labels");
        expect(panelChartType.textContent).toBe("Column");
        expect((dataSeries.querySelector(" .o-selection input") as HTMLInputElement).value).toBe(
          TEST_CHART_DATA.basicChart.dataSource.dataSets[0].dataRange
        );
        expect(hasTitle).toBe(true);
        expect((labels!.querySelector(".o-selection input") as HTMLInputElement).value).toBe(
          TEST_CHART_DATA.basicChart.dataSource.labelRanges?.[0]
        );
        break;
      }
      case "scorecard": {
        const keyValue = fixture.querySelector(".o-chart .o-data-series");
        const baseline = fixture.querySelector(".o-data-labels");
        expect(panelChartType.textContent).toBe("Scorecard");
        expect(keyValue!.querySelector(".o-composer")).toHaveText(
          TEST_CHART_DATA.scorecard.keyValue
        );
        expect(baseline!.querySelector(".o-composer")).toHaveText(
          TEST_CHART_DATA.scorecard.baseline
        );
        break;
      }
    }
  });

  test.each(TEST_CHART_TYPES)("Double click on chart will open sidepanel", async (chartType) => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    createTestChart(chartType, "chartID", { figureId: "figureId" });
    await nextTick();
    expect(document.querySelector(".o-chart-container")).toBeTruthy();
    await doubleClick(fixture, ".o-chart-container");
    expect(model.getters.getSelectedFigureIds()).toEqual(["figureId"]);
    expect(document.querySelector(".o-chart")).toBeTruthy();
  });

  test.each(TEST_CHART_TYPES)("can edit charts %s", async (chartType) => {
    createTestChart(chartType);
    await mountChartSidePanel();

    const dispatch = spyModelDispatch(model);
    switch (chartType) {
      case "combo":
      case "basicChart":
        await click(fixture.querySelector("input[name=dataSetsHaveTitle]")!);
        const definition = model.getters.getChartDefinition(
          chartId
        ) as ChartDefinitionWithDataSource<string>;
        expect(dispatch).toHaveBeenLastCalledWith("UPDATE_CHART", {
          figureId: expect.any(String),
          chartId,
          sheetId,
          definition: {
            ...definition,
            ...toChartDataSource({
              ...definition.dataSource,
              dataSetsHaveTitle: false,
            }),
            dataSetStyles: {
              "0": {
                yAxisId: "y",
              },
            },
          },
        });
        break;
      case "scorecard": {
        await editStandaloneComposer(".o-data-series .o-composer", "=B2:B4");
        const definition = model.getters.getChartDefinition(chartId) as ScorecardChartDefinition;
        expect(definition.keyValue).toEqual("=B2:B4");
        break;
      }
      case "gauge": {
        await editStandaloneComposer(".o-data-series .o-composer", "=B9");
        const definition = model.getters.getChartDefinition(chartId) as GaugeChartDefinition;
        expect(definition.metric).toEqual("=B9");
        break;
      }
    }
    await simulateClick(".o-panel .inactive");
    await setInputValueAndTrigger(".o-chart-title input", "hello");
    expect(dispatch).toHaveBeenLastCalledWith("UPDATE_CHART", {
      figureId: expect.any(String),
      chartId,
      sheetId,
      definition: {
        ...model.getters.getChartDefinition(chartId),
        title: { text: "hello" },
      },
    });
    await setInputValueAndTrigger(".o-chart-title input", "Hi there");
    expect(dispatch).toHaveBeenLastCalledWith("UPDATE_CHART", {
      figureId: expect.any(String),
      chartId,
      sheetId,
      definition: {
        ...model.getters.getChartDefinition(chartId),
        title: { text: "Hi there" },
      },
    });
  });

  test("Clicking in the input does not reset the title", async () => {
    createChart(model, { type: "bar", title: { text: "Title" } }, chartId);
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    await openChartDesignSidePanel(model, env, fixture, chartId);

    await setInputValueAndTrigger(".o-chart-title input", "Another Title", "onlyInput");
    expect(".o-chart-title input").toHaveValue("Another Title");
    await click(fixture.querySelector(".o-chart-title input")!);
    expect(".o-chart-title input").toHaveValue("Another Title");
  });

  test.each([TEST_CHART_TYPES])(
    "Copy a chart as a figure pushes it in the clipboard as a File",
    async (chartType) => {
      const notifyUser = jest.fn();
      await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
        model,
      }));
      mockNotificationMethods(getPlugin, { notifyUser });
      createTestChart(chartType);
      await nextTick();
      await simulateClick(".o-figure");
      await simulateClick(".o-chart-menu-item");
      await simulateClick(".o-menu div[data-name='copy_as_image']");
      await nextTick();
      const clipboard = await getPlugin(NavigatorClipboardPlugin).read!();
      if (clipboard.status !== "ok") {
        throw new Error("Clipboard read failed");
      }
      const clipboardContent = clipboard.content;

      const imgData = new window.Chart("test", mockChartData as any).toBase64Image();

      expect(clipboardContent).toMatchObject({
        "text/html": `<img src="${xmlEscape(imgData)}" />`,
        "image/png": expect.any(Blob),
      });
      expect(notifyUser).toHaveBeenCalledWith({
        sticky: false,
        type: "success",
        text: "Chart copied to clipboard",
      });
    }
  );

  test("can edit chart title color", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
        title: { text: "title" },
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const color_menu = fixture.querySelectorAll(
      ".o-chart-title-designer > .o-color-picker-widget > .o-color-picker-button"
    )[0];

    await click(color_menu);
    await click(fixture, ".o-color-picker-line-item[data-color='#EFEFEF'");
    expect(model.getters.getChartDefinition(chartId).title).toEqual({
      text: "title",
      color: "#EFEFEF",
    });
  });

  test.each(["Left", "Center", "Right"])(
    "can edit chart title alignment",
    async (alignment: string) => {
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "C1:C4" }],
            labelRanges: ["A2:A4"],
          }),
          type: "line",
          title: { text: "title" },
        },
        chartId
      );
      await mountChartSidePanel();
      await openChartDesignSidePanel(model, env, fixture, chartId);
      const alignment_menu = fixture.querySelectorAll(
        ".o-chart-title-designer .o-menu-item-button[title='Horizontal alignment']"
      )[0];

      await click(alignment_menu);
      await click(fixture, `.o-menu-item-button[title='${alignment}']`);
      expect(model.getters.getChartDefinition(chartId).title).toEqual({
        text: "title",
        align: alignment.toLowerCase(),
      });
    }
  );

  test("can edit chart title style", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
        title: { text: "title" },
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const bold_element = fixture.querySelectorAll(
      ".o-chart-title-designer > .o-menu-item-button[title='Bold']"
    )[0];
    await click(bold_element);
    expect(model.getters.getChartDefinition(chartId).title).toEqual({
      text: "title",
      bold: true,
    });

    const italic_element = fixture.querySelectorAll(
      ".o-chart-title-designer > .o-menu-item-button[title='Italic']"
    )[0];
    await click(italic_element);
    expect(model.getters.getChartDefinition(chartId).title).toEqual({
      text: "title",
      bold: true,
      italic: true,
    });

    const fontSize = fixture.querySelector(".o-number-editor input") as HTMLInputElement;
    await setInputValueAndTrigger(fontSize, "20", "onlyChange");
    expect(model.getters.getChartDefinition(chartId).title).toEqual({
      text: "title",
      fontSize: 20,
      bold: true,
      italic: true,
    });
  });

  test("can edit chart axis title font size", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const fontSize = fixture.querySelectorAll(".o-number-editor input")[1] as HTMLInputElement;
    await setInputValueAndTrigger(fontSize, "20", "onlyChange");

    await click(fixture, ".o-badge-selection button[data-id=y]");
    await setInputValueAndTrigger(fontSize, "25", "onlyChange");

    const definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition.axesDesign).toEqual({
      x: { title: { fontSize: 20 } },
      y: { title: { fontSize: 25 } },
    });
  });

  test("can edit chart axis title color", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const color_menu = fixture.querySelectorAll(
      ".o-chart-title-designer > .o-color-picker-widget > .o-color-picker-button"
    )[1];

    await click(color_menu);
    await click(fixture, ".o-color-picker-line-item[data-color='#EFEFEF'");
    //@ts-ignore
    expect(model.getters.getChartDefinition(chartId).axesDesign.x).toEqual({
      title: {
        color: "#EFEFEF",
      },
    });
  });

  test.each(["Left", "Center", "Right"])(
    "can edit chart axis title alignment",
    async (alignment: string) => {
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "C1:C4" }],
            labelRanges: ["A2:A4"],
          }),
          type: "line",
          title: { text: "title" },
        },
        chartId
      );
      await mountChartSidePanel();
      await openChartDesignSidePanel(model, env, fixture, chartId);
      const alignment_menu = fixture.querySelectorAll(
        ".o-chart-title-designer .o-menu-item-button[title='Horizontal alignment']"
      )[1];

      await click(alignment_menu);
      await click(fixture, `.o-menu-item-button[title='${alignment}']`);
      //@ts-ignore
      expect(model.getters.getChartDefinition(chartId).axesDesign.x).toEqual({
        title: {
          align: alignment.toLowerCase(),
        },
      });
    }
  );

  test("can edit chart axis title style", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
        title: { text: "title" },
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const bold_element = fixture.querySelectorAll(
      ".o-chart-title-designer > .o-menu-item-button[title='Bold']"
    )[1];
    await click(bold_element);
    //@ts-ignore
    expect(model.getters.getChartDefinition(chartId).axesDesign.x).toEqual({
      title: {
        bold: true,
      },
    });

    const italic_element = fixture.querySelectorAll(
      ".o-chart-title-designer > .o-menu-item-button[title='Italic']"
    )[1];
    await click(italic_element);
    //@ts-ignore
    expect(model.getters.getChartDefinition(chartId).axesDesign.x).toEqual({
      title: {
        bold: true,
        italic: true,
      },
    });
  });

  test("can edit multiple chart axis title style", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
        title: { text: "title" },
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const bold_element = fixture.querySelectorAll(
      ".o-chart-title-designer > .o-menu-item-button[title='Bold']"
    )[1];
    await click(bold_element);
    //@ts-ignore
    expect(model.getters.getChartDefinition(chartId).axesDesign.x).toEqual({
      title: {
        bold: true,
      },
    });

    await click(fixture, ".o-badge-selection button[data-id=y]");
    const italic_element = fixture.querySelectorAll(
      ".o-chart-title-designer > .o-menu-item-button[title='Italic']"
    )[1];
    await click(italic_element);
    //@ts-ignore
    expect(model.getters.getChartDefinition(chartId).axesDesign).toEqual({
      x: {
        title: {
          bold: true,
        },
      },
      y: {
        title: {
          italic: true,
        },
      },
    });
  });

  test("can edit chart horizontal axis boundaries", async () => {
    //prettier-ignore
    const model = createModelFromGrid({
      A1: "0", B1: "1",
      A2: "1", B2: "4",
    });
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "B1:B2" }],
          labelRanges: ["A1:A2"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel(chartId, model);
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const minInput = fixture.querySelector(`.axis-min-input`) as HTMLInputElement;
    await setInputValueAndTrigger(minInput, "2");

    const maxInput = fixture.querySelector(`.axis-max-input`) as HTMLInputElement;
    await setInputValueAndTrigger(maxInput, "4");

    const definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition.axesDesign?.x?.min).toEqual(2);
    expect(definition.axesDesign?.x?.max).toEqual(4);
  });

  test("Axis boundaries are hidden for categorical horizontal axis", async () => {
    const model = createModelFromGrid({ A1: "A", B1: "1" });
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "B1" }],
          labelRanges: ["A1"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel(chartId, model);
    await openChartDesignSidePanel(model, env, fixture, chartId);

    expect(`.axis-min-input`).toHaveCount(0);
    expect(`.axis-max-input`).toHaveCount(0);
  });

  test("can edit chart vertical axis boundaries", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);
    await click(fixture, ".o-badge-selection button[data-id=y]");

    const minInput = fixture.querySelector(`.axis-min-input`) as HTMLInputElement;
    await setInputValueAndTrigger(minInput, "5");
    const maxInput = fixture.querySelector(`.axis-max-input`) as HTMLInputElement;
    await setInputValueAndTrigger(maxInput, "10");

    const definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition.axesDesign?.y?.min).toEqual(5);
    expect(definition.axesDesign?.y?.max).toEqual(10);
  });

  test("Axis scale type is not editable for categorical axis", async () => {
    const model = createModelFromGrid({ A1: "A", B1: "1" });
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "B1" }],
          labelRanges: ["A1"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel(chartId, model);
    await openChartDesignSidePanel(model, env, fixture, chartId);
    expect('[data-testid="axis-scale-select"]').toHaveCount(0);
  });

  test.each(["x", "y"] as const)("can toggle chart %s axis gridlines", async (axis: string) => {
    //prettier-ignore
    const model = createModelFromGrid({
      A1: "0", B1: "1",
      A2: "1", B2: "2",
    });
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "B1:B2" }],
          labelRanges: ["A1:A2"],
        }),
        type: "line",
        axesDesign: {
          [axis]: { gridLines: "none" },
        },
      },
      chartId
    );
    await mountChartSidePanel(chartId, model);
    await openChartDesignSidePanel(model, env, fixture, chartId);
    await click(fixture, `.o-badge-selection button[data-id=${axis}]`);

    let definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition.axesDesign?.[axis]?.gridLines).toEqual("none");
    setCheckboxValueAndTrigger(".o-axis-grid-major input", true, "change");
    await nextTick();

    definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition.axesDesign?.[axis]?.gridLines).toEqual("major");
    setCheckboxValueAndTrigger(".o-axis-grid-minor input", true, "change");
    await nextTick();

    definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition.axesDesign?.[axis]?.gridLines).toEqual("both");
  });

  test("can't toggle chart major or minor gridline for categorical axis", async () => {
    const model = createModelFromGrid({ A1: "A", B1: "1" });
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "B1" }],
          labelRanges: ["A1"],
        }),
        type: "line",
        axesDesign: {
          x: { gridLines: "none" },
        },
      },
      chartId
    );
    await mountChartSidePanel(chartId, model);
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition.axesDesign?.x?.gridLines).toEqual("none");
    expect(".o-axis-grid-major input").toHaveCount(0);
    expect(".o-axis-grid-minor input").toHaveCount(0);
  });

  test("can edit chart data series color", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [
            { dataRange: "B1:B4", label: "serie_1", dataSetId: "serie_1" },
            { dataRange: "C1:C4", label: "serie_2", dataSetId: "serie_2" },
          ],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    let colorMenu = fixture.querySelectorAll(".o-round-color-picker-button")[1];

    await click(colorMenu);
    await click(fixture, ".o-color-picker-line-item[data-color='#EFEFEF'");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [
          {
            dataRange: "B1:B4",
            backgroundColor: "#EFEFEF",
            label: "serie_1",
            dataSetId: "serie_1",
          },
          {
            dataRange: "C1:C4",
            label: "serie_2",
            dataSetId: "serie_2",
          },
        ],
      })
    );

    await editSelectComponent(".data-series-selector", "serie_2");

    colorMenu = fixture.querySelectorAll(".o-round-color-picker-button")[1];

    await click(colorMenu);
    await click(fixture, ".o-color-picker-line-item[data-color='#FF0000'");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [
          {
            dataRange: "B1:B4",
            backgroundColor: "#EFEFEF",
            label: "serie_1",
            dataSetId: "serie_1",
          },
          {
            dataRange: "C1:C4",
            label: "serie_2",
            dataSetId: "serie_2",
          },
        ],
      })
    );
  });

  test("can edit pie chart slices color", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [
            { dataRange: "B1:B4", label: "serie_1" },
            { dataRange: "C1:C4", label: "serie_2" },
          ],
          labelRanges: ["A2:A4"],
        }),
        type: "pie",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const colorMenu = fixture.querySelectorAll(".o-round-color-picker-button")[1];

    await click(colorMenu);
    await click(fixture, ".o-color-picker-line-item[data-color='#EFEFEF'");
    let definition = model.getters.getChartDefinition(chartId) as PieChartDefinition<string>;
    expect(definition.slicesColors).toEqual(["#EFEFEF", "", ""]);
    expect(colorMenu).toHaveStyle({ background: "#EFEFEF" });

    await editSelectComponent(".o-pie-slice-selector", "2");
    await click(colorMenu);
    await click(fixture, ".o-color-picker-line-item[data-color='#FF0000'");
    definition = model.getters.getChartDefinition(chartId) as PieChartDefinition<string>;
    expect(definition.slicesColors).toEqual(["#EFEFEF", "", "#FF0000"]);
  });

  test("can edit chart data series vertical axis", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);
    await click(fixture, ".o-vertical-axis-selection input[value=right]");

    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [
          {
            dataRange: "C1:C4",
            yAxisId: "y1",
          },
        ],
      })
    );
  });

  test("can edit chart data series label", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);
    await setInputValueAndTrigger(".o-serie-label-editor", "coucou");

    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [
          {
            dataRange: "C1:C4",
            label: "coucou",
          },
        ],
      })
    );
  });

  test("can edit annotation text and link", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);
    const annotationText = fixture.querySelector<HTMLElement>("[data-test-id='annotation-text']");
    if (annotationText) {
      annotationText.focus();
      annotationText.innerText = "coucou";
      annotationText.dispatchEvent(new InputEvent("input", { data: "coucou", bubbles: true }));
      annotationText.blur();
      await nextTick();
    }
    const linkInput = fixture.querySelector(
      "[data-test-id='annotation-link'] input"
    ) as HTMLInputElement;
    await setInputValueAndTrigger(linkInput, "https://www.google.com");
    expect(model.getters.getChartDefinition(chartId).annotationText).toBe("coucou");
    expect(model.getters.getChartDefinition(chartId).annotationLink).toBe("https://www.google.com");
  });

  test("can undo annotation text change", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
        annotationText: "This is an annotation text",
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);
    const annotationText = fixture.querySelector<HTMLElement>("[data-test-id='annotation-text']");
    if (annotationText) {
      annotationText.focus();
      annotationText.innerText = "coucou";
      annotationText.dispatchEvent(new InputEvent("input", { data: "coucou", bubbles: true }));
      annotationText.blur();
    }
    expect(model.getters.getChartDefinition(chartId).annotationText).toBe("coucou");
    undo(model);
    expect(model.getters.getChartDefinition(chartId).annotationText).toBe(
      "This is an annotation text"
    );
  });

  test("can open design panel of chart with duplicated dataset", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({ dataSets: [{ dataRange: "C1:C4" }, { dataRange: "C1:C4" }] }),
        type: "line",
      },
      chartId
    );
    await mountChartSidePanel(chartId);
    await openChartDesignSidePanel(model, env, fixture, chartId);
    expect(1).toBe(1);
  });

  test("selecting a chart then selecting another chart and editing property change the second chart", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
        title: { text: "old_title_1" },
      },
      "1"
    );
    createChart(
      model,
      {
        ...toChartDataSource({ dataSets: [{ dataRange: "C1:C4" }], labelRanges: ["A2:A4"] }),
        type: "line",
        title: { text: "old_title_2" },
      },
      "2"
    );
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    await openChartDesignSidePanel(model, env, fixture, "1");

    const figures = fixture.querySelectorAll(".o-figure");
    await simulateClick(figures[1] as HTMLElement);
    await simulateClick(".o-chart-title input");
    await setInputValueAndTrigger(".o-chart-title input", "new_title");

    expect(model.getters.getChartDefinition("1").title.text).toBe("old_title_1");
    expect(model.getters.getChartDefinition("2").title.text).toBe("new_title");
  });

  test.each(TEST_CHART_TYPES)(
    "defocusing sidepanel after modifying chart title w/o saving should maintain the new title %s",
    async (chartType) => {
      createTestChart(chartType);
      await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
        model,
      }));
      await openChartDesignSidePanel(model, env, fixture, chartId);

      await simulateClick(".o-chart-title input");
      const chartTitle = document.querySelector(".o-chart-title input") as HTMLInputElement;
      expect(chartTitle.value).toBe("hello");
      await setInputValueAndTrigger(".o-chart-title input", "hello_new_title");
      await simulateClick(".o-grid-overlay");
      expect(chartTitle.value).toBe("hello_new_title");
    }
  );

  test.each(["basicChart", "combo", "scorecard"] as const)(
    "can edit charts %s background",
    async (chartType) => {
      createTestChart(chartType);
      await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
        model,
      }));
      const dispatch = spyModelDispatch(model);
      await openChartDesignSidePanel(model, env, fixture, chartId);

      expect(fixture.querySelector(".o-chart")).toBeTruthy();
      await simulateClick(".o-round-color-picker-button");
      const colorpickerItems = fixture.querySelectorAll<HTMLElement>(".o-color-picker-line-item");
      for (const el of colorpickerItems) {
        if (toHex(el.style.backgroundColor) === "#000000") {
          await simulateClick(el);
          break;
        }
      }
      expect(dispatch).toHaveBeenLastCalledWith("UPDATE_CHART", {
        figureId: expect.any(String),
        chartId,
        sheetId,
        definition: {
          ...model.getters.getChartDefinition(chartId),
          background: "#000000",
        },
      });
      if (chartType === "basicChart" || chartType === "combo") {
        const figureCanvas = fixture.querySelector(".o-figure-canvas");
        expect(figureCanvas!.classList).toContain("w-100");
        expect(figureCanvas!.classList).toContain("h-100");
      }
    }
  );

  test.each(TEST_CHART_TYPES)(
    "can close color picker when click elsewhere %s",
    async (chartType) => {
      createTestChart(chartType);
      await mountChartSidePanel();
      await openChartDesignSidePanel(model, env, fixture, chartId);

      await simulateClick(".o-color-picker-widget .o-color-picker-button");
      expect(fixture.querySelector(".o-color-picker")).toBeTruthy();
      await simulateClick(".o-section-title");
      expect(fixture.querySelector(".o-color-picker")).toBeFalsy();
    }
  );

  test.each([["basicChart"], ["combo"]] as const)(
    "remove ranges in chart %s",
    async (chartType) => {
      createTestChart(chartType);
      await mountChartSidePanel();

      expect(getChartDataSource(model, chartId)?.labelRanges?.[0]).not.toBeUndefined();

      await simulateClick(".o-data-labels input");
      await setInputValueAndTrigger(".o-data-labels input", "");
      await simulateClick(".o-data-labels .o-selection-ok");
      expect(getChartDataSource(model, chartId)?.labelRanges?.[0]).toBeUndefined();
    }
  );

  describe("reordering dataseries", () => {
    beforeEach(async () => {
      extendMockGetBoundingClientRect({
        "o-selection-input": (el: HTMLElement) => ({
          y: Array.from(el.parentElement!.children).indexOf(el) * 100,
          height: 100,
        }),
        "o-selection": (el: HTMLElement) => ({
          y: 0,
          height: 300,
        }),
      });
      await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
        model,
      }));
    });

    test("can reorder ranges in chart panel (last to first)", async () => {
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [
              {
                dataRange: "B1:B4",
                label: "serie_1",
                backgroundColor: "#FF0000",
                dataSetId: "serie_1",
              },
              {
                dataRange: "C1:C4",
                label: "serie_2",
                backgroundColor: "#00FF00",
                dataSetId: "serie_2",
              },
              {
                dataRange: "D1:D4",
                label: "serie_3",
                backgroundColor: "#0000FF",
                dataSetId: "serie_3",
              },
            ],
            labelRanges: ["A2:A4"],
          }),
          type: "line",
        },
        chartId
      );
      await openChartConfigSidePanel(model, env, chartId);
      await clickAndDrag(
        fixture.querySelectorAll(".o-drag-handle")[0],
        { x: 0, y: 250 },
        undefined,
        true
      );
      const definition = model.getters.getChartDefinition(chartId);
      expect(definition).toMatchObject(
        toChartDataSource({
          dataSets: [
            {
              dataRange: "C1:C4",
              label: "serie_2",
              backgroundColor: "#00FF00",
              dataSetId: "serie_2",
            },
            {
              dataRange: "D1:D4",
              label: "serie_3",
              backgroundColor: "#0000FF",
              dataSetId: "serie_3",
            },
            {
              dataRange: "B1:B4",
              label: "serie_1",
              backgroundColor: "#FF0000",
              dataSetId: "serie_1",
            },
          ],
        })
      );
    });

    test("can reorder ranges in chart panel (first to last)", async () => {
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [
              {
                dataRange: "B1:B4",
                label: "serie_1",
                backgroundColor: "#FF0000",
                dataSetId: "serie_1",
              },
              {
                dataRange: "C1:C4",
                label: "serie_2",
                backgroundColor: "#00FF00",
                dataSetId: "serie_2",
              },
              {
                dataRange: "D1:D4",
                label: "serie_3",
                backgroundColor: "#0000FF",
                dataSetId: "serie_3",
              },
            ],
            labelRanges: ["A2:A4"],
          }),
          type: "line",
        },
        chartId
      );
      await openChartConfigSidePanel(model, env, chartId);
      await clickAndDrag(
        fixture.querySelectorAll(".o-drag-handle")[2],
        { x: 0, y: 50 },
        undefined,
        true
      );
      const definition = model.getters.getChartDefinition(chartId);
      expect(definition).toMatchObject(
        toChartDataSource({
          dataSets: [
            {
              dataRange: "D1:D4",
              label: "serie_3",
              backgroundColor: "#0000FF",
              dataSetId: "serie_3",
            },
            {
              dataRange: "B1:B4",
              label: "serie_1",
              backgroundColor: "#FF0000",
              dataSetId: "serie_1",
            },
            {
              dataRange: "C1:C4",
              label: "serie_2",
              backgroundColor: "#00FF00",
              dataSetId: "serie_2",
            },
          ],
        })
      );
    });

    test("default colors are switched when reordering data series", async () => {
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [
              { dataRange: "B1:B4", label: "serie_1", dataSetId: "serie_1" },
              { dataRange: "C1:C4", label: "serie_2", dataSetId: "serie_2" },
            ],
            labelRanges: ["A2:A4"],
          }),
          type: "line",
        },
        chartId
      );
      const definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
      const colorsGenerator = new ColorGenerator(2); // default colors
      const firstColor = colorsGenerator.next();
      const secondColor = colorsGenerator.next();
      await openChartConfigSidePanel(model, env, chartId);
      await clickAndDrag(
        fixture.querySelectorAll(".o-drag-handle")[0],
        { x: 0, y: 150 },
        undefined,
        true
      );
      const newDefinition = model.getters.getChartDefinition(
        chartId
      ) as LineChartDefinition<string>;
      expect(newDefinition).toMatchObject(
        toChartDataSource({
          dataSets: [
            {
              dataRange: "C1:C4",
              label: "serie_2",
              backgroundColor: secondColor,
              dataSetId: "serie_2",
            },
            {
              dataRange: "B1:B4",
              label: "serie_1",
              backgroundColor: firstColor,
              dataSetId: "serie_1",
            },
          ],
        })
      );
      undo(model);
      const undoneDefinition = model.getters.getChartDefinition(
        chartId
      ) as LineChartDefinition<string>;
      expect(undoneDefinition).toEqual(definition);
    });
  });

  test("drawing of chart will receive new data after update", async () => {
    createTestChart("basicChart");
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    await openChartConfigSidePanel(model, env, chartId);

    const dataSeries = fixture.querySelectorAll(".o-chart .o-data-series")[0] as HTMLInputElement;
    const dataSeriesValues = dataSeries.querySelector("input");
    const hasTitle = fixture.querySelector("input[name=dataSetsHaveTitle]") as HTMLInputElement;
    await changeChartType("pie");
    await setInputValueAndTrigger(dataSeriesValues, "B2:B5");
    await click(hasTitle);
    expect((mockChartData.data! as any).datasets[0].label).toEqual("first column dataset");
    expect((mockChartData.data! as any).datasets[0].data).toEqual([10, 11, 12]);
    expect(mockChartData.type).toBe("pie");
    expect((mockChartData.options?.plugins!.title as any).text).toBe("hello");
  });

  test("updating a chart from another sheet does not change it s sheetId", async () => {
    createTestChart("basicChart");
    await mountChartSidePanel();
    createSheet(model, { sheetId: "42", activate: true });
    await changeChartType("pie");

    expect(model.getters.getChart(chartId)?.sheetId).toBe(sheetId);

    const dataSeries = fixture.querySelectorAll(".o-chart .o-data-series")[0] as HTMLInputElement;
    const dataSeriesValues = dataSeries.querySelector("input");
    const hasTitle = fixture.querySelector("input[name=dataSetsHaveTitle]") as HTMLInputElement;
    await setInputValueAndTrigger(dataSeriesValues, "B2:B5");
    await simulateClick(hasTitle);
    expect(model.getters.getChart(chartId)?.sheetId).toBe(sheetId);
  });

  test.each(TEST_CHART_TYPES)("deleting chart %s will close sidePanel", async (chartType) => {
    createTestChart(chartType);
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));

    await simulateClick(".o-figure");
    await simulateClick(".o-chart-menu-item");
    await simulateClick(".o-menu div[data-name='delete']");
    expect(() => model.getters.getChartRuntime("someuuid")).toThrow();
    await nextTick();
    expect(fixture.querySelector(".o-chart")).toBeFalsy();
  });

  test("deleting another chart does not close the side panel", async () => {
    createTestChart("basicChart", "chartId1", { figureId: "figureId1" });
    createTestChart("basicChart", "chartId2", { figureId: "figureId2" });
    const sheetId = model.getters.getActiveSheetId();
    await mountChartSidePanel("chartId1");
    expect(fixture.querySelector(".o-chart")).toBeTruthy();
    deleteFigure(model, "figureId2", sheetId); // could be deleted by another user
    await nextTick();
    expect(fixture.querySelector(".o-chart")).toBeTruthy();
  });

  test("Deleting a chart with active selection input does not produce a traceback", async () => {
    createTestChart("basicChart");
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    await openChartConfigSidePanel(model, env, chartId);

    await simulateClick(".o-data-series .o-add-selection");
    const element = document.querySelectorAll(".o-data-series input")[0];
    await setInputValueAndTrigger(element, "C1:C4");

    await simulateClick(".o-figure");
    await keyDown({ key: "Delete" });
    expect(fixture.querySelector(".o-figure")).toBeFalsy();
  });

  test("Undo a chart insertion will close the chart side panel", async () => {
    createTestChart("basicChart");
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    await openChartConfigSidePanel(model, env, chartId);
    undo(model);
    await nextTick();
    expect(fixture.querySelector(".o-chart")).toBeFalsy();
  });

  test("double click a chart in readonly mode does not open the side panel", async () => {
    createTestChart("basicChart");
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));

    expect(fixture.querySelector(".o-chart")).toBeFalsy();
    model.updateMode("readonly");
    expect(model.getters.getSelectedFigureIds()).toEqual([]);
    await nextTick();
    await doubleClick(fixture, ".o-chart-container");
    expect(fixture.querySelector(".o-chart")).toBeFalsy();
    expect(fixture.querySelector(".o-chart")).toBeFalsy();
  });

  test("selection input is closed when switching tab", async () => {
    createTestChart("basicChart");
    await mountChartSidePanel();
    const highlightPlugin = env.getPlugin(HighlightPlugin);

    await simulateClick(".o-selection-input input");
    expect(".o-selection-ok").toHaveCount(1);
    expect(highlightPlugin.highlights.length).toBe(1);

    await openChartDesignSidePanel(model, env, fixture, chartId);
    window.resizers.resize(); // the hidden input is resized to 0
    await nextTick();

    expect(".o-selection-ok").toHaveCount(0);
    expect(highlightPlugin.highlights.length).toBe(0);
  });

  test("confirm buttons stay displayed if input is changed and unconfirmed and then selections input are closed and reset when switching tab", async () => {
    createTestChart("basicChart");
    await mountChartSidePanel();

    const element = document.querySelector(".o-data-series .o-selection-input input");
    await simulateClick(element);
    expect(".o-selection-ok").toHaveCount(1);
    await setInputValueAndTrigger(element, "C1:C4");

    await simulateClick(".o-data-labels .o-selection-input input");
    expect(".o-selection-ok").toHaveCount(2);

    await openChartDesignSidePanel(model, env, fixture, chartId);
    window.resizers.resize(); // the hidden inputs are resized to 0
    await nextTick();

    expect(".o-selection-ok").toHaveCount(0);
  });

  describe.each(TEST_CHART_TYPES)("selecting other chart will adapt sidepanel", (chartType) => {
    test.each(["click", "SELECT_FIGURE command"])("when using %s", async (selectMethod: string) => {
      createTestChart(chartType);
      createChart(
        model,
        {
          ...toChartDataSource({ dataSets: [{ dataRange: "C1:C4" }], labelRanges: ["A2:A4"] }),
          title: { text: "second" },
          type: "line",
        },
        "secondChartId"
      );
      await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
        model,
      }));
      await openChartConfigSidePanel(model, env, chartId);
      expect(fixture.querySelector(".o-chart")).toBeTruthy();

      const figures = fixture.querySelectorAll(".o-figure");
      if (selectMethod === "click") {
        await simulateClick(figures[1]);
      } else {
        const figureId = model.getters.getFigureIdFromChartId("secondChartId")!;
        selectFigure(model, figureId);
      }

      await nextTick();
      const panelChartType = fixture.querySelectorAll(".o-chart .o-input")[0];
      const dataSeries = fixture.querySelectorAll(".o-chart .o-data-series")[0];
      const hasTitle = (fixture.querySelector("input[name=dataSetsHaveTitle]") as HTMLInputElement)
        .checked;
      const labels = fixture.querySelector(".o-data-labels");
      expect(panelChartType.textContent).toBe("Line");
      expect((dataSeries.querySelector(" .o-selection input") as HTMLInputElement).value).toBe(
        "C1:C4"
      );
      expect(hasTitle).toBe(true);
      expect((labels!.querySelector(".o-selection input") as HTMLInputElement).value).toBe("A2:A4");
      await simulateClick(".o-panel .inactive");
      expect((fixture.querySelector(".o-panel .inactive") as HTMLElement).textContent).toBe(
        " Configuration "
      );
    });
  });

  test("Can remove the last data series", async () => {
    createTestChart("basicChart");
    await mountChartSidePanel();

    await simulateClick(".o-data-series .o-add-selection");
    const element = document.querySelectorAll(".o-data-series input")[1];
    await setInputValueAndTrigger(element, "C1:C4");
    await simulateClick(".o-data-series .o-selection-ok");
    const { dataSource, dataSetStyles } = model.getters.getChartDefinition(
      chartId
    ) as BarChartDefinition<string>;
    const dataSetIds = getChartDataSource(model, chartId)?.dataSets.map((ds) => ds.dataSetId) ?? [];
    expect(dataSource).toMatchObject({
      dataSets: [
        { dataRange: "B1:B4", dataSetId: dataSetIds[0] },
        { dataRange: "C1:C4", dataSetId: dataSetIds[1] },
      ],
    });
    expect(dataSetStyles).toMatchObject({
      [dataSetIds[0]]: { yAxisId: "y" },
      [dataSetIds[1]]: {},
    });
    const remove = document.querySelectorAll(".o-data-series .o-remove-selection")[1];
    await simulateClick(remove);
    const { dataSource: updatedDataSource, dataSetStyles: updatedDataSetStyles } =
      model.getters.getChartDefinition(chartId) as BarChartDefinition<string>;
    expect(updatedDataSource).toMatchObject({
      dataSets: [{ dataRange: "B1:B4", dataSetId: dataSetIds[0] }],
    });
    expect(updatedDataSetStyles).toMatchObject({
      [dataSetIds[0]]: {
        yAxisId: "y",
        backgroundColor: "#4EA7F2", // The color is added to keep colors consistent
      },
    });
  });

  test("Can remove an empty data series range", async () => {
    createTestChart("basicChart");
    await mountChartSidePanel();
    await simulateClick(".o-data-series .o-add-selection");
    await simulateClick(".o-data-series .o-add-selection");
    expect(document.querySelectorAll(".o-selection-input input")).toHaveLength(4);
    const element = document.querySelectorAll(".o-data-series input")[2];
    await setInputValueAndTrigger(element, "C1:C4");
    const remove = document.querySelectorAll(".o-data-series .o-remove-selection")[1];
    await simulateClick(remove);
    expect(document.querySelectorAll(".o-selection-input input")).toHaveLength(3);
  });

  test("Removing a data series only create a single history step", async () => {
    createChart(
      model,
      {
        type: "bar",
        ...toChartDataSource({
          dataSets: [{ dataRange: "B1" }, { dataRange: "C1" }],
        }),
      },
      chartId
    );
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    await openChartConfigSidePanel(model, env, chartId);
    await simulateClick(".o-data-series .o-remove-selection");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [{ dataRange: "C1", backgroundColor: "#EA6175", dataSetId: "1" }],
      })
    );
    expect(errorMessages()).toEqual([]);

    undo(model);
    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [
          { dataRange: "B1", dataSetId: "0" },
          { dataRange: "C1", dataSetId: "1" },
        ],
      })
    );

    undo(model);
    expect(model.getters.getFigures(model.getters.getActiveSheetId())).toHaveLength(0);
  });

  test("Custom design is kept when removing a data series", async () => {
    createTestChart("basicChart");
    updateChart(model, chartId, {
      ...toChartDataSource({
        dataSets: [
          {
            dataRange: "B1:B4",
            backgroundColor: "#FF0000",
            label: "serie_01",
            dataSetId: "serie_01",
          },
          {
            dataRange: "C1:C4",
            backgroundColor: "#00FF00",
            label: "serie_02",
            dataSetId: "serie_02",
          },
        ],
      }),
    });

    await mountChartSidePanel();
    const remove = document.querySelectorAll(".o-data-series .o-remove-selection")[0];
    await simulateClick(remove);
    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [
          {
            dataRange: "C1:C4",
            backgroundColor: "#00FF00",
            label: "serie_02",
            dataSetId: "serie_02",
          },
        ],
      })
    );
  });

  test("Defaults colors are correctly kept when removing data series", async () => {
    createTestChart("basicChart");
    updateChart(model, chartId, {
      ...toChartDataSource({
        dataSets: [
          { dataRange: "B1:B4", dataSetId: "0" },
          { dataRange: "C1:C4", dataSetId: "1" },
        ],
      }),
    });
    const colorsGenerator = new ColorGenerator(2); // default colors
    colorsGenerator.next(); // Skip the first color as it should be removed
    const secondColor = colorsGenerator.next();

    await mountChartSidePanel();
    const remove = document.querySelectorAll(".o-data-series .o-remove-selection")[0];
    await simulateClick(remove);
    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [{ dataRange: "C1:C4", backgroundColor: secondColor, dataSetId: "1" }],
      })
    );
  });

  test("Can add multiple ranges all in once", async () => {
    createTestChart("basicChart");
    await mountChartSidePanel();

    await simulateClick(".o-data-series .o-add-selection");
    const element = document.querySelectorAll(".o-data-series input")[1];
    await setInputValueAndTrigger(element, "C1:D4");
    await simulateClick(".o-data-series .o-selection-ok");
    const dataSetIds = getChartDataSource(model, chartId)?.dataSets.map((ds) => ds.dataSetId) ?? [];
    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [
          { dataRange: "B1:B4", yAxisId: "y", dataSetId: dataSetIds[0] },
          { dataRange: "C1:C4", dataSetId: dataSetIds[1] },
          { dataRange: "D1:D4", dataSetId: dataSetIds[2] },
        ],
      })
    );
    expect(fixture.querySelectorAll(".o-selection-input input").length).toEqual(4);
    expect(
      (fixture.querySelectorAll(".o-selection-input input")[0] as HTMLInputElement).value
    ).toBe("B1:B4");
    expect(
      (fixture.querySelectorAll(".o-selection-input input")[1] as HTMLInputElement).value
    ).toBe("C1:C4");
    expect(
      (fixture.querySelectorAll(".o-selection-input input")[2] as HTMLInputElement).value
    ).toBe("D1:D4");
  });

  test("Can add multiple ranges all in once with fullRow range", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
        title: { text: "old_title_1" },
      },
      chartId
    );
    await mountChartSidePanel();

    await simulateClick(".o-data-series .o-add-selection");
    const element = document.querySelectorAll(".o-data-series input")[1];
    await setInputValueAndTrigger(element, "1:2");
    await simulateClick(".o-data-series .o-selection-ok");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject(
      toChartDataSource({
        dataSets: [
          { dataRange: "1:1", dataSetId: expect.any(String) },
          { dataRange: "2:2", dataSetId: expect.any(String) },
        ],
      })
    );
  });

  test("Can add multiple ranges all in once with fullColumn range", async () => {
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [],
          labelRanges: ["A2:A4"],
        }),
        type: "line",
        title: { text: "old_title_1" },
      },
      chartId
    );
    await mountChartSidePanel();

    await simulateClick(".o-data-series .o-add-selection");
    const element = document.querySelectorAll(".o-data-series input")[1];
    await setInputValueAndTrigger(element, "A:B");
    await simulateClick(".o-data-series .o-selection-ok");
    const definition = model.getters.getChartDefinition(chartId) as BarChartDefinition<string>;
    const dataSetIds = getChartDataSource(model, chartId)?.dataSets.map((ds) => ds.dataSetId) ?? [];
    expect(definition).toMatchObject(
      toChartDataSource({
        dataSets: [
          { dataRange: "A:A", dataSetId: dataSetIds[0] },
          { dataRange: "B:B", dataSetId: dataSetIds[1] },
        ],
      })
    );
  });

  describe("Chart error messages appear and don't need to click confirm", () => {
    test.each([
      ["basicChart" as const, []],
      ["combo" as const, []],
    ])(
      "update %s with empty labels/baseline",
      async (chartType, expectedResults: CommandResult[]) => {
        createTestChart(chartType);
        await mountChartSidePanel();

        await simulateClick(".o-data-labels input");
        await setInputValueAndTrigger(".o-data-labels input", "");

        const expectedErrors = expectedResults.map((result) =>
          ChartTerms.Errors[result].toString()
        );

        expect(errorMessages()).toEqual(expectedErrors);
      }
    );

    test.each(SELECTION_INPUT_CHART_TYPES)(
      "update chart with valid dataset/keyValue/dataRange show confirm button",
      async (chartType) => {
        createTestChart(chartType);
        await mountChartSidePanel();

        await simulateClick(".o-data-series input");
        await setInputValueAndTrigger(".o-data-series input", "A1");
        expect(fixture.querySelectorAll(".o-data-series .o-selection-ok").length).toBe(1);
      }
    );

    test.each(SELECTION_INPUT_CHART_TYPES)(
      "update chart with invalid dataset/keyValue/dataRange disable confirm button",
      async (chartType) => {
        createTestChart(chartType);
        await mountChartSidePanel();

        await simulateClick(".o-data-series input");
        await setInputValueAndTrigger(".o-data-series input", "This is not valid");
        expect(fixture.querySelectorAll(".o-data-series .o-selection-ok[disabled]").length).toBe(1);
      }
    );

    test("does not update the chart with an invalid dataset", async () => {
      createTestChart("basicChart");
      await mountChartSidePanel();

      await simulateClick(".o-data-series input");
      await setInputValueAndTrigger(".o-data-series input", "A1:A10--");
      await focusAndKeyDown(".o-data-series input", { key: "Enter" });

      expect(model.getters.getChartDefinition(chartId)).toMatchObject(TEST_CHART_DATA.basicChart);
    });

    test.each(SELECTION_INPUT_CHART_TYPES)(
      "Clicking on reset button on dataset/keyValue/dataRange put back the last valid dataset/keyValue/dataRange",
      async (chartType) => {
        createTestChart(chartType);
        await mountChartSidePanel();

        await simulateClick(".o-data-series input");
        await setInputValueAndTrigger(".o-data-series input", "A1");
        await simulateClick(".o-data-series .o-selection-ok");

        await simulateClick(".o-data-series input");
        await setInputValueAndTrigger(".o-data-series input", "this is not valid");
        await simulateClick(".o-data-series .o-selection-ko");

        expect((fixture.querySelector(".o-data-series input") as HTMLInputElement).value).toBe(
          "A1"
        );
      }
    );

    test.each(["basicChart", "combo"] as const)(
      "resetting chart label works as expected",
      async (chartType) => {
        createTestChart(chartType);
        await mountChartSidePanel();

        await simulateClick(".o-data-labels input");
        await setInputValueAndTrigger(".o-data-labels input", "A1");
        await simulateClick(".o-data-labels .o-selection-ok");

        expect((fixture.querySelector(".o-data-labels input") as HTMLInputElement).value).toBe(
          "A1"
        );

        await simulateClick(".o-data-labels input");
        await setInputValueAndTrigger(".o-data-labels input", "this is not valid");
        await simulateClick(".o-data-labels .o-selection-ko");

        expect((fixture.querySelector(".o-data-labels input") as HTMLInputElement).value).toBe(
          "A1"
        );
      }
    );
  });

  test.each(["basicChart", "combo", "scorecard"] as const)(
    "Can open context menu on right click",
    async (chartType) => {
      createTestChart(chartType);
      await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
        model,
      }));
      triggerMouseEvent(".o-chart-container", "contextmenu");
      await nextTick();
      expect(document.querySelector(".o-menu")).not.toBeNull();
    }
  );

  test.each(SELECTION_INPUT_CHART_TYPES)(
    "Can edit a chart with empty main range without traceback",
    async (chartType) => {
      createTestChart(chartType);
      updateChart(model, chartId, {
        // @ts-ignore
        keyValue: undefined,
        dataRange: undefined,
        ...toChartDataSource({ dataSets: [] }),
      });
      await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
        model,
      }));
      await openChartConfigSidePanel(model, env, chartId);

      const input = fixture.querySelector(".o-selection input");
      await simulateClick(input);
      expect(fixture.querySelector(".o-figure")).toBeTruthy();
    }
  );

  test("Only yAxisId option is copied when spreading a range of a selection input", async () => {
    createChart(
      model,
      {
        type: "bar",
        ...toChartDataSource({
          dataSets: [
            { dataRange: "B1:B4", backgroundColor: "#FF0000", label: "MyLabel", yAxisId: "y1" },
          ],
        }),
      },
      chartId
    );
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    await openChartConfigSidePanel(model, env, chartId);
    await setInputValueAndTrigger(".o-data-series input", "B2:C4");
    await simulateClick(".o-data-series .o-selection-ok");
    const definition = model.getters.getChartDefinition(chartId) as BarChartDefinition<string>;
    const dataSetIds = getChartDataSource(model, chartId)?.dataSets.map((ds) => ds.dataSetId) ?? [];
    expect(definition).toMatchObject(
      toChartDataSource({
        dataSets: [
          {
            dataRange: "B2:B4",
            backgroundColor: "#FF0000",
            label: "MyLabel",
            yAxisId: "y1",
            dataSetId: dataSetIds[0],
          },
          { dataRange: "C2:C4", yAxisId: "y1", dataSetId: dataSetIds[1] },
        ],
      })
    );
  });

  test("Deleting the second chart after selecting it closes the side panel", async () => {
    createTestChart("basicChart", chartId);
    createTestChart("basicChart", "secondChartId");
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    await openChartConfigSidePanel(model, env, chartId);
    const sidePanelPlugin = getPlugin(SidePanelPlugin);
    const sheetId = model.getters.getActiveSheetId();

    const figures = model.getters.getFigures(sheetId);
    expect(sidePanelPlugin.mainPanelProps()?.chartId).toBe(chartId);
    expect(fixture.querySelector(".o-sidePanel")).not.toBeNull();

    selectFigure(model, figures[1].id);
    await nextTick();
    expect(sidePanelPlugin.mainPanelProps()?.chartId).toBe("secondChartId");
    expect(fixture.querySelector(".o-sidePanel")).not.toBeNull();

    deleteFigure(model, figures[1].id, sheetId);
    await nextTick();
    expect(sidePanelPlugin.isMainPanelOpen()).toBeFalsy();
    expect(fixture.querySelector(".o-sidePanel")).toBeNull();
  });

  describe("labelAsText", () => {
    test("labelAsText checkbox displayed for line charts with number dataset and labels", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, {
        type: "line",
        ...toChartDataSource({
          labelRanges: ["C2:C4"],
          dataSets: [{ dataRange: "B2:B4" }],
        }),
      });
      await mountChartSidePanel();

      expect(document.querySelector("input[name='labelsAsText']")).toBeTruthy();
    });

    test("labelAsText checkbox not displayed for pie charts", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, { type: "pie" });
      await mountChartSidePanel();

      expect(document.querySelector("input[name='labelsAsText']")).toBeFalsy();
    });

    test("labelAsText checkbox not displayed for bar charts", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, { type: "bar" });
      await mountChartSidePanel();

      expect(document.querySelector("input[name='labelsAsText']")).toBeFalsy();
    });

    test("labelAsText checkbox not displayed for text labels", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, { type: "line" });
      updateChart(model, chartId, {
        ...toChartDataSource({
          labelRanges: ["A2:A4"],
          dataSets: [{ dataRange: "B2:B4" }],
        }),
      });
      await mountChartSidePanel();

      expect(document.querySelector("input[name='labelsAsText']")).toBeFalsy();
    });

    test("labelAsText checkbox displayed for date labels", async () => {
      setFormat(model, "C2:C4", "m/d/yyyy");
      createTestChart("basicChart");
      updateChart(model, chartId, {
        type: "line",
        ...toChartDataSource({
          labelRanges: ["C2:C4"],
          dataSets: [{ dataRange: "B2:B4" }],
        }),
      });
      await mountChartSidePanel();

      expect(document.querySelector("input[name='labelsAsText']")).toBeTruthy();
    });

    test("labelAsText checkbox updates the chart", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, {
        type: "line",
        ...toChartDataSource({
          labelRanges: ["C2:C4"],
          dataSets: [{ dataRange: "B2:B4" }],
        }),
      });
      await mountChartSidePanel();

      expect(
        (model.getters.getChartDefinition(chartId) as LineChartDefinition<string>).labelsAsText
      ).toBeFalsy();

      await simulateClick("input[name='labelsAsText']");
      expect(
        (model.getters.getChartDefinition(chartId) as LineChartDefinition<string>).labelsAsText
      ).toBeTruthy();
    });

    test("labelAsText checkbox reset the x-axis boundaries", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, {
        type: "scatter",
        ...toChartDataSource({
          labelRanges: ["C2:C4"],
          dataSets: [{ dataRange: "B2:B4" }],
        }),
        axesDesign: {
          x: {
            min: 5,
            max: 10,
          },
        },
      });
      await mountChartSidePanel();

      expect(
        (model.getters.getChartDefinition(chartId) as LineChartDefinition<string>).axesDesign?.x
      ).toEqual({ min: 5, max: 10 });

      await simulateClick("input[name='labelsAsText']");
      expect(
        (model.getters.getChartDefinition(chartId) as LineChartDefinition<string>).axesDesign?.x
      ).toEqual({ min: undefined, max: undefined });
    });

    test("labelAsText checkbox not displayed for text labels with date format", async () => {
      createTestChart("basicChart");
      setFormat(model, "C2:C4", "m/d/yyyy");
      updateChart(model, chartId, {
        type: "line",
        ...toChartDataSource({
          labelRanges: ["A2:A4"],
          dataSets: [{ dataRange: "B2:B4" }],
        }),
      });
      await mountChartSidePanel();

      expect(document.querySelector("input[name='labelsAsText']")).toBeFalsy();
    });

    test("labelAsText checkbox not displayed for charts with empty labels", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, {
        type: "line",
        ...toChartDataSource({
          labelRanges: ["F2:F4"],
          dataSets: [{ dataRange: "B2:B4" }],
        }),
      });
      await mountChartSidePanel();

      expect(document.querySelector("input[name='labelsAsText']")).toBeFalsy();
    });

    test("Side panel correctly reacts to has_header checkbox check/uncheck (with only one point)", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, {
        type: "line",
        ...toChartDataSource({
          labelRanges: ["C2"],
          dataSets: [{ dataRange: "A1" }],
          dataSetsHaveTitle: false,
        }),
      });
      await mountChartSidePanel();

      const checkbox = document.querySelector<HTMLInputElement>("input[name='dataSetsHaveTitle']")!;
      expect(checkbox.checked).toBe(false);

      await simulateClick(checkbox);
      expect(checkbox.checked).toBe(true);
    });

    test("Side panel correctly reacts to has_header checkbox check/uncheck (with two datasets)", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, {
        type: "line",
        ...toChartDataSource({
          labelRanges: ["C2"],
          dataSets: [{ dataRange: "A1:A2" }, { dataRange: "A1" }],
          dataSetsHaveTitle: false,
        }),
      });
      await mountChartSidePanel();

      const checkbox = document.querySelector<HTMLInputElement>("input[name='dataSetsHaveTitle']")!;
      expect(checkbox.checked).toBe(false);

      expect(checkbox.checked).toBe(false);
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({
        ...toChartDataSource({
          dataSets: [{ dataRange: "A1:A2" }, { dataRange: "A1" }],
          dataSetsHaveTitle: false,
        }),
      });

      await simulateClick(checkbox);
      expect(checkbox.checked).toBe(true);
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({
        ...toChartDataSource({
          dataSets: [{ dataRange: "A1:A2" }, { dataRange: "A1" }],
          dataSetsHaveTitle: true,
        }),
      });

      await simulateClick(checkbox);
      expect(checkbox.checked).toBe(false);
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({
        ...toChartDataSource({
          dataSets: [{ dataRange: "A1:A2" }, { dataRange: "A1" }],
          dataSetsHaveTitle: false,
        }),
      });
    });
  });

  test.each([
    toChartDataSource({
      labelRanges: ["B2:B3"],
      dataSets: [{ dataRange: "C2:C3" }, { dataRange: "D2:D3" }, { dataRange: "F2:F3" }],
    }),
    toChartDataSource({
      labelRanges: ["B2:B4"],
      dataSets: [{ dataRange: "C2:C4" }, { dataRange: "D3:D4" }, { dataRange: "E2:E4" }],
    }),
    toChartDataSource({
      labelRanges: ["B2:B5"],
      dataSets: [{ dataRange: "C2:C4" }, { dataRange: "D2:D4" }, { dataRange: "E2:E4" }],
    }),
    toChartDataSource({
      labelRanges: ["B2:B3"],
      dataSets: [
        { dataRange: "Sheet1!C2:C3" },
        { dataRange: "Sheet2!D2:D3" },
        { dataRange: "Sheet1!E2:E3" },
      ],
    }),
  ])("Cannot flip non-contigous zone", async (definition: Partial<LineChartDefinition<string>>) => {
    createTestChart("basicChart");
    updateChart(model, chartId, {
      type: "line",
      ...definition,
    });
    await mountChartSidePanel();
    expect(document.querySelector(".o-split-by-columns")).toBeFalsy();
    expect(document.querySelector(".o-split-by-rows")).toBeFalsy();
  });

  test("Flipping datasetOrientation updates the chart", async () => {
    createTestChart("basicChart");
    updateChart(model, chartId, {
      type: "line",
      ...toChartDataSource({
        labelRanges: ["B2:B3"],
        dataSets: [
          { dataRange: "C2:C3" },
          { dataRange: "D2:D3" },
          { dataRange: "E2:E3" },
          { dataRange: "F2:F3" },
        ],
      }),
    });
    await mountChartSidePanel();

    const initialDataSource = getChartDataSource(model, chartId);

    await simulateClick(".o-split-by-rows");
    const definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition).toMatchObject(
      toChartDataSource({
        labelRanges: ["B2:F2"],
        dataSets: [{ dataRange: "B3:F3", dataSetId: expect.any(String) }],
      })
    );
    await simulateClick(".o-split-by-columns");
    // compare only dataSets dataRange to avoid dataSetId mismatch
    expect(
      getChartDataSource(model, chartId)?.dataSets.map(({ dataRange }) => ({ dataRange }))
    ).toEqual(initialDataSource?.dataSets.map(({ dataRange }) => ({ dataRange })));
  });

  test("Transposed dataset with only one series empties the chart label and keep the series", async () => {
    createTestChart("basicChart");
    updateChart(model, chartId, {
      type: "line",
      ...toChartDataSource({
        labelRanges: [],
        dataSets: [{ dataRange: "C2:C3" }],
      }),
    });
    await mountChartSidePanel();

    await simulateClick(".o-split-by-rows");
    let definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition).toMatchObject(
      toChartDataSource({
        labelRanges: ["C2"],
        dataSets: [{ dataRange: "C3", dataSetId: expect.any(String) }],
      })
    );
    await simulateClick(".o-split-by-columns");
    definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    expect(definition).toMatchObject(
      toChartDataSource({
        dataSets: [{ dataRange: "C2:C3", dataSetId: expect.any(String) }],
      })
    );
  });

  test("Can add multiple series in transposed dataset and keep the current orientation", async () => {
    createTestChart("basicChart");
    updateChart(model, chartId, {
      type: "line",
      ...toChartDataSource({
        labelRanges: [],
        dataSets: [{ dataRange: "B1:C4" }],
      }),
    });
    await mountChartSidePanel();

    await simulateClick(".o-split-by-rows");
    let definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    let dataSetIds = getChartDataSource(model, chartId)?.dataSets.map((ds) => ds.dataSetId) ?? [];
    expect(definition).toMatchObject(
      toChartDataSource({
        dataSets: [
          { dataRange: "B2:C2", dataSetId: dataSetIds[0] },
          { dataRange: "B3:C3", dataSetId: dataSetIds[1] },
          { dataRange: "B4:C4", dataSetId: dataSetIds[2] },
        ],
      })
    );
    await simulateClick(".o-data-series .o-add-selection");
    const element = document.querySelectorAll(".o-data-series input")[3];
    await setInputValueAndTrigger(element, "D2:E4");
    await simulateClick(".o-data-series .o-selection-ok");
    definition = model.getters.getChartDefinition(chartId) as LineChartDefinition<string>;
    dataSetIds = getChartDataSource(model, chartId)?.dataSets.map((ds) => ds.dataSetId) ?? [];
    expect(definition).toMatchObject(
      toChartDataSource({
        dataSets: [
          { dataRange: "B2:C2", dataSetId: dataSetIds[0] },
          { dataRange: "B3:C3", dataSetId: dataSetIds[1] },
          { dataRange: "B4:C4", dataSetId: dataSetIds[2] },
          { dataRange: "D2:E2", dataSetId: dataSetIds[3] },
          { dataRange: "D3:E3", dataSetId: dataSetIds[4] },
          { dataRange: "D4:E4", dataSetId: dataSetIds[5] },
        ],
      })
    );
  });

  test.each<ChartType>(["bar", "line", "waterfall", "radar", "calendar"])(
    "showValues checkbox updates the chart",
    async (type: ChartType) => {
      createTestChart(type);
      await mountChartSidePanel();
      await openChartDesignSidePanel(model, env, fixture, chartId);

      expect(model.getters.getChartDefinition(chartId)["showValues"]).toBeFalsy();

      let options = getChartConfiguration(model, chartId).options;
      expect(options.plugins.chartShowValuesPlugin.showValues).toBeFalsy();

      await simulateClick("input[name='showValues']");
      expect(model.getters.getChartDefinition(chartId)["showValues"]).toBeTruthy();

      options = getChartConfiguration(model, chartId).options;
      expect(options.plugins.chartShowValuesPlugin.showValues).toBeTruthy();
    }
  );

  test("showTotalLine checkbox updates stacked bar charts", async () => {
    createChart(
      model,
      {
        type: "bar",
        stacked: false,
        ...toChartDataSource({
          dataSets: [{ dataRange: "B1:B4" }, { dataRange: "C1:C4" }],
          labelRanges: ["A2:A4"],
          dataSetsHaveTitle: true,
        }),
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);

    expect(fixture.querySelector("input[name='showTotalLine']")).toBeNull();

    updateChart(model, chartId, { stacked: true });
    await nextTick();
    const checkbox = fixture.querySelector("input[name='showTotalLine']") as HTMLInputElement;
    expect(checkbox).not.toBeNull();
    expect(checkbox.checked).toBe(false);

    await simulateClick("input[name='showTotalLine']");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({ showTotalLine: true });
    expect(getChartConfiguration(model, chartId).data.datasets.at(-1)).toMatchObject({
      label: "Sum",
      type: "line",
    });
  });

  test.each<ChartType>(["line", "combo", "radar"])(
    "show data marker checkbox updates the chart",
    async (type: ChartType) => {
      createTestChart("bar");
      await mountChartSidePanel();
      await changeChartType(type);
      await openChartDesignSidePanel(model, env, fixture, chartId);

      expect(model.getters.getChartDefinition(chartId)["hideDataMarkers"]).toBe(undefined);

      let datasets = getChartConfiguration(model, chartId).data.datasets;
      expect(datasets[0].pointRadius).toBe(LINE_DATA_POINT_RADIUS);

      await simulateClick("input[name='showDataMarkers']");

      expect(model.getters.getChartDefinition(chartId)["hideDataMarkers"]).toBe(true);
      datasets = getChartConfiguration(model, chartId).data.datasets;
      expect(datasets[0].pointRadius).toBe(0);

      await simulateClick("input[name='showDataMarkers']");
      expect(model.getters.getChartDefinition(chartId)["hideDataMarkers"]).toBe(false);
    }
  );

  test.each<ChartType>(["bar", "line", "waterfall", "treemap", "sunburst"])(
    "humanizeNumbers checkbox updates the %s chart",
    async (type: ChartType) => {
      createTestChart(type);
      await mountChartSidePanel();
      await openChartDesignSidePanel(model, env, fixture, chartId);

      expect(model.getters.getChartDefinition(chartId).humanize).toBe(true);

      await simulateClick("input[name='humanizeNumbers']");
      expect(model.getters.getChartDefinition(chartId).humanize).toBe(false);
    }
  );

  test("Deleting a dataset and undo restores the exact same definition", async () => {
    createChart(
      model,
      {
        type: "combo",
        ...toChartDataSource({
          dataSets: [
            { dataRange: "A1", type: "line" },
            { dataRange: "B1", type: "bar" },
          ],
        }),
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartConfigSidePanel(model, env, chartId);
    const before = deepCopy(model.getters.getChartDefinition(chartId));
    await simulateClick(fixture.querySelectorAll(".o-data-series .o-remove-selection")[1]);
    undo(model);
    const after = model.getters.getChartDefinition(chartId);
    expect(after).toEqual(before);
  });

  test("Deleting a dataset then switching chart type do not restore the deleted dataset", async () => {
    createChart(
      model,
      {
        type: "combo",
        ...toChartDataSource({
          dataSets: [
            { dataRange: "A1", type: "line" },
            { dataRange: "B1", type: "bar" },
          ],
        }),
      },
      chartId
    );
    await mountChartSidePanel();
    await openChartConfigSidePanel(model, env, chartId);

    // Switch to bar (saves context with 2 datasets)
    await changeChartType("bar");
    await simulateClick(fixture.querySelectorAll(".o-data-series .o-remove-selection")[1]);

    // Switch to column -> the deleted dataset should not come back
    await changeChartType("column");
    const def = model.getters.getChartDefinition(chartId);
    expect(def).toMatchObject(
      toChartDataSource({
        dataSets: [{ dataRange: "A1" }],
      })
    );
  });

  describe("aggregate", () => {
    test.each(["bar", "pie", "line", "scatter", "combo"] as const)(
      "aggregate checkbox is checked for string-count charts",
      async (type: "bar" | "pie" | "line" | "scatter" | "combo") => {
        setCellContent(model, "A1", "London");
        setCellContent(model, "A2", "Berlin");
        setCellContent(model, "A3", "Paris");
        setCellContent(model, "A4", "Paris");
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [{ dataRange: "K1:K6" }],
              labelRanges: ["K1:K6"],
              dataSetsHaveTitle: false,
            }),
            aggregated: true,
            legendPosition: "top",
            type,
            title: { text: "" },
          },
          chartId,
          sheetId
        );
        await mountChartSidePanel();

        const checkbox = document.querySelector("input[name='aggregated']") as HTMLInputElement;
        expect(checkbox.checked).toBe(true);
      }
    );

    test("aggregate value is kept when changing chart type", async () => {
      createTestChart("basicChart");
      updateChart(model, chartId, { aggregated: true, type: "pie" });
      await mountChartSidePanel();

      for (const chartType of ["bar", "line", "scatter", "pie"] as const) {
        await changeChartType(chartType);
        const checkbox = document.querySelector("input[name='aggregated']") as HTMLInputElement;
        expect(checkbox.checked).toBe(true);
      }
    });

    test("dataSetsHaveTitle value is kept when changing to a chart without aggregate option then back again", async () => {
      createTestChart("basicChart");
      updateChartDataSource(model, chartId, { dataSetsHaveTitle: true });
      updateChart(model, chartId, { type: "pie" });
      await mountChartSidePanel();
      let checkbox = document.querySelector("input[name='dataSetsHaveTitle']") as HTMLInputElement;
      expect(checkbox.checked).toBe(true);

      await changeChartType("gauge");
      expect(document.querySelector("input[name='dataSetsHaveTitle']")).toBeFalsy();

      await changeChartType("pie");
      checkbox = document.querySelector("input[name='dataSetsHaveTitle']") as HTMLInputElement;
      expect(checkbox.checked).toBe(true);
    });

    test("Context creation is not shared between charts", async () => {
      createChart(model, { type: "line" }, "chart1");
      createTestChart("scorecard", "chart2");

      await mountChartSidePanel("chart1");
      await click(fixture, "input[name='cumulative']");
      expect(model.getters.getChartDefinition("chart1")["cumulative"]).toBe(true);
      await changeChartType("bar"); // save chart1 context creation the side panel plugin

      const figure2id = model.getters.getFigureIdFromChartId("chart2")!;
      selectFigure(model, figure2id);
      await nextTick();
      await changeChartType("line");
      // check that chart2 cumulative option is the line chart default (undefined) and not the chart1 value
      expect(model.getters.getChartDefinition("chart2")["cumulative"]).toBe(undefined);
    });

    test("Chart datasets are kept when switching from a bar to a chart accepting a single dataset then back to a bar chart", async () => {
      createChart(model, {
        type: "bar",
        ...toChartDataSource({ dataSets: [{ dataRange: "A1" }, { dataRange: "B1" }] }),
      });
      const chartId = model.getters.getChartIds(sheetId)[0];
      await mountChartSidePanel(chartId);

      await changeChartType("gauge");
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({ metric: "=A1" });

      await changeChartType("bar");
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({
        ...toChartDataSource({
          dataSets: [{ dataRange: "A1" }, { dataRange: "B1" }],
        }),
      });
    });

    test("Gauge section rule is kept when switching to another chart type then back to gauge", async () => {
      const sectionRule = { ...TEST_CHART_DATA.gauge.sectionRule, rangeMax: "500" };
      createGaugeChart(model, { ...TEST_CHART_DATA.gauge, sectionRule }, chartId);
      await mountChartSidePanel(chartId);

      await changeChartType("bar");
      await changeChartType("gauge");
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({ sectionRule });
    });

    test("Chart datasets from old chart type are discarded as soon as a dataset is changed in the new type", async () => {
      createChart(model, {
        type: "bar",
        ...toChartDataSource({ dataSets: [{ dataRange: "A1" }, { dataRange: "B1" }] }),
      });
      const chartId = model.getters.getChartIds(sheetId)[0];
      await mountChartSidePanel(chartId);

      await changeChartType("pie");
      updateChart(model, chartId, { ...toChartDataSource({ dataSets: [{ dataRange: "C1" }] }) });
      await nextTick();

      await changeChartType("bar");
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1" }],
        }),
      });
    });

    test("Scorecard formula is kept when switching to another chart type and back", async () => {
      createScorecardChart(model, { keyValue: "=A1+22", baseline: "=B1+22" }, chartId);
      await mountChartSidePanel(chartId);

      await changeChartType("bar");
      await changeChartType("scorecard");

      expect(model.getters.getChartDefinition(chartId)).toMatchObject({
        keyValue: "=A1+22",
        baseline: "=B1+22",
      });
    });

    test("Label range is not wrongly restored when switching from a chart with a label range to a scorecard then to another chart", async () => {
      createChart(
        model,
        {
          type: "line",
          ...toChartDataSource({ dataSets: [{ dataRange: "A1" }], labelRanges: ["B3"] }),
        },
        chartId
      );
      await mountChartSidePanel(chartId);
      await openChartConfigSidePanel(model, env, chartId);

      await changeChartType("scorecard");
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({ baseline: "=B3" });

      await editStandaloneComposer(".o-data-labels .o-composer", "=A1+22");
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({ baseline: "=A1+22" });

      await changeChartType("line");
      expect(model.getters.getChartDefinition(chartId)).toMatchObject(
        toChartDataSource({ dataSets: [{ dataRange: "A1" }], labelRanges: undefined })
      );
    });
  });

  describe("trend line", () => {
    beforeEach(() => {
      //prettier-ignore
      setGrid(model, {
        A1: "1", B1: "1",
        A2: "2", B2: "4",
        A3: "3", B3: "27",
        A4: "4", B4: "64",
      });
    });
    test.each(["bar", "line", "scatter", "combo"] as const)(
      "trend line check/uncheck",
      async (type: "bar" | "line" | "scatter" | "combo") => {
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [{ dataRange: "B1:B4" }],
              labelRanges: ["A1:A4"],
              dataSetsHaveTitle: false,
            }),
            type,
          },
          chartId,
          sheetId
        );
        await mountChartSidePanel(chartId);
        await openChartDesignSidePanel(model, env, fixture, chartId);

        const checkbox = document.querySelector("input[name='showTrendLine']") as HTMLInputElement;
        expect(checkbox.checked).toBe(false);
        let runtime = model.getters.getChartRuntime(chartId) as BarChartRuntime;
        expect(runtime.chartJsConfig.data.datasets.length).toEqual(1);

        await simulateClick(checkbox);
        let definition = model.getters.getChartDefinition(
          chartId
        ) as ChartDefinitionWithDataSource<string>;
        expect(Object.values(definition.dataSetStyles)[0].trend).toEqual({
          type: "polynomial",
          order: 1,
          display: true,
        });
        runtime = model.getters.getChartRuntime(chartId) as BarChartRuntime;
        expect(runtime.chartJsConfig.data.datasets.length).toEqual(2);

        await simulateClick(checkbox);
        definition = model.getters.getChartDefinition(
          chartId
        ) as ChartDefinitionWithDataSource<string>;
        expect(Object.values(definition.dataSetStyles)[0].trend).toEqual({
          type: "polynomial",
          order: 1,
          display: false,
        });
        runtime = model.getters.getChartRuntime(chartId) as BarChartRuntime;
        expect(runtime.chartJsConfig.data.datasets.length).toEqual(1);
      }
    );

    test.each(["bar", "line", "scatter", "combo"] as const)(
      "Can change trend type",
      async (type: "bar" | "line" | "scatter" | "combo") => {
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [
                { dataRange: "B1:B4", trend: { type: "polynomial", order: 3, display: true } },
              ],
              labelRanges: ["A1:A4"],
              dataSetsHaveTitle: false,
            }),
            type,
          },
          chartId,
          sheetId
        );
        await mountChartSidePanel(chartId);
        await openChartDesignSidePanel(model, env, fixture, chartId);

        let definition = model.getters.getChartDefinition(
          chartId
        ) as ChartDefinitionWithDataSource<string>;
        expect(definition).toMatchObject(
          toChartDataSource({
            dataSets: [
              { dataRange: "B1:B4", trend: { type: "polynomial", order: 3, display: true } },
            ],
            labelRanges: ["A1:A4"],
            dataSetsHaveTitle: false,
          })
        );

        for (const trendType of ["exponential", "logarithmic", "linear", "trailingMovingAverage"]) {
          await editSelectComponent(".trend-type-selector", trendType);
          definition = model.getters.getChartDefinition(
            chartId
          ) as ChartDefinitionWithDataSource<string>;
          if (trendType === "linear") {
            expect(Object.values(definition.dataSetStyles)[0].trend?.type).toEqual("polynomial");
            expect(Object.values(definition.dataSetStyles)[0].trend?.order).toEqual(1);
          } else {
            expect(Object.values(definition.dataSetStyles)[0].trend?.type).toEqual(trendType);
          }
        }
      }
    );

    test.each(["bar", "line", "scatter", "combo"] as const)(
      "Can change polynome degree",
      async (type: "bar" | "line" | "scatter" | "combo") => {
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [
                { dataRange: "B1:B4", trend: { type: "polynomial", order: 3, display: true } },
              ],
              labelRanges: ["A1:A4"],
              dataSetsHaveTitle: false,
            }),
            type,
          },
          chartId,
          sheetId
        );
        await mountChartSidePanel(chartId);
        await openChartDesignSidePanel(model, env, fixture, chartId);

        let definition = model.getters.getChartDefinition(
          chartId
        ) as ChartDefinitionWithDataSource<string>;
        expect(Object.values(definition.dataSetStyles)[0].trend).toEqual({
          type: "polynomial",
          order: 3,
          display: true,
        });

        await editSelectComponent(".trend-order-input", "2");
        definition = model.getters.getChartDefinition(
          chartId
        ) as ChartDefinitionWithDataSource<string>;
        expect(Object.values(definition.dataSetStyles)[0].trend?.order).toEqual(2);
      }
    );

    test.each(["bar", "line", "scatter", "combo"] as const)(
      "Can change moving average window size",
      async (type: "bar" | "line" | "scatter" | "combo") => {
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [
                {
                  dataRange: "B1:B4",
                  trend: { type: "trailingMovingAverage", window: 2, display: true },
                },
              ],
              labelRanges: ["A1:A4"],
              dataSetsHaveTitle: false,
            }),
            type,
          },
          chartId,
          sheetId
        );
        await mountChartSidePanel(chartId);
        await openChartDesignSidePanel(model, env, fixture, chartId);

        let definition = model.getters.getChartDefinition(
          chartId
        ) as ChartDefinitionWithDataSource<string>;
        expect(Object.values(definition.dataSetStyles)[0].trend).toEqual({
          type: "trailingMovingAverage",
          window: 2,
          display: true,
        });

        await setInputValueAndTrigger(".trend-window-input", "3");
        await nextTick();
        definition = model.getters.getChartDefinition(
          chartId
        ) as ChartDefinitionWithDataSource<string>;
        expect(Object.values(definition.dataSetStyles)[0].trend?.window).toEqual(3);
      }
    );

    test.each(["bar", "line", "scatter", "combo"] as const)(
      "Polynomial degree choices are limited by the number of points",
      async (type: "bar" | "line" | "scatter" | "combo") => {
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [
                { dataRange: "B1:B5", trend: { type: "polynomial", order: 3, display: true } },
              ],
              labelRanges: ["A1:A5"],
              dataSetsHaveTitle: false,
            }),
            type,
          },
          chartId,
          sheetId
        );
        await mountChartSidePanel(chartId);
        await openChartDesignSidePanel(model, env, fixture, chartId);

        await simulateClick(".trend-order-input");
        const options = [
          ...fixture.querySelectorAll<HTMLOptionElement>(".o-popover .o-select-option"),
        ];
        expect(options.map((o) => o.dataset.id)).toEqual(["1", "2", "3", "4"]);
      }
    );

    test.each(["bar", "line", "scatter", "combo"] as const)(
      "Can change trend line color",
      async (type: "bar" | "line" | "scatter" | "combo") => {
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [
                {
                  dataRange: "B1:B4",
                  trend: { type: "polynomial", order: 3, display: true },
                  backgroundColor: "#ff0000",
                },
              ],
              labelRanges: ["A1:A4"],
              dataSetsHaveTitle: false,
            }),
            type,
          },
          chartId,
          sheetId
        );
        await mountChartSidePanel(chartId);
        await openChartDesignSidePanel(model, env, fixture, chartId);

        let runtime = model.getters.getChartRuntime(chartId) as BarChartRuntime;
        expect(runtime.chartJsConfig.data.datasets[1].borderColor).toBe("#FF8080");

        const color_menu = fixture.querySelectorAll(".o-round-color-picker-button")[2];
        await click(color_menu);
        await click(fixture, ".o-color-picker-line-item[data-color='#EFEFEF'");

        runtime = model.getters.getChartRuntime(chartId) as BarChartRuntime;
        expect(runtime.chartJsConfig.data.datasets[1].borderColor).toBe("#EFEFEF");
      }
    );

    test("Trend line is not in the choice of data series to edit", async () => {
      const trend: TrendConfiguration = { type: "polynomial", order: 3, display: true };
      createChart(
        model,
        {
          type: "line",
          ...toChartDataSource({
            dataSets: [{ dataRange: "E1:E4", trend }],
            dataSetsHaveTitle: false,
          }),
        },
        chartId
      );
      await mountChartSidePanel(chartId);
      await openChartDesignSidePanel(model, env, fixture, chartId);

      await simulateClick(".data-series-selector");
      const dataSeries = fixture.querySelectorAll(".o-select-option");
      expect(dataSeries.length).toBe(1);
      expect(dataSeries[0]).toHaveText("Series 1");
    });
  });

  test("When a figure is selected, pressing Ctrl+A will not propagate to the grid to select all cells", async () => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    selectCell(model, "A1");
    createTestChart("gauge", undefined, { figureId: "someuuid" });
    await nextTick();

    await simulateClick(".o-figure");
    await keyDown({ key: "A", ctrlKey: true });

    expect(model.getters.getSelectedFigureIds()).toEqual(["someuuid"]);
    expect(model.getters.getSelectedZone()).toEqual(toZone("A1"));
  });

  test("Can undo multiple times after pasting figure", async () => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    setCellContent(model, "D6", "HELLO");
    createTestChart("gauge", undefined, { figureId: "someuuid" });
    await nextTick();
    selectFigure(model, "someuuid");
    await nextTick();

    copy(model);
    await simulateClick(".o-grid-overlay", 0, 0);
    paste(model, "A1");
    await nextTick();

    await keyDown({ key: "Z", ctrlKey: true });
    expect(model.getters.getChartIds(sheetId)).toHaveLength(1);

    await keyDown({ key: "Y", ctrlKey: true });
    expect(model.getters.getChartIds(sheetId)).toHaveLength(2);

    await keyDown({ key: "Z", ctrlKey: true });
    await keyDown({ key: "Z", ctrlKey: true });
    expect(model.getters.getChartIds(sheetId)).toHaveLength(0);

    await keyDown({ key: "Z", ctrlKey: true });
    expect(getCellContent(model, "D6")).toEqual("");
  });

  test("Pie chart border color matches the background color", async () => {
    createTestChart("basicChart");
    updateChart(model, chartId, { type: "pie", background: "#FF0000" });
    const runtime = model.getters.getChartRuntime(chartId) as PieChartRuntime;
    expect(runtime.chartJsConfig.data?.datasets?.[0].borderColor).toBe("#FF0000");
  });

  test("Chart is re-rendered if its label format change", async () => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    const updateChart = jest.spyOn((window as any).Chart.prototype, "update");
    createTestChart("basicChart");
    await nextTick();
    setCellFormat(model, "B2", "#,##0.00");
    await nextTick();
    expect(updateChart).toHaveBeenCalled();
  });

  test("Chart is re-rendered once if window.devicePixelRatio changes", async () => {
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
    const updateChart = jest.spyOn((window as any).Chart.prototype, "update");
    createTestChart("basicChart");
    await nextTick();
    expect(updateChart).not.toHaveBeenCalled();
    const devicePixelRatioPlugin = getPlugin(DevicePixelRatioPlugin);
    const originalDevicePixelRatio = window.devicePixelRatio;
    registerCleanup(() => (window.devicePixelRatio = originalDevicePixelRatio));
    window.devicePixelRatio = 2;
    // In practice this is triggered by MediaQueryList changes, which is not supported in JSDOM
    devicePixelRatioPlugin.devicePixelRatio.set(2);
    await nextTick();
    expect(updateChart).toHaveBeenCalled();
  });

  test("Cannot change series axis on horizontal bar chart", async () => {
    createChart(model, { type: "bar", horizontal: true }, chartId);
    await mountChartSidePanel();
    await openChartDesignSidePanel(model, env, fixture, chartId);
    expect(fixture.querySelector(".o-vertical-axis-selection ")).toBeNull();
  });
});

describe("charts with multiple sheets", () => {
  beforeEach(async () => {
    mockChartData = mockChart();
    const data = {
      sheets: [
        {
          name: "Sheet1",
          cells: {
            B1: "first dataset",
            B2: "12",
            B3: "13",
            B4: "14",
            C1: "second dataset",
            C2: "2",
            C3: "3",
            C4: "4",
            A2: "Emily Anderson (Emmy)",
            A3: "Sophie Allen (Saffi)",
            A4: "Chloe Adams",
          },
        },
        {
          name: "Sheet2",
          figures: [
            {
              id: chartId,
              tag: "chart",
              width: 400,
              height: 300,
              col: 0,
              row: 0,
              offset: {
                x: 100,
                y: 100,
              },
              data: {
                chartId,
                type: "line",
                title: { text: "demo chart" },
                ...toChartDataSource({
                  labelRanges: ["Sheet1!A2:A4"],
                  dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
                  dataSetsHaveTitle: true,
                }),
                background: "#FFFFFF",
              },
            },
            {
              id: "2",
              tag: "chart",
              width: 400,
              height: 300,
              col: 0,
              row: 0,
              offset: {
                x: 500,
                y: 300,
              },
              data: {
                chartId: "2",
                type: "scorecard",
                title: { text: "demo scorecard" },
                baseline: "=Sheet1!A2:A4",
                keyValue: "=Sheet1!B1:B4",
              },
            },
          ],
        },
      ],
    };
    model = new Model(data);
    await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
      model,
    }));
  });

  test("delete sheet containing chart data does not crash", async () => {
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet1");
    deleteSheet(model, model.getters.getActiveSheetId());
    const runtimeChart = model.getters.getChartRuntime(chartId);
    expect(runtimeChart).toBeDefined();
    await nextTick();
    expect(fixture.querySelector(".o-chart-container")).not.toBeNull();
  });
});

describe("Default background on runtime tests", () => {
  beforeEach(() => {
    model = new Model();
  });

  test("Creating a 'basicChart' without background should have white background on runtime", async () => {
    createChart(
      model,
      { type: "bar", ...toChartDataSource({ dataSets: [{ dataRange: "A1" }] }) },
      chartId,
      sheetId
    );
    expect(model.getters.getChartDefinition(chartId)?.background).toBeUndefined();
    const runtime = model.getters.getChartRuntime(chartId) as BarChartRuntime;
    expect(runtime.chartJsConfig.options?.plugins?.background?.color).toBe("#FFFFFF");
  });

  test("Creating a 'basicChart' without background and updating its type should have default background on runtime", async () => {
    createChart(
      model,
      { type: "bar", ...toChartDataSource({ dataSets: [{ dataRange: "A1" }] }) },
      chartId,
      sheetId
    );
    updateChart(model, chartId, { type: "line" }, sheetId);
    const runtime = model.getters.getChartRuntime(chartId) as BarChartRuntime;
    expect(model.getters.getChartDefinition(chartId)?.background).toBeUndefined();
    expect(runtime.chartJsConfig.options?.plugins?.background?.color).toBe("#FFFFFF");
  });

  test("Creating a 'basicChart' on a single cell with style and converting into scorecard should have cell background as chart background", () => {
    setFormatting(model, "A1", { fillColor: "#FA0000" }, sheetId);
    createChart(
      model,
      { type: "bar", ...toChartDataSource({ dataSets: [{ dataRange: "A1" }] }) },
      chartId,
      sheetId
    );
    updateChart(model, chartId, { type: "scorecard", keyValue: "=A1" }, sheetId);
    const runtime = model.getters.getChartRuntime(chartId) as ScorecardChartRuntime;
    expect(model.getters.getChartDefinition(chartId)?.background).toBeUndefined();
    expect(runtime.background).toBe("#FA0000");
  });
});

test("ChartJS charts are correctly destroyed on chart deletion", async () => {
  model = new Model();
  await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
    model,
  }));
  createChart(
    model,
    { type: "bar", ...toChartDataSource({ dataSets: [{ dataRange: "A1" }] }) },
    chartId
  );
  await nextTick();
  const spyDelete = jest.spyOn((window as any).Chart.prototype, "destroy");
  const figureId = model.getters.getFigureIdFromChartId(chartId);
  deleteFigure(model, figureId);
  await nextTick();
  expect(spyDelete).toHaveBeenCalled();
});

test("ChartJS charts are correctly destroyed and re-created when runtime change type but definition do not", async () => {
  model = new Model();
  await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
    model,
  }));

  createChart(model, { type: "pie", isDoughnut: false }, chartId);
  expect(model.getters.getChartDefinition(chartId).type).toEqual("pie");
  expect(model.getters.getChartRuntime(chartId)).toMatchObject({
    chartJsConfig: { type: "pie" },
  });
  await nextTick();
  const spyConstructor = jest.spyOn((window as any).Chart.prototype, "constructorMock");
  const spyDelete = jest.spyOn((window as any).Chart.prototype, "destroy");

  updateChart(model, chartId, { isDoughnut: true }, sheetId);
  expect(model.getters.getChartDefinition(chartId).type).toEqual("pie");
  expect(model.getters.getChartRuntime(chartId)).toMatchObject({
    chartJsConfig: { type: "doughnut" },
  });

  await nextTick();
  expect(spyDelete).toHaveBeenCalled();
  expect(spyConstructor).toHaveBeenCalled();
});

test("ChartJS charts extensions are loaded when mounting a spreadsheet, are only loaded once, and removed on unmount", async () => {
  window.Chart.registry.plugins["items"] = [];
  model = new Model();
  const spyRegister = jest.spyOn(window.Chart, "register");
  const spyUnregister = jest.spyOn(window.Chart, "unregister");
  createChart(model, { type: "bar" }, chartId);
  await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
    model,
  }));
  const numberOfExtensions = window.Chart.registry.plugins["items"].length;
  expect(spyRegister).toHaveBeenCalledTimes(numberOfExtensions);
  expect(window.Chart.registry.plugins["items"].map((i) => i.id)).toMatchObject([
    "chartShowValuesPlugin",
    "o-spreadsheet-minor-gridlines",
    "waterfallLinesPlugin",
    "funnel", // Funnel controller
    "funnel", // Funnel element
    "sunburstLabelsPlugin",
    "sunburstHoverPlugin",
    "chartColorScalePlugin",
    "calendar", // Calendar controller
    "zoomWindowPlugin",
    "background",
    "chartGeoPlugin",
    "chartGroupedLabelsPlugin",
  ]);

  createChart(model, { type: "line" }, "chart2");
  await nextTick();
  expect(spyRegister).toHaveBeenCalledTimes(numberOfExtensions);

  app.destroy();
  await nextTick();
  expect(spyUnregister).toHaveBeenCalledTimes(numberOfExtensions);
  expect(window.Chart.registry.plugins["items"]).toEqual([]);
});

describe("Change chart type", () => {
  beforeEach(() => {
    model = new Model();
  });

  test.each(["bar", "line"] as const)(
    "Can change chart type between simple and stacked %s",
    async (type) => {
      const uiType = type === "bar" ? "column" : type;
      createChart(model, { type }, chartId);
      await mountChartSidePanel(chartId);

      const select = fixture.querySelector(".o-type-selector") as HTMLDivElement;
      const stackedCheckbox = fixture.querySelector("input[name='stacked']") as HTMLInputElement;
      expect(select.textContent).toBe(chartSubtypeRegistry.get(uiType).displayName.toString());
      expect(stackedCheckbox.checked).toBe(false);

      await changeChartType("stacked_" + uiType);
      expect(select.textContent).toBe(
        chartSubtypeRegistry.get("stacked_" + uiType).displayName.toString()
      );
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({ type, stacked: true });
      expect(stackedCheckbox.checked).toBe(true);

      await click(stackedCheckbox);
      expect(stackedCheckbox.checked).toBe(false);
      expect(select.textContent).toBe(chartSubtypeRegistry.get(uiType).displayName.toString());
      expect(model.getters.getChartDefinition(chartId)).toMatchObject({ type, stacked: false });
    }
  );

  test("Change chart type to sunburst for the first time does not result in empty chart", async () => {
    createChart(
      model,
      { type: "bar", ...toChartDataSource({ dataSets: [{ dataRange: "A1:A4" }] }) },
      chartId
    );
    await mountChartSidePanel(chartId);

    await changeChartType("sunburst");
    await nextTick();

    const definition = model.getters.getChartDefinition(chartId);
    expect(definition.dataSource).toMatchObject({
      labelRanges: ["A1:A4"],
    });
  });

  test("When changing chart type from hierarchical to bar, the label range is not lost", async () => {
    createChart(
      model,
      { type: "sunburst", ...toChartDataSource({ dataSets: [{ dataRange: "A1:A4" }] }) },
      chartId
    );
    await mountChartSidePanel(chartId);

    await changeChartType("bar");
    await nextTick();

    const definition = model.getters.getChartDefinition(chartId);
    expect(definition.dataSource).toMatchObject({
      labelRanges: ["A1:A4"],
    });
  });

  test("When changing chart type from hierarchical to bar, all label ranges are preserved", async () => {
    // Treemap semantics: dataSets = hierarchy/category columns, labelRanges[0] = value column
    // Create with 1 hierarchy column so the panel can mount
    createChart(
      model,
      {
        type: "treemap",
        ...toChartDataSource({
          dataSets: [{ dataRange: "A1:A4" }],
          labelRanges: ["C1:C4"],
        }),
      },
      chartId
    );
    await mountChartSidePanel(chartId);

    // Add a second hierarchy column via model
    updateChart(model, chartId, {
      dataSource: {
        type: "range",
        dataSets: [
          { dataRange: "A1:A4", dataSetId: "0" },
          { dataRange: "B1:B4", dataSetId: "1" },
        ],
        dataSetsHaveTitle: false,
        labelRanges: ["C1:C4"],
      },
    });
    await nextTick();

    await changeChartType("bar");
    await nextTick();

    expect(getChartDataSource(model, chartId)?.labelRanges).toEqual(["A1:A4", "B1:B4"]);
  });

  test("Can change chart type between bar and horizontal bar chart", async () => {
    createChart(model, { type: "bar", horizontal: false }, chartId);
    await mountChartSidePanel(chartId);
    const select = fixture.querySelector(".o-type-selector") as HTMLDivElement;

    updateChart(model, chartId, { horizontal: true }, sheetId);
    await nextTick();
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({ horizontal: true });
    expect(select.textContent).toBe("Bar");

    await changeChartType("column");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({ horizontal: false });
    expect(select.textContent).toBe("Column");
  });

  test("Can change chart type between pie and doughnut chart", async () => {
    createChart(model, { type: "pie", isDoughnut: false }, chartId);
    await mountChartSidePanel(chartId);
    const select = fixture.querySelector(".o-type-selector") as HTMLDivElement;

    updateChart(model, chartId, { isDoughnut: true }, sheetId);
    await nextTick();
    expect(model.getters.getChartRuntime(chartId)).toMatchObject({
      chartJsConfig: { type: "doughnut" },
    });
    expect(select.textContent).toBe("Doughnut");

    await changeChartType("pie");
    expect(model.getters.getChartRuntime(chartId)).toMatchObject({
      chartJsConfig: { type: "pie" },
    });
    expect(select.textContent).toBe("Pie");
  });

  test("Can change from (stacked)line to (stacked)area chart", async () => {
    createChart(model, { type: "line", stacked: false, fillArea: false }, chartId);
    await mountChartSidePanel(chartId);
    const select = fixture.querySelector(".o-type-selector") as HTMLDivElement;

    updateChart(model, chartId, { fillArea: true }, sheetId);
    await nextTick();
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      stacked: false,
      fillArea: true,
    });
    expect(select.textContent).toBe("Area");

    await changeChartType("stacked_area");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      stacked: true,
      fillArea: true,
    });
    expect(select.textContent).toBe("Stacked Area");

    updateChart(model, chartId, { fillArea: false }, sheetId);
    await nextTick();
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      stacked: true,
      fillArea: false,
    });
    expect(select.textContent).toBe("Stacked Line");
  });

  test("Changing chart type updates the stacked checkbox label accordingly", async () => {
    createChart(model, { type: "line" }, chartId);
    await mountChartSidePanel(chartId);

    expect(fixture.querySelector("label.o-checkbox")!.textContent).toBe("Stacked line chart");

    updateChart(model, chartId, { fillArea: true }, sheetId);
    await nextTick();
    expect(fixture.querySelector("label.o-checkbox")!.textContent).toBe("Stacked area chart");

    await changeChartType("bar");
    expect(fixture.querySelector("label.o-checkbox")!.textContent).toBe("Stacked bar chart");

    updateChart(model, chartId, { horizontal: false }, sheetId);
    await nextTick();
    expect(fixture.querySelector("label.o-checkbox")!.textContent).toBe("Stacked column chart");
  });

  test("Changing an empty bar chart to scorecard does not crash and leaves keyValue undefined", async () => {
    createChart(model, { type: "bar", ...toChartDataSource({ dataSets: [] }) }, chartId);
    await mountChartSidePanel(chartId);

    await changeChartType("scorecard");
    await nextTick();

    expect(fixture.querySelector(".o-chart")).toBeTruthy();

    const def = model.getters.getChartDefinition(chartId) as ScorecardChartDefinition;
    expect(def.type).toBe("scorecard");
    expect(def.keyValue).toBeUndefined();
  });

  test("Changing an empty bar chart to gauge does not crash and leaves data range undefined", async () => {
    createChart(model, { type: "bar", ...toChartDataSource({ dataSets: [] }) }, chartId);
    await mountChartSidePanel(chartId);

    await changeChartType("gauge");
    await nextTick();

    expect(fixture.querySelector(".o-chart")).toBeTruthy();

    const def = model.getters.getChartDefinition(chartId) as GaugeChartDefinition;
    expect(def.type).toBe("gauge");
    expect(def.metric).toBeUndefined();
  });

  test("Can change chart type between radar and filled radar chart", async () => {
    createChart(model, { type: "radar", fillArea: false }, chartId);
    await mountChartSidePanel(chartId);
    const select = fixture.querySelector(".o-type-selector") as HTMLDivElement;

    updateChart(model, chartId, { fillArea: true }, sheetId);
    await nextTick();

    expect(model.getters.getChartDefinition(chartId)).toMatchObject({ fillArea: true });
    expect(select.textContent).toBe("Filled Radar");

    await changeChartType("radar");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({ fillArea: false });
    expect(select.textContent).toBe("Radar");
  });

  test("Can change chart type from a gauge chart to a bar chart", async () => {
    createGaugeChart(model, {}, chartId);
    await mountChartSidePanel(chartId);

    await changeChartType("bar");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({ type: "bar" });
  });

  test("Gauge metric range updates through chart type changes", async () => {
    createGaugeChart(model, { metric: "=A1" }, chartId);
    await mountChartSidePanel(chartId);

    await changeChartType("bar");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      type: "bar",
      ...toChartDataSource({
        dataSets: [{ dataRange: "A1", dataSetId: expect.any(String) }],
        dataSetsHaveTitle: false,
      }),
    });
    updateChart(
      model,
      chartId,
      {
        type: "bar",
        ...toChartDataSource({ dataSets: [{ dataRange: "A2" }], dataSetsHaveTitle: false }),
      },
      sheetId
    );
    await changeChartType("gauge");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      type: "gauge",
      metric: "=A2",
    });
  });

  test("Gauge metric formula is kept through chart type changes", async () => {
    createGaugeChart(model, { metric: "=SUM(A1:A3)" }, chartId);
    await mountChartSidePanel(chartId);

    await changeChartType("bar");
    await changeChartType("gauge");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      type: "gauge",
      metric: "=SUM(A1:A3)",
    });
  });

  test("Keyvalue and baseline ranges update through chart type changes", async () => {
    createScorecardChart(model, { keyValue: "=A1", baseline: "=B1" }, chartId);
    await mountChartSidePanel(chartId);

    await changeChartType("bar");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      type: "bar",
      ...toChartDataSource({
        dataSets: [{ dataRange: "A1" }],
        labelRanges: ["B1"],
        dataSetsHaveTitle: false,
      }),
    });
    updateChart(
      model,
      chartId,
      {
        type: "bar",
        ...toChartDataSource({
          dataSets: [{ dataRange: "A2" }],
          labelRanges: ["B2"],
          dataSetsHaveTitle: false,
        }),
      },
      sheetId
    );
    await changeChartType("scorecard");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      type: "scorecard",
      keyValue: "=A2",
      baseline: "=B2",
    });
  });
  test("Keyvalue and baseline do not update through chart type changes", async () => {
    createScorecardChart(model, { keyValue: "=SUM(1,2)", baseline: "hello" }, chartId);
    await mountChartSidePanel(chartId);

    await changeChartType("bar");
    updateChart(
      model,
      chartId,
      {
        type: "bar",
        ...toChartDataSource({
          dataSets: [{ dataRange: "A2" }],
          labelRanges: ["B2"],
          dataSetsHaveTitle: false,
        }),
      },
      sheetId
    );
    await changeChartType("scorecard");
    expect(model.getters.getChartDefinition(chartId)).toMatchObject({
      type: "scorecard",
      keyValue: "=SUM(1,2)",
      baseline: "hello",
    });
  });
});

test("Can update the chart data source from the side panel", async () => {
  model = new Model();
  createChart(model, { type: "bar" }, chartId);
  await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
    model,
  }));
  selectFigure(model, model.getters.getFigureIdFromChartId(chartId)!);
  getPlugin(SidePanelPlugin).open("ChartPanel");
  await nextTick();
  const dataSeries = fixture.querySelectorAll(".o-chart .o-data-series")[0] as HTMLInputElement;
  const dataSeriesValues = dataSeries.querySelector("input")!;
  await setInputValueAndTrigger(dataSeriesValues, "B1:B5");
  await nextTick();
  await simulateClick(".o-data-series .o-selection-ok");
  const definition = model.getters.getChartDefinition(chartId) as BarChartDefinition<string>;

  expect(definition).toMatchObject(
    toChartDataSource({
      dataSets: [{ dataRange: "B1:B5", dataSetId: expect.any(String) }],
      dataSetsHaveTitle: false,
    })
  );
  await click(dataSeriesValues);

  selectCell(model, "A1");
  // required to mimic a realisticuser interaction
  await nextTick();
  resizeAnchorZone(model, "down", 1);
  await nextTick();

  await simulateClick(".o-data-series .o-selection-ok");
  const definition2 = model.getters.getChartDefinition(chartId) as BarChartDefinition<string>;

  expect(definition2).toMatchObject(
    toChartDataSource({
      dataSets: [{ dataRange: "A1:A2", dataSetId: expect.any(String) }],
      dataSetsHaveTitle: false,
    })
  );
});

test("Can edit a chart range", async () => {
  model = new Model();
  createChart(
    model,
    {
      type: "bar",
      ...toChartDataSource({
        dataSets: [{ dataRange: "A1:A3" }],
        dataSetsHaveTitle: false,
      }),
    },
    chartId
  );
  await ({ env, model, fixture, app, getPlugin } = await mountSpreadsheet({
    model,
  }));
  selectFigure(model, model.getters.getFigureIdFromChartId(chartId)!);
  await simulateClick(".o-figure");
  getPlugin(SidePanelPlugin).open("ChartPanel");
  await nextTick();
  expect(document.activeElement).toBe(fixture.querySelector(".o-figure")!);
  await simulateClick(".o-selection-input input.o-input");
  await clickCell(env, "B1");
  await keyDown({ key: "ArrowDown" });

  await simulateClick(".o-data-series .o-selection-ok");
  const definition = model.getters.getChartDefinition(chartId) as BarChartDefinition<string>;

  expect(definition).toMatchObject(
    toChartDataSource({
      dataSets: [{ dataRange: "B2", dataSetId: expect.any(String) }],
      dataSetsHaveTitle: false,
    })
  );
});

describe("groupByParentCategories – side panel", () => {
  const chartId = "testchart";

  beforeEach(() => {
    // prettier-ignore
    model = createModelFromGrid({
      A1: "Year", B1: "Quarter", C1: "Sales",
      A2: "2024", B2: "Q2",      C2: "40",
      A3: "2023", B3: "Q1",      C3: "10",
      A4: "2024", B4: "Q1",      C4: "30",
      A5: "2024", B5: "Q3",      C5: "50",
      A6: "2023", B6: "Q2",      C6: "20",
    });
  });

  test.each(["bar", "line", "scatter", "combo", "pyramid", "waterfall"] as const)(
    "checkbox is not shown when the %s chart has only one label range",
    async (type) => {
      createChart(
        model,
        {
          type: type,
          ...toChartDataSource({
            dataSets: [{ dataRange: "C1:C6" }],
            labelRanges: ["B1:B6"],
            dataSetsHaveTitle: true,
          }),
        },
        chartId
      );
      await mountChartSidePanel(chartId);
      expect("input[name='groupByParentCategories']").toHaveCount(0);
    }
  );

  test.each(["bar", "line", "scatter", "combo", "pyramid", "waterfall"] as const)(
    "checkbox is shown when the %s chart has multiple label ranges",
    async (type) => {
      createChart(
        model,
        {
          type: type,
          ...toChartDataSource({
            dataSets: [{ dataRange: "C1:C6" }],
            labelRanges: ["B1:B6", "A1:A6"],
            dataSetsHaveTitle: true,
          }),
        },
        chartId
      );
      await mountChartSidePanel(chartId);

      expect("input[name='groupByParentCategories']").toHaveCount(1);
    }
  );

  test.each(["bar", "line", "scatter", "combo", "pyramid", "waterfall"] as const)(
    "merge identical categories checkbox is checked by default and toggles mergeGroups on the %s chart",
    async (type) => {
      createChart(
        model,
        {
          type: type,
          ...toChartDataSource({
            dataSets: [{ dataRange: "C1:C6" }],
            labelRanges: ["B1:B6", "A1:A6"],
            dataSetsHaveTitle: true,
          }),
        },
        chartId
      );
      await mountChartSidePanel(chartId);
      await openChartDesignSidePanel(model, env, fixture, chartId);
      expect("input[name='mergeGroups']").toHaveValue(true);

      await simulateClick("input[name='mergeGroups']");
      expect(
        (model.getters.getChartDefinition(chartId) as BarChartDefinition<string>).mergeGroups
      ).toBe(false);
    }
  );

  test("toggling the checkbox toggles groupByParentCategories", async () => {
    createChart(
      model,
      {
        type: "bar",
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C6" }],
          labelRanges: ["B1:B6", "A1:A6"],
          dataSetsHaveTitle: true,
        }),
        groupByParentCategories: false,
      },
      chartId
    );
    await mountChartSidePanel(chartId);
    await openChartDesignSidePanel(model, env, fixture, chartId);

    expect(
      (model.getters.getChartDefinition(chartId) as BarChartDefinition<string>)
        .groupByParentCategories
    ).toBe(false);

    await simulateClick("input[name='groupByParentCategories']");

    expect(
      (model.getters.getChartDefinition(chartId) as BarChartDefinition<string>)
        .groupByParentCategories
    ).toBe(true);

    await simulateClick("input[name='groupByParentCategories']");
    expect(
      (model.getters.getChartDefinition(chartId) as BarChartDefinition<string>)
        .groupByParentCategories
    ).toBe(false);
  });

  test("checkbox state reflects current definition value", async () => {
    createChart(
      model,
      {
        type: "bar",
        ...toChartDataSource({
          dataSets: [{ dataRange: "C1:C6" }],
          labelRanges: ["B1:B6", "A1:A6"],
          dataSetsHaveTitle: true,
        }),
        groupByParentCategories: true,
      },
      chartId
    );
    await mountChartSidePanel(chartId);
    await openChartDesignSidePanel(model, env, fixture, chartId);

    const checkbox = fixture.querySelector(
      "input[name='groupByParentCategories']"
    ) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });
});
