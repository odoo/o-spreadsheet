import { CommandResult, Model, setDefaultSheetViewSize } from "../../src";
import { OPEN_CF_SIDEPANEL_ACTION } from "../../src/actions/menu_items_actions";
import { CellComposerPlugin } from "../../src/components/composer/composer/cell_composer_owl_plugin";
import { SidePanelPlugin } from "../../src/components/side_panel/side_panel/side_panel_plugin";
import {
  DEFAULT_CELL_HEIGHT,
  DEFAULT_CELL_WIDTH,
  getDefaultSheetViewSize,
  SCROLLBAR_WIDTH,
} from "../../src/constants";
import { functionRegistry } from "../../src/functions/function_registry";
import { toZone } from "../../src/helpers/zones";
import { HighlightPlugin } from "../../src/owl_plugins/highlight_plugin";
import { IsSmallPlugin } from "../../src/owl_plugins/is_small_plugin";
import { NotificationPlugin } from "../../src/owl_plugins/notification_owl_plugin";
import { SpreadsheetScopePlugin } from "../../src/owl_plugins/spreadsheet_scope_plugin";
import { ViewportsPlugin } from "../../src/owl_plugins/viewports_owl_plugin";
import { OwlPluginGetter, SpreadsheetActionEnv } from "../../src/types/spreadsheet_env";
import { toChartDataSource } from "../test_helpers/chart_helpers";
import {
  activateSheet,
  addDataValidation,
  addRows,
  createChart,
  createSheet,
  deleteSheet,
  freezeRows,
  lockSheet,
  selectCell,
  setCellContent,
  undo,
} from "../test_helpers/commands_helpers";
import {
  click,
  clickAndDrag,
  clickCell,
  clickGridIcon,
  hoverCell,
  keyDown,
  simulateClick,
} from "../test_helpers/dom_helper";
import { getCellContent } from "../test_helpers/getters_helpers";
import {
  addToRegistry,
  doAction,
  mockChart,
  mockNotificationMethods,
  mountSpreadsheet,
  nextTick,
  startGridComposition,
  typeInComposerGrid,
  typeInComposerTopBar,
  useJestFakeTimers,
} from "../test_helpers/helpers";
import { extendMockGetBoundingClientRect } from "../test_helpers/mock_helpers";

let fixture: HTMLElement;
let model: Model;
let env: SpreadsheetActionEnv;
let getPlugin: OwlPluginGetter;

let spreadsheetWidth = 1000;
let spreadsheetHeight = 1000;

beforeEach(() => {
  spreadsheetWidth = 1000;
  spreadsheetHeight = 1000;

  extendMockGetBoundingClientRect({
    "o-topbar-responsive": () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
    "o-dropdown": () => ({ x: 0, y: 0, width: 30, height: 30 }),
    "o-spreadsheet": () => {
      return { x: 0, y: 0, width: spreadsheetWidth, height: spreadsheetHeight };
    },
    "o-grid": () => {
      return { x: 0, y: 0, width: spreadsheetWidth, height: spreadsheetHeight };
    },
    "o-grid-container": () => {
      return { x: 0, y: 0, width: spreadsheetWidth, height: spreadsheetHeight };
    },
  });
});

