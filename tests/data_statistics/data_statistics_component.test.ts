import { ClipboardMIMEType } from "../../src";
import { toZone } from "../../src/helpers/zones";
import { NavigatorClipboardPlugin } from "../../src/owl_plugins/navigator_clipboard_plugin";
import {
  clickAndDrag,
  createSheet,
  createTable,
  extendMockGetBoundingClientRect,
  getEvaluatedCell,
  setCellContent,
  setSelection,
  simulateClick,
  triggerMouseEvent,
} from "../test_helpers";
import {
  createModelFromGrid,
  flattenHighlightRange,
  getHighlightsFromPlugin,
  mockChart,
  mountSpreadsheet,
  nextTick,
} from "../test_helpers/helpers";

describe("data statistics", () => {
  beforeEach(() => {
    mockChart();
    extendMockGetBoundingClientRect({
      "o-grid-overlay": () => ({
        height: 1000,
        width: 1000,
        top: 0,
        left: 0,
        bottom: 1000,
        right: 1000,
      }),
    });
  });

  test("renders 7 rows for general statistics + one row per unique category", async () => {
    const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "banana" });
    await mountSpreadsheet({ model });
    setSelection(model, ["A1:A3"]);
    await simulateClick(".o-data-analysis-button");
    expect(".o-data-analysis-item").toHaveCount(9);
    expect('[data-test-id="non_empty"]').toHaveText("3");
    expect('[data-test-id="unique"]').toHaveText("2");
    expect('[data-test-id="sum"]').toHaveText("—");
    expect('[data-test-id="median"]').toHaveText("—");
    expect('[data-test-id="average"]').toHaveText("—");
    expect('[data-test-id="max"]').toHaveText("—");
    expect('[data-test-id="min"]').toHaveText("—");
    expect('[data-test-id="apple"]').toHaveText("1");
    expect('[data-test-id="banana"]').toHaveText("2");
  });

  test("statistics occurrences are case insensitive", async () => {
    const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "BANANA" });
    await mountSpreadsheet({ model });
    setSelection(model, ["A1:A3"]);
    await simulateClick(".o-data-analysis-button");
    expect('[data-test-id="banana"]').toHaveText("2");
  });

  test("statistics are updated if the selection changes", async () => {
    const grid = { A1: "apple", A2: "banana", A3: "banana" };
    const model = createModelFromGrid(grid);
    await mountSpreadsheet({ model });
    setSelection(model, ["A1:A3"]);
    await simulateClick(".o-data-analysis-button");
    expect('[data-test-id="unique"]').toHaveText("2");
    setSelection(model, ["A2:A3"]);
    await nextTick();
    expect('[data-test-id="unique"]').toHaveText("1");
  });

  test("statistics are updated when a cell's content changes", async () => {
    const grid = { A1: "apple", A2: "banana", A3: "banana" };
    const model = createModelFromGrid(grid);
    await mountSpreadsheet({ model });
    setSelection(model, ["A1:A3"]);
    await simulateClick(".o-data-analysis-button");
    expect('[data-test-id="unique"]').toHaveText("2");
    setCellContent(model, "A3", "cherry");
    await nextTick();
    expect('[data-test-id="unique"]').toHaveText("3");
  });

  describe("first row as header checkbox", () => {
    test("checkbox is unchecked by default outside a table and toggles the header", async () => {
      const model = createModelFromGrid({ A2: "Fruit", A3: "apple", A4: "banana" });
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A4"]);
      await simulateClick(".o-data-analysis-button");
      expect(".o-data-analysis-panel .o-checkbox").toHaveText("Use row 2 as header");
      expect(".o-data-analysis-panel .o-checkbox input").toHaveValue(false);
      expect('[data-test-id="non_empty"]').toHaveText("3");
      expect('[data-test-id="fruit"]').toHaveCount(1);

      await simulateClick(".o-data-analysis-panel .o-checkbox input");
      expect(".o-data-analysis-panel .o-checkbox input").toHaveValue(true);
      expect('[data-test-id="non_empty"]').toHaveText("2");
      expect('[data-test-id="fruit"]').toHaveCount(0);
    });

    test("checkbox is checked by default when the first row is a table header", async () => {
      const model = createModelFromGrid({ A1: "Fruit", A2: "apple", A3: "banana" });
      createTable(model, "A1:A3");
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      expect(".o-data-analysis-panel .o-checkbox input").toHaveValue(true);
      expect('[data-test-id="non_empty"]').toHaveText("2");
      expect('[data-test-id="fruit"]').toHaveCount(0);

      await simulateClick(".o-data-analysis-panel .o-checkbox input");
      expect(".o-data-analysis-panel .o-checkbox input").toHaveValue(false);
      expect('[data-test-id="non_empty"]').toHaveText("3");
      expect('[data-test-id="fruit"]').toHaveCount(1);
    });
  });

  describe("sorting occurrences", () => {
    test("occurrences are sorted by descending count", async () => {
      const grid = { A1: "apple", A2: "banana", A3: "cherry", A4: "cherry" };
      const model = createModelFromGrid(grid);
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A4"]);
      await simulateClick(".o-data-analysis-button");
      const rows = document.querySelectorAll(
        "[data-test-id='Occurrences'] [data-test-id='stat-name']"
      );
      const rowTexts = Array.from(rows).map((row) => row.textContent);
      expect(rowTexts).toEqual(["cherry", "apple", "banana"]);
    });

    test("occurrences can be sorted alphabetically, or by apparition order if no sorting", async () => {
      const grid = { A1: "banana", A2: "apple", A3: "cherry", A4: "cherry" };
      const model = createModelFromGrid(grid);
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A4"]);
      await simulateClick(".o-data-analysis-button");
      await simulateClick("[data-test-id='o-sort-occurrences-category']");
      const rows = document.querySelectorAll(
        "[data-test-id='Occurrences'] [data-test-id='stat-name']"
      );
      const rowTexts = Array.from(rows).map((row) => row.textContent);
      expect(rowTexts).toEqual(["apple", "banana", "cherry"]);
      await simulateClick("[data-test-id='o-sort-occurrences-category']");
      const rowsDesc = document.querySelectorAll(
        "[data-test-id='Occurrences'] [data-test-id='stat-name']"
      );
      const rowTextsDesc = Array.from(rowsDesc).map((row) => row.textContent);
      expect(rowTextsDesc).toEqual(["cherry", "banana", "apple"]);
      await simulateClick("[data-test-id='o-sort-occurrences-category']");
      const rowsNone = document.querySelectorAll(
        "[data-test-id='Occurrences'] [data-test-id='stat-name']"
      );
      const rowTextsNone = Array.from(rowsNone).map((row) => row.textContent);
      expect(rowTextsNone).toEqual(["banana", "apple", "cherry"]);
    });

    test("occurrences can be sorted by count, or by apparition order if no sorting", async () => {
      const grid = { A1: "banana", A2: "apple", A3: "cherry", A4: "cherry" };
      const model = createModelFromGrid(grid);
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A4"]);
      await simulateClick(".o-data-analysis-button");
      const sortButton = document.querySelector("[data-test-id='o-sort-occurrences-value']");
      await simulateClick(sortButton);
      const rowsDesc = document.querySelectorAll(
        "[data-test-id='Occurrences'] [data-test-id='stat-name']"
      );
      const rowTextsDesc = Array.from(rowsDesc).map((row) => row.textContent);
      expect(rowTextsDesc).toEqual(["banana", "apple", "cherry"]);
      await simulateClick(sortButton);
      const rows = document.querySelectorAll(
        "[data-test-id='Occurrences'] [data-test-id='stat-name']"
      );
      const rowTexts = Array.from(rows).map((row) => row.textContent);
      expect(rowTexts).toEqual(["banana", "apple", "cherry"]);
    });
  });

  describe("drag and drop statistics", () => {
    test("dragging a stat row onto the grid creates a scorecard chart using its formula", async () => {
      const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "banana" });
      const sheetId = model.getters.getActiveSheetId();
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      await clickAndDrag(".o-data-analysis-item", { x: 150, y: 100 }, undefined, true);
      const chartIds = model.getters.getChartIds(sheetId);
      expect(chartIds).toHaveLength(1);
      const definition = model.getters.getChartDefinition(chartIds[0]);
      expect(definition).toMatchObject({
        type: "scorecard",
        keyValue: '=COUNTIF(Sheet1!A1:A3,"<>")',
        title: { text: "Non-empty cells" },
      });
    });

    test("a non-primary mouse button does not start a chart drag", async () => {
      const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "banana" });
      const sheetId = model.getters.getActiveSheetId();
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      triggerMouseEvent(".o-data-analysis-item", "pointerdown", 10, 10, { button: 2 });
      triggerMouseEvent(".o-data-analysis-item", "pointermove", 150, 100, { button: 2 });
      await nextTick();
      expect(".o-chart-drag-preview").toHaveCount(0);
      triggerMouseEvent(".o-data-analysis-item", "pointerup", 150, 100, { button: 2 });
      await nextTick();
      expect(model.getters.getChartIds(sheetId)).toHaveLength(0);
    });

    test("stat rows cannot be dragged in readonly mode", async () => {
      const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "banana" });
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      expect(".o-data-analysis-item-draggable").not.toHaveCount(0);

      model.updateMode("readonly");
      await nextTick();
      expect(".o-data-analysis-item-draggable").toHaveCount(0);

      await clickAndDrag(".o-data-analysis-item", { x: 150, y: 100 }, undefined, true);
      expect(".o-chart-drag-preview").toHaveCount(0);
    });
  });

  describe("context menu", () => {
    test("right-clicking a stat row opens a menu with copy and insert-scorecard actions", async () => {
      const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "banana" });
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      triggerMouseEvent(".o-data-analysis-item", "contextmenu", 10, 10);
      await nextTick();
      expect(".o-menu-item").toHaveCount(2);
      expect('.o-menu-item[data-name="copy_to_clipboard"]').toHaveCount(1);
      expect('.o-menu-item[data-name="insert_scorecard"]').toHaveCount(1);
    });

    test("'Insert scorecard' creates a scorecard chart and closes the menu", async () => {
      const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "banana" });
      const sheetId = model.getters.getActiveSheetId();
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      triggerMouseEvent(".o-data-analysis-item", "contextmenu", 10, 10);
      await nextTick();
      await simulateClick('.o-menu-item[data-name="insert_scorecard"]');
      expect(model.getters.getChartIds(sheetId)).toHaveLength(1);
      expect(".o-menu-item").toHaveCount(0);
    });

    test("'Copy formula to clipboard'", async () => {
      const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "banana" });
      const { env } = await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      triggerMouseEvent(".o-data-analysis-item", "contextmenu", 10, 10);
      await nextTick();
      await simulateClick('.o-menu-item[data-name="copy_to_clipboard"]');
      const clipboardPlugin = env.getPlugin(NavigatorClipboardPlugin);
      const clipboard = await clipboardPlugin.read();
      expect(clipboard.status).toBe("ok");
      if (clipboard.status === "ok") {
        expect(clipboard.content[ClipboardMIMEType.PlainText]).toBe('=COUNTIF(Sheet1!A1:A3,"<>")');
      }
    });

    test("Copied formula still refers to the analyzed sheet when pasted in another sheet", async () => {
      const model = createModelFromGrid({ A1: "apple", A2: "banana", A3: "banana" });
      const { env } = await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      triggerMouseEvent('[data-test-id="unique"]', "contextmenu", 10, 10);
      await nextTick();
      await simulateClick('.o-menu-item[data-name="copy_to_clipboard"]');
      const clipboard = await env.getPlugin(NavigatorClipboardPlugin).read();
      const formula =
        clipboard.status === "ok" ? clipboard.content[ClipboardMIMEType.PlainText] : "";

      createSheet(model, { sheetId: "sheet2", activate: true });
      setCellContent(model, "A1", formula!);
      expect(getEvaluatedCell(model, "A1").value).toBe(2);
    });
  });

  describe("columns type", () => {
    test("statistics are available for booleans columns", async () => {
      const grid = { A1: "true", A2: "false", A3: "true" };
      const model = createModelFromGrid(grid);
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      expect('[data-test-id="unique"]').toHaveText("2");
      const rows = document.querySelectorAll(
        "[data-test-id='Occurrences'] [data-test-id='stat-name']"
      );
      const rowTexts = Array.from(rows).map((row) => row.textContent);
      expect(rowTexts).toEqual(["TRUE", "FALSE"]);
    });

    test("statistics are available for numbers columns", async () => {
      const grid = { A1: "1", A2: "2", A3: "1" };
      const model = createModelFromGrid(grid);
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      expect('[data-test-id="non_empty"]').toHaveText("3");
      expect('[data-test-id="unique"]').toHaveText("2");
      expect('[data-test-id="sum"]').toHaveText("4");
      expect('[data-test-id="median"]').toHaveText("1");
      expect('[data-test-id="average"]').toHaveText("1.3333");
      expect('[data-test-id="max"]').toHaveText("2");
      expect('[data-test-id="min"]').toHaveText("1");
      const rows = document.querySelectorAll(
        "[data-test-id='Occurrences'] [data-test-id='stat-name']"
      );
      const rowTexts = Array.from(rows).map((row) => row.textContent);
      expect(rowTexts).toEqual(["1", "2"]);
    });

    test("statistics are available for date columns", async () => {
      const grid = { A1: "2023-01-01", A2: "2023-01-02", A3: "2023-01-01" };
      const model = createModelFromGrid(grid);
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      expect('[data-test-id="non_empty"]').toHaveText("3");
      expect('[data-test-id="unique"]').toHaveText("2");
      expect('[data-test-id="median"]').toHaveText("2023-01-01");
      expect('[data-test-id="average"]').toHaveText("2023-01-01");
      expect('[data-test-id="max"]').toHaveText("2023-01-02");
      expect('[data-test-id="min"]').toHaveText("2023-01-01");
      expect('[data-test-id="m0"]').toHaveText("3");
    });

    test("date occurrences can be calculated by granularity", async () => {
      const grid = { A1: "2023-01-01", A2: "2023-01-02", A3: "2023-01-01" };
      const model = createModelFromGrid(grid);
      await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      await simulateClick(".o-stat-sort-header .o-select");
      const options = document.querySelectorAll<HTMLOptionElement>(".o-popover .o-select-option");
      const optionValues = Array.from(options).map((option) => option.dataset.id);
      expect(optionValues).toEqual(["year", "quarter", "month", "week", "weekday", "day", "date"]);
      await simulateClick('.o-select-option[data-id="year"]');
      expect('[data-test-id="2023"]').toHaveText("3");
      await simulateClick(".o-stat-sort-header .o-select");
      await simulateClick('.o-select-option[data-id="weekday"]');
      expect('[data-test-id="d0"]').toHaveText("2");
      expect('[data-test-id="d1"]').toHaveText("1");
    });
  });

  test("the date sort icon follows the sort order of the date occurrences", async () => {
    const model = createModelFromGrid({ A1: "2023-01-01", A2: "2023-01-02", A3: "2023-01-01" });
    await mountSpreadsheet({ model });
    setSelection(model, ["A1:A3"]);
    await simulateClick(".o-data-analysis-button");
    const header = ".o-stat-sort-header";
    const toggle = `${header} .o-button-icon`;
    const caretUp = `${toggle} [data-icon='arrow_drop_up']`;
    const caretDown = `${toggle} [data-icon='arrow_drop_down']`;
    const caretUpDown = `${toggle} .o-caret-sort-icon`;

    expect(caretUpDown).toHaveCount(1);

    await simulateClick(toggle);
    expect(caretUp).toHaveCount(1);

    await simulateClick(toggle);
    expect(caretDown).toHaveCount(1);

    await simulateClick(toggle);
    expect(caretUpDown).toHaveCount(1);
  });

  describe("hovering a stat row highlights matching cells", () => {
    test("hovering a stat row highlights matching cells", async () => {
      const grid = { A1: "apple", A2: "banana", A3: "banana" };
      const model = createModelFromGrid(grid);
      const { env } = await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      triggerMouseEvent('[data-test-id="banana"]', "mouseenter");
      await nextTick();
      expect(getHighlightsFromPlugin(env.getPlugin)).toHaveLength(2);
      triggerMouseEvent('[data-test-id="banana"]', "mouseleave");
      await nextTick();
      expect(getHighlightsFromPlugin(env.getPlugin)).toHaveLength(0);
    });

    test("hovering a day of month row highlights the dates of that day", async () => {
      // 2023-01-04 is a Wednesday (weekday 3): it must not match day 3
      const grid = { A1: "2023-01-03", A2: "2023-01-04", A3: "2023-02-03" };
      const model = createModelFromGrid(grid);
      const { env } = await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      await simulateClick(".o-stat-sort-header .o-select");
      await simulateClick('.o-select-option[data-id="day"]');
      triggerMouseEvent('[data-test-id="dom3"]', "mouseenter");
      await nextTick();
      expect(getHighlightsFromPlugin(env.getPlugin).map(flattenHighlightRange)).toMatchObject([
        { zone: toZone("A1") },
        { zone: toZone("A3") },
      ]);
    });

    test("hovering a date row highlights the cells of that date, whatever the time", async () => {
      const grid = { A1: "2023-01-15 10:00", A2: "2023-01-16", A3: "2023-01-15" };
      const model = createModelFromGrid(grid);
      const { env } = await mountSpreadsheet({ model });
      setSelection(model, ["A1:A3"]);
      await simulateClick(".o-data-analysis-button");
      await simulateClick(".o-stat-sort-header .o-select");
      await simulateClick('.o-select-option[data-id="date"]');
      const jan15 = getEvaluatedCell(model, "A3").value;
      triggerMouseEvent(`[data-test-id="${jan15}"]`, "mouseenter");
      await nextTick();
      expect(getHighlightsFromPlugin(env.getPlugin).map(flattenHighlightRange)).toMatchObject([
        { zone: toZone("A1") },
        { zone: toZone("A3") },
      ]);
    });

    test("hovering a stat row does not highlight the header", async () => {
      const grid = { A2: "apple", A3: "apple", A4: "banana", A5: "banana" };
      const model = createModelFromGrid(grid);
      const { env } = await mountSpreadsheet({ model });
      createTable(model, "A2:A5");
      setSelection(model, ["A1:A5"]);
      await simulateClick(".o-data-analysis-button");
      triggerMouseEvent('[data-test-id="apple"]', "mouseenter");
      await nextTick();
      expect(getHighlightsFromPlugin(env.getPlugin)).toHaveLength(1);
      triggerMouseEvent('[data-test-id="apple"]', "mouseleave");
      await nextTick();
      expect(getHighlightsFromPlugin(env.getPlugin)).toHaveLength(0);
    });
  });
});