describe("Simple Spreadsheet Component", () => {
  test("simple rendering snapshot", async () => {
    ({ model, getPlugin, fixture } = await mountSpreadsheet({
      model: new Model({ sheets: [{ id: "sh1" }] }),
    }));
    expect(fixture.querySelector(".o-spreadsheet")).toMatchSnapshot();
  });

  test("focus is properly set, initially and after switching sheet", async () => {
    ({ model, fixture } = await mountSpreadsheet({
      model: new Model({ sheets: [{ id: "sh1" }] }),
    }));
    const defaultComposer = fixture.querySelector(".o-grid div.o-composer");
    expect(document.activeElement).toBe(defaultComposer);
    document.querySelector(".o-add-sheet")!.dispatchEvent(new Event("click"));
    await nextTick();
    expect(document.querySelectorAll(".o-sheet").length).toBe(2);
    expect(document.activeElement).toBe(defaultComposer);
    await simulateClick(document.querySelectorAll(".o-sheet")[1]);
    expect(document.activeElement).toBe(defaultComposer);
  });

  describe("Use of env in a function", () => {
    beforeEach(() => {
      addToRegistry(functionRegistry, "GETACTIVESHEET", {
        description: "Get the name of the current sheet",
        compute: function () {
          env = this.env;
          return { value: "Sheet" };
        },
        args: [],
      });
    });

    test("Can use  an external dependency in a function", () => {
      const model = new Model({ sheets: [{ id: 1 }] }, { custom: { env: { myKey: [] } } });
      setCellContent(model, "A1", "=GETACTIVESHEET()");
      expect(getCellContent(model, "A1")).toBe("Sheet");
      expect(env).toMatchObject({ myKey: [] });
    });

    test("Can use an external dependency in a function at model start", async () => {
      await mountSpreadsheet({
        model: new Model(
          {
            sheets: [
              {
                name: "Sheet1",
                colNumber: 26,
                rowNumber: 100,
                cells: {
                  A1: "=GETACTIVESHEET()",
                },
                conditionalFormats: [],
              },
            ],
            activeSheet: "Sheet1",
          },
          { custom: { env: { myKey: [] } } }
        ),
      });
      expect(env).toMatchObject({ myKey: [] });
    });
  });

  test("typing opens composer after toolbar clicked", async () => {
    ({ model, getPlugin, fixture } = await mountSpreadsheet());
    const composerPlugin = getPlugin(CellComposerPlugin);
    await simulateClick(`span[title="Bold (Ctrl+B)"]`);
    expect(document.activeElement).not.toBeNull();
    await typeInComposerGrid("d");
    expect(composerPlugin.editionMode()).toBe("editing");
    expect(composerPlugin.currentContent).toBe("d");
  });

  test("can open data analysis panel with the icon button", async () => {
    ({ model, getPlugin, fixture } = await mountSpreadsheet());
    await click(fixture, ".o-data-analysis-button");
    expect(document.querySelector(".o-data-analysis-panel")).toBeTruthy();
  });

  test("can open search with ctrl+h", async () => {
    ({ model, getPlugin, fixture } = await mountSpreadsheet());
    await keyDown({ key: "H", ctrlKey: true });
    expect(document.querySelectorAll(".o-sidePanel").length).toBe(1);
  });

  test("can open search with ctrl+f", async () => {
    ({ model, getPlugin, fixture } = await mountSpreadsheet());
    await keyDown({ key: "F", ctrlKey: true });
    expect(document.querySelectorAll(".o-sidePanel").length).toBe(1);
  });

  test("A second press of ctrl+f/ctrl+h will focus the search input", async () => {
    ({ model, getPlugin, fixture } = await mountSpreadsheet());
    await keyDown({ key: "H", ctrlKey: true });
    expect(document.querySelectorAll(".o-sidePanel").length).toBe(1);
    expect(document.activeElement!.classList).toContain("o-search");

    fixture.querySelector<HTMLElement>(".o-grid")!.focus();
    expect(document.activeElement!.classList).not.toContain("o-search");
    await keyDown({ key: "H", ctrlKey: true });
    expect(document.activeElement!.classList).toContain("o-search");

    fixture.querySelector<HTMLElement>(".o-grid")!.focus();
    expect(document.activeElement!.classList).not.toContain("o-search");
    await keyDown({ key: "F", ctrlKey: true });
    expect(document.activeElement!.classList).toContain("o-search");
  });

  test("Mac user use metaKey, not CtrlKey", async () => {
    ({ model, getPlugin, fixture } = await mountSpreadsheet({
      model: new Model({ sheets: [{ id: "sh1" }] }),
    }));
    const mockUserAgent = jest.spyOn(navigator, "userAgent", "get");
    mockUserAgent.mockImplementation(
      () => "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:109.0) Gecko/20100101 Firefox/119.0"
    );
    await keyDown({ key: "F", ctrlKey: true, bubbles: true });
    expect(document.querySelectorAll(".o-sidePanel").length).toBe(0);
    await nextTick();
    await keyDown({ key: "F", metaKey: true, bubbles: true });
    expect(document.querySelectorAll(".o-sidePanel").length).toBe(1);
    mockUserAgent.mockReset();
  });

  test("Mac user have ⌘ in menu instead of Ctrl", async () => {
    const mockUserAgent = jest.spyOn(navigator, "userAgent", "get");
    mockUserAgent.mockImplementation(
      () => "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:109.0) Gecko/20100101 Firefox/119.0"
    );
    ({ model, getPlugin, fixture } = await mountSpreadsheet({
      model: new Model({ sheets: [{ id: "sh1" }] }),
    }));
    // menu shortcut
    await click(fixture, ".o-topbar-menu[data-id='format']");
    expect('[data-name="format_bold"]').toHaveText("Bold⌘+B");
    // action button
    expect(document.querySelectorAll('span[title="Bold (⌘+B)"]').length).toBe(1);
    mockUserAgent.mockReset();
  });

  test("Insert a function properly sets the edition", async () => {
    ({ model, getPlugin, fixture, env } = await mountSpreadsheet());
    const composerPlugin = getPlugin(CellComposerPlugin);
    await doAction(["insert", "insert_function", "insert_function_sum"], env);
    expect(composerPlugin.currentContent).toBe("=SUM(");
    await doAction(["insert", "insert_function", "insert_function_sum"], env);
    expect(composerPlugin.currentContent).toBe("=SUM(");
  });
});

test("Can instantiate a spreadsheet with a given client id-name", async () => {
  const client = { id: "alice", name: "Alice" };
  ({ model } = await mountSpreadsheet({ model: new Model({}, { client }) }));
  expect(model.getters.getCurrentClient()).toEqual({
    id: "alice",
    name: "Alice",
    position: {
      col: 0,
      row: 0,
      sheetId: "Sheet1",
    },
  });
});

test("Spreadsheet detects frozen panes that exceed the limit size at start", async () => {
  const model = new Model({ sheets: [{ panes: { xSplit: 12, ySplit: 50 } }] });
  ({ getPlugin, fixture, getPlugin } = await mountSpreadsheet({ model }));
  const notificationPlugin = getPlugin(NotificationPlugin);
  const notifyUser = notificationPlugin.notifyUser;
  expect(notifyUser).toHaveBeenCalled();
});

test("Warns user when viewport is too small for frozen panes but stops warning after resizing/Unmounted", async () => {
  const originalViewSize = getDefaultSheetViewSize();

  // Setting the sheet viewport size to 0 to represent the "real life" scenario where the default size is 0
  setDefaultSheetViewSize(0);
  const model = new Model({ sheets: [{ panes: { xSplit: 0, ySplit: 20 } }] });
  ({ getPlugin, fixture, getPlugin } = await mountSpreadsheet({ model }));
  const notificationPlugin = getPlugin(NotificationPlugin);
  const notifyUser = notificationPlugin.notifyUser;

  expect(notifyUser).toHaveBeenCalledTimes(0);

  setDefaultSheetViewSize(originalViewSize);
});

test("Warn user only once when the viewport is too small for its frozen panes", async () => {
  ({ getPlugin, model, fixture, getPlugin } = await mountSpreadsheet());
  const notificationPlugin = getPlugin(NotificationPlugin);
  const notifyUser = notificationPlugin.notifyUser;
  expect(notifyUser).not.toHaveBeenCalled();
  freezeRows(model, 51);
  await nextTick();
  expect(notifyUser).toHaveBeenCalledTimes(1);
  //dispatching commands that do not alter the viewport/pane status and rerendering won't notify
  addRows(model, "after", 0, 1);
  await nextTick();
  expect(notifyUser).toHaveBeenCalledTimes(1);

  // resetting the status - the panes no longer exceed limit size
  freezeRows(model, 3);
  await nextTick();
  expect(notifyUser).toHaveBeenCalledTimes(1);

  // dispatching that makes the panes exceed the limit size in viewport notifies again
  freezeRows(model, 51);
  await nextTick();
  expect(notifyUser).toHaveBeenCalledTimes(2);
});

test("grid should regain focus after a topbar menu option is selected", async () => {
  ({ getPlugin, fixture } = await mountSpreadsheet());
  expect(document.activeElement!.classList).toContain("o-composer");
  await click(fixture, ".o-topbar-menu[data-id='format']");
  await simulateClick(".o-menu-item[title='Bold']");
  expect(document.activeElement!.classList).toContain("o-composer");
});

describe("Composer / selectionInput interactions", () => {
  const modelDataCf = {
    sheets: [
      {
        id: "sh1",
        cells: { B2: "=A1+A2" },
        conditionalFormats: [
          {
            id: "42",
            rule: { type: "CellIsRule", operator: "isEqual", values: ["1"], style: { bold: true } },
            ranges: ["B2:C4"],
          },
        ],
      },
    ],
  };
  beforeEach(async () => {
    ({ model, getPlugin, fixture, env } = await mountSpreadsheet({
      model: new Model(modelDataCf),
    }));
  });

  test.each(["=A1", "=Sheet1!A1", "=SHEET1!A1", "=sheet1!A1"])(
    "Moving Highlight update composer",
    async (xc) => {
      selectCell(model, "D2");
      await nextTick();
      await typeInComposerGrid(xc);

      const highlightPlugin = env.getPlugin(HighlightPlugin);
      expect(highlightPlugin.highlights.map((h) => h.range.zone)).toEqual([toZone("A1")]);
      expect(fixture.querySelectorAll(".o-spreadsheet .o-highlight")).toHaveLength(1);

      await clickAndDrag(".o-spreadsheet .o-highlight .o-border-n", {
        x: DEFAULT_CELL_WIDTH,
        y: DEFAULT_CELL_HEIGHT * 2,
      });
      await nextTick();

      expect(highlightPlugin.highlights.map((h) => h.range.zone)).toEqual([toZone("B3")]);
      expect(fixture.querySelectorAll(".o-spreadsheet .o-highlight")).toHaveLength(1);
    }
  );

  test("Switching from selection input to composer should update the highlihts", async () => {
    const composerPlugin = getPlugin(CellComposerPlugin);
    //open cf sidepanel
    selectCell(model, "B2");
    OPEN_CF_SIDEPANEL_ACTION(env);
    await nextTick();
    await simulateClick(".o-selection-input input");

    expect(env.getPlugin(HighlightPlugin).highlights.map((h) => h.range.zone)).toEqual([
      toZone("B2:C4"),
    ]);
    expect(composerPlugin.highlights).toEqual([]);
    expect(fixture.querySelectorAll(".o-spreadsheet .o-highlight")).toHaveLength(1);

    // select Composer
    await simulateClick(".o-spreadsheet-topbar .o-composer");

    expect(env.getPlugin(HighlightPlugin).highlights.map((h) => h.range.zone)).toEqual([
      toZone("A1"),
      toZone("A2"),
    ]);
    expect(fixture.querySelectorAll(".o-spreadsheet .o-highlight")).toHaveLength(2);
  });
  test.each(["A", "="])(
    "Switching from grid composer to selection input should update the highlights and hide the highlight components",
    async (composerContent) => {
      selectCell(model, "B2");
      OPEN_CF_SIDEPANEL_ACTION(env);
      await nextTick();

      await startGridComposition(composerContent);
      expect(fixture.querySelectorAll(".o-grid-composer")).toHaveLength(1);

      // focus selection input
      await simulateClick(".o-selection-input input");
      expect(getPlugin(CellComposerPlugin).editionMode()).toBe("inactive");
    }
  );

  test("Switching from composer to selection input should update the highlights and the highlight components", async () => {
    const highlightPlugin = env.getPlugin(HighlightPlugin);
    selectCell(model, "B2");
    OPEN_CF_SIDEPANEL_ACTION(env);
    await nextTick();

    await simulateClick(".o-spreadsheet-topbar .o-composer");
    expect(highlightPlugin.highlights.map((h) => h.range.zone)).toEqual([
      toZone("A1"),
      toZone("A2"),
    ]);
    expect(fixture.querySelectorAll(".o-spreadsheet .o-highlight")).toHaveLength(2);

    //open cf sidepanel
    await simulateClick(".o-selection-input input");

    expect(highlightPlugin.highlights.map((h) => h.range.zone)).toEqual([toZone("B2:C4")]);
    expect(fixture.querySelectorAll(".o-spreadsheet .o-highlight")).toHaveLength(1);
  });

  test("Switching from composer to focusing a figure should resubscribe grid_selection", async () => {
    mockChart();
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
          labelRange: "Sheet1!A2:A4",
        }),
        type: "bar",
      },
      "1"
    );
    await typeInComposerTopBar("=");
    await simulateClick(".o-figure");
    await clickCell(env, "D1");
    expect(model.getters.getSelectedZones()).toEqual([toZone("D1")]);
  });

  test("switching to selection input deactivates the autofill", async () => {
    selectCell(model, "B2");
    OPEN_CF_SIDEPANEL_ACTION(env);
    await nextTick();

    expect(fixture.querySelector(".o-autofill-handler")).not.toBeNull();
    await simulateClick(".o-selection-input input");
    expect(fixture.querySelector(".o-autofill-handler")).toBeNull();
  });
});

test("cell icon takes over a focused selection input", async () => {
  const { model, env, getPlugin, fixture } = await mountSpreadsheet();
  addDataValidation(model, "B1:B3", "id", {
    type: "isValueInList",
    values: ["hello", "world"],
    displayStyle: "arrow",
  });
  getPlugin(SidePanelPlugin).open("DataValidation");
  await nextTick();
  await simulateClick(fixture.querySelector(".o-dv-preview"));
  await simulateClick(fixture.querySelector(".o-selection-input input"));
  await nextTick();
  expect(".o-selection-input input.o-focused").toHaveCount(1);
  expect(".o-selection-input input.o-focused").toHaveValue("B1:B3");
  await clickGridIcon(env, "B1");
  expect(".o-selection-input input.o-focused").toHaveCount(0);
  expect(".o-selection-input input").toHaveValue("B1:B3");
});

test("cell popovers to be closed on clicking outside grid", async () => {
  useJestFakeTimers();
  ({ model, env, getPlugin, fixture } = await mountSpreadsheet());

  setCellContent(model, "A1", "=SUM(");
  await nextTick();
  await hoverCell(env, "A1", 400);
  expect(fixture.querySelector(".o-popover .o-error-tooltip")).not.toBeNull();
  await simulateClick(".o-topbar-menu");
  expect(fixture.querySelector(".o-popover .o-error-tooltip")).toBeNull();
  jest.useRealTimers();
});

test("*isSmall* is properly recomputed when changing window size", async () => {
  const { getPlugin } = await mountSpreadsheet();
  const isSmallPlugin = getPlugin(IsSmallPlugin);
  expect(isSmallPlugin.isSmall()).toBeFalsy();
  spreadsheetWidth = 500;
  window.resizers.resize();
  await nextTick();

  expect(isSmallPlugin.isSmall()).toBeTruthy();
});

test("components take the small screen into account", async () => {
  const model = new Model();
  spreadsheetWidth = 500;
  const { fixture, getPlugin } = await mountSpreadsheet({ model });
  expect(getPlugin(IsSmallPlugin).isSmall()).toBeTruthy();

  expect(fixture.querySelector(".o-spreadsheet")).toMatchSnapshot();
  expect(fixture.querySelector(".o-spreadsheet-mobile")).not.toBeNull();
});

test("Spreadsheet color scheme can be set to dark", async () => {
  const model = new Model({}, { colorScheme: "dark" });
  await mountSpreadsheet({ model });
  expect(".o-spreadsheet").toHaveStyle({ "color-scheme": "dark" });
});

test("Commands rejected on locked sheet trigger a notification", async () => {
  const model = new Model();
  const notifyFn = jest.fn();
  ({ getPlugin, fixture, getPlugin } = await mountSpreadsheet({ model }));
  mockNotificationMethods(getPlugin, { notifyUser: notifyFn });
  lockSheet(model);
  const result = deleteSheet(model, model.getters.getActiveSheetId());
  expect(result.reasons).toContain(CommandResult.SheetLocked);
  expect(notifyFn).toHaveBeenCalledWith({
    text: "This sheet is locked and cannot be modified. Please unlock it first.",
    type: "info",
    sticky: false,
  });
});

test("Spreadsheet main viewport plugin follows the active sheet", async () => {
  ({ env, getPlugin, fixture, model } = await mountSpreadsheet({ model: new Model() }));
  createSheet(model, { sheetId: "sh2" });
  const viewPlugin = env.getPlugin(ViewportsPlugin);

  expect(model.getters.getActiveSheetId()).toBe("Sheet1");
  expect(viewPlugin.displayedSheetId()).toBe("Sheet1");

  activateSheet(model, "sh2");
  await nextTick();
  expect(model.getters.getActiveSheetId()).toBe("sh2");
  expect(viewPlugin.displayedSheetId()).toBe("sh2");

  deleteSheet(model, "sh2");
  await nextTick();
  expect(model.getters.getActiveSheetId()).toBe("Sheet1");
  expect(viewPlugin.displayedSheetId()).toBe("Sheet1");

  createSheet(model, { sheetId: "sh3" });
  activateSheet(model, "sh3");
  await nextTick();
  expect(model.getters.getActiveSheetId()).toBe("sh3");
  expect(viewPlugin.displayedSheetId()).toBe("sh3");

  undo(model);
  await nextTick();
  expect(model.getters.getActiveSheetId()).toBe("Sheet1");
  expect(viewPlugin.displayedSheetId()).toBe("Sheet1");
});

test("Grid dimensions are rounded for the viewports", async () => {
  const model = new Model();
  spreadsheetWidth = 500.2;
  spreadsheetHeight = 100.7;
  const { env, getPlugin } = await mountSpreadsheet({ model });
  expect(getPlugin(IsSmallPlugin).isSmall()).toBeTruthy();
  const viewPlugin = env.getPlugin(ViewportsPlugin);
  expect(viewPlugin.sheetViewDimensionWithHeaders).toEqual({
    width: 500 - SCROLLBAR_WIDTH,
    height: 100 - SCROLLBAR_WIDTH,
  });
});

test("Can expose plugins to the outside if provided SpreadsheetScopePlugin", async () => {
  const { getPlugin, viewPlugin } = await mountSpreadsheet(
    { model: new Model() },
    { providedPlugins: [SpreadsheetScopePlugin] }
  );
  const spreadsheetScopePlugin = getPlugin(SpreadsheetScopePlugin);
  expect(spreadsheetScopePlugin.getPlugin(ViewportsPlugin)).toEqual(viewPlugin);
});
