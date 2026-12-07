import { Model, PivotSortedColumn, SpreadsheetPivotTable } from "../../../src";
import { SidePanelPlugin } from "../../../src/components/side_panel/side_panel/side_panel_plugin";
import { SidePanels } from "../../../src/components/side_panel/side_panels/side_panels";
import { getPivotTooBigErrorMessage } from "../../../src/components/translations_terms";
import {
  DEFAULT_TOKEN_COLOR,
  PIVOT_INSERT_TABLE_STYLE_ID,
  PIVOT_TOKEN_COLOR,
} from "../../../src/constants";
import { toXC } from "../../../src/helpers/coordinates";
import { datetimeGranularities } from "../../../src/helpers/pivot/pivot_registry";
import { SpreadsheetPivot } from "../../../src/helpers/pivot/spreadsheet_pivot/spreadsheet_pivot";
import { toUnboundedZone, toZone } from "../../../src/helpers/zones";
import { NotificationPlugin } from "../../../src/owl_plugins/notification_owl_plugin";
import { ViewportsPlugin } from "../../../src/owl_plugins/viewports_owl_plugin";
import { topbarMenuRegistry } from "../../../src/registries/menus/topbar_menu_registry";
import { OwlPluginGetter, SpreadsheetActionEnv } from "../../../src/types/spreadsheet_env";
import {
  activateSheet,
  createSheet,
  selectCell,
  setCellContent,
  setViewportOffset,
  undo,
} from "../../test_helpers/commands_helpers";
import {
  click,
  clickAndDrag,
  editSelectComponent,
  getComposerColors,
  keyDown,
  setInputValueAndTrigger,
  simulateClick,
} from "../../test_helpers/dom_helper";
import { getCellText, getEvaluatedCell, getTable } from "../../test_helpers/getters_helpers";
import {
  doAction,
  editStandaloneComposer,
  mockNotificationMethods,
  mountComponent,
  nextTick,
  setGrid,
} from "../../test_helpers/helpers";
import { extendMockGetBoundingClientRect } from "../../test_helpers/mock_helpers";
import { SELECTORS, addPivot, updatePivot } from "../../test_helpers/pivot_helpers";

describe("Spreadsheet pivot side panel", () => {
  let model: Model;
  let fixture: HTMLElement;
  let env: SpreadsheetActionEnv;
  let getPlugin: OwlPluginGetter;
  let notifyUser: jest.Mock;

  beforeEach(async () => {
    notifyUser = jest.fn();
    ({ env, model, fixture, getPlugin } = await mountComponent(SidePanels, {
      providedPlugins: [NotificationPlugin],
    }));
    mockNotificationMethods(getPlugin, { notifyUser });

    // prettier-ignore
    const grid = {
      A1: "Customer", B1: "Product", C1: "Amount",
      A2: "Alice",    B2: "Chair",   C2: "10",
      A3: "Bob",      B3: "Table",   C3: "20",
    };
    setGrid(model, grid);

    addPivot(model, "A1:C3", {}, "1");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "1" });
    await nextTick();
  });

  test("It should correctly be displayed", async () => {
    expect(fixture.querySelector(".o-sidePanel")).toMatchSnapshot();
  });

  test("It should display only the selection input when the dataSet is not valid", async () => {
    updatePivot(model, "1", { dataSet: undefined });
    await nextTick();
    expect(fixture.querySelector(".o-sidePanel")).toMatchSnapshot();
  });

  test("It should be able to change the pivot name", async () => {
    await click(fixture.querySelector(".pivot-defer-update input")!);
    await nextTick();
    await setInputValueAndTrigger(".os-pivot-title", "New Pivot Name");
    expect(model.getters.getPivotName("1")).toEqual("New Pivot Name");
  });

  test("Can add an unbounded zone as the pivot dataset", async () => {
    await setInputValueAndTrigger(".o-selection-input input", "A:C");
    await nextTick();
    await simulateClick(".o-selection-ok");

    expect(".o-selection-input input").toHaveValue("Sheet1!A:C");
    expect(model.getters.getPivotCoreDefinition("1")["dataSet"].zone).toEqual(
      toUnboundedZone("A:C")
    );
  });

  test("Dataset range is not rewritten while typing", async () => {
    await setInputValueAndTrigger(".o-selection-input input", "Sheet1!A1:C");
    await nextTick();
    expect(".o-selection-input input").toHaveValue("Sheet1!A1:C");

    await setInputValueAndTrigger(".o-selection-input input", "Sheet1!A1:C3");
    await nextTick();
    expect(".o-selection-input input").toHaveValue("Sheet1!A1:C3");
  });

  test("Dataset range input stays empty when its last character is deleted", async () => {
    await setInputValueAndTrigger(".o-selection-input input", "S");
    await nextTick();
    await setInputValueAndTrigger(".o-selection-input input", "");
    await nextTick();
    expect(".o-selection-input input").toHaveValue("");
  });

  test("Confirming an empty dataset range displays the pivot range again", async () => {
    await setInputValueAndTrigger(".o-selection-input input", "S");
    await nextTick();
    await setInputValueAndTrigger(".o-selection-input input", "");
    await nextTick();
    await simulateClick(".o-selection-ok");
    expect(".o-selection-input input").toHaveValue("Sheet1!A1:C3");
  });

  test("It should be able to defer updates", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "A3", "20");
    addPivot(model, "A1:A3", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelector(".pivot-defer-update input")!);
    await click(fixture.querySelector(".add-dimension")!);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture, ".o-autocomplete-value");
    expect(model.getters.getPivotCoreDefinition("3").columns).toEqual([]);
    await click(fixture.querySelector(".sp_apply_update")!);
    expect(model.getters.getPivotCoreDefinition("3").columns).toEqual([
      { fieldName: "amount", order: "asc" },
    ]);
  });

  test("single quotes are escaped for measure ids", async () => {
    setCellContent(model, "A1", "Goa'uld");
    setCellContent(model, "A2", "Anubis");
    setCellContent(model, "A3", "Teal'c");
    addPivot(model, "A1:A3", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelectorAll(".add-dimension")[2]);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture.querySelectorAll(".o-autocomplete-value")[1]);
    expect(fixture.querySelector(".o-popover")).toBeNull();
    expect(model.getters.getPivotCoreDefinition("3").measures).toMatchObject([
      {
        id: "Goauld:count",
        fieldName: "Goa'uld",
        aggregator: "count",
      },
    ]);
  });

  test("can add a calculated measure", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "A3", "20");
    addPivot(model, "A1:A3", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelectorAll(".add-dimension")[2]);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture, ".add-calculated-measure");
    expect(fixture.querySelector(".o-popover")).toBeNull();
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      {
        id: "Calculated measure 1:sum",
        fieldName: "Calculated measure 1",
        aggregator: "sum",
        computedBy: {
          formula: "=0",
          sheetId: model.getters.getActiveSheetId(),
        },
      },
    ]);
    await editStandaloneComposer(".pivot-dimension .o-composer", "=1+1");
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      {
        id: "Calculated measure 1:sum",
        fieldName: "Calculated measure 1",
        aggregator: "sum",
        computedBy: {
          formula: "=1+1",
          sheetId: model.getters.getActiveSheetId(),
        },
      },
    ]);
  });

  test("can add a calculated measure without leading equal", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "A3", "20");
    addPivot(model, "A1:A3", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelectorAll(".add-dimension")[2]);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture, ".add-calculated-measure");
    await editStandaloneComposer(".pivot-dimension .o-composer", "1+1");
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      {
        id: "Calculated measure 1:sum",
        fieldName: "Calculated measure 1",
        aggregator: "sum",
        computedBy: {
          formula: "=1+1",
          sheetId: model.getters.getActiveSheetId(),
        },
      },
    ]);
  });

  test("Invalid calculated measure formula have an invalid class on the composer", async () => {
    await click(fixture.querySelectorAll(".add-dimension")[2]);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture, ".add-calculated-measure");
    await editStandaloneComposer(".pivot-dimension .o-composer", "=abcdefg()");
    expect(fixture.querySelector(".o-standalone-composer")).toHaveClass("o-invalid");
  });

  test("can have a computed measure without aggregate", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "A3", "20");
    addPivot(model, "A1:A3", {}, "3");
    const sheetId = model.getters.getActiveSheetId();
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelectorAll(".add-dimension")[2]);
    await click(fixture, ".add-calculated-measure");
    await editSelectComponent(".pivot-measure .o-select", "");
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      {
        id: "Calculated measure 1",
        fieldName: "Calculated measure 1",
        aggregator: "",
        computedBy: { formula: "=0", sheetId },
      },
    ]);
  });

  test("can select a cell in the grid in several sheets", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "A3", "20");
    addPivot(model, "A1:A3", {}, "3");
    const sheet1Id = model.getters.getActiveSheetId();
    const sheet2Id = "sheet2";
    createSheet(model, { sheetId: sheet2Id });
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelectorAll(".add-dimension")[2]);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture, ".add-calculated-measure");
    await editStandaloneComposer(".pivot-dimension .o-composer", "=", { confirm: false });
    selectCell(model, "A1");
    await nextTick();
    expect(fixture.querySelector(".pivot-dimension .o-composer")?.textContent).toEqual("=A1");
    await editStandaloneComposer(".pivot-dimension .o-composer", "+", {
      confirm: false,
      fromScratch: false,
    });
    activateSheet(model, sheet2Id);
    selectCell(model, "A1");
    await nextTick();
    expect(fixture.querySelector(".pivot-dimension .o-composer")?.textContent).toEqual(
      "=A1+Sheet2!A1"
    );
    await keyDown({ key: "Enter" });

    activateSheet(model, sheet2Id);
    // close the side panel and reopen it while the second sheet is active
    await click(fixture.querySelector(".o-sidePanelClose")!);
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    expect(fixture.querySelector(".pivot-dimension .o-composer")?.textContent).toEqual(
      "=Sheet1!A1+Sheet2!A1"
    );

    // reopen in the original sheet
    await click(fixture.querySelector(".o-sidePanelClose")!);
    activateSheet(model, sheet1Id);
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    expect(fixture.querySelector(".pivot-dimension .o-composer")?.textContent).toEqual(
      "=A1+Sheet2!A1"
    );
  });

  test("Calculated measure tokens are correctly colored", async () => {
    setCellContent(model, "C1", "Amount with spaces");
    setCellContent(model, "D1", "Date");
    setCellContent(model, "D2", "01/05/2024");
    setCellContent(model, "D3", "01/05/2025");
    addPivot(
      model,
      "A1:D3",
      {
        columns: [{ fieldName: "Product" }, { fieldName: "Date", granularity: "year" }],
        rows: [{ fieldName: "Customer" }],
        measures: [{ id: "amount with spaces:sum", fieldName: "Amount", aggregator: "sum" }],
      },
      "3"
    );
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelectorAll(".add-dimension")[2]);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture, ".add-calculated-measure");

    await editStandaloneComposer(
      ".pivot-dimension .o-composer",
      "='amount with spaces:sum' + 5 + Product + Customer + NotAField + 'Date:year'",
      { confirm: false }
    );
    await nextTick();

    expect(getComposerColors(fixture.querySelector(".pivot-dimension .o-composer")!)).toMatchObject(
      {
        "'amount with spaces:sum'": PIVOT_TOKEN_COLOR,
        Product: PIVOT_TOKEN_COLOR,
        Customer: PIVOT_TOKEN_COLOR,
        NotAField: DEFAULT_TOKEN_COLOR,
        "'Date:year'": PIVOT_TOKEN_COLOR,
      }
    );
  });

  test("it should not defer update when the dataset is updated", async () => {
    await click(fixture.querySelector(".pivot-defer-update input")!);
    expect((fixture.querySelector(".pivot-defer-update input")! as HTMLInputElement).checked).toBe(
      true
    );
    const input = fixture.querySelector(".o-selection-input input") as HTMLInputElement;
    input.value = "A1:C2";
    input.dispatchEvent(new Event("input"));
    await nextTick();
    await click(fixture.querySelector(".o-selection-ok")!);
    expect(model.getters.getPivotCoreDefinition("1")["dataSet"].zone).toEqual(toZone("A1:C2"));
  });

  test("It should hide range error message if the user updates the range even if the pivot is dirty", async () => {
    updatePivot(model, "1", { dataSet: undefined });
    await nextTick();
    const pivot = model.getters.getPivot("1") as SpreadsheetPivot;
    expect(fixture.querySelector(".sp_range_error_message")?.textContent).toEqual(
      pivot.invalidRangeMessage
    );
    const input = fixture.querySelector(".o-selection-input input") as HTMLInputElement;
    input.value = "A1:C2";
    input.dispatchEvent(new Event("input"));
    await nextTick();
    await click(fixture.querySelector(".o-selection-ok")!);
    expect(fixture.querySelectorAll(".sp_range_error_message")).toHaveLength(0);
  });

  test("Can rename a pivot", async () => {
    await setInputValueAndTrigger(".os-pivot-title", "New Pivot Name");
    expect(model.getters.getPivotName("1")).toEqual("New Pivot Name");
  });

  test("Cannot rename a pivot with an empty name", async () => {
    const name = model.getters.getPivotName("1");
    await setInputValueAndTrigger(".os-pivot-title", "");
    await nextTick();
    expect((fixture.querySelector(".os-pivot-title") as HTMLInputElement).value).toEqual(name);
    expect(model.getters.getPivotName("1")).toEqual(name);
  });

  test("Cannot duplicate a pivot in error", async () => {
    updatePivot(model, "1", { dataSet: undefined });
    expect(model.getters.getPivot("1").isValid()).toBe(false);

    await click(fixture, SELECTORS.COG_WHEEL);
    await click(fixture, SELECTORS.DUPLICATE_PIVOT);
    expect(notifyUser).toHaveBeenCalledWith({
      sticky: false,
      text: "Cannot duplicate a pivot in error.",
      type: "danger",
    });
  });

  test("Can duplicate a pivot and undo the whole action with one step backward", async () => {
    updatePivot(model, "1", {
      style: { tableStyleId: PIVOT_INSERT_TABLE_STYLE_ID },
    });
    await click(fixture, SELECTORS.COG_WHEEL);
    await click(fixture, SELECTORS.DUPLICATE_PIVOT);
    const pivotId = model.getters.getPivotId("2")!;
    expect(model.getters.getPivot(pivotId)).toBeDefined();
    expect(model.getters.getPivotDisplayName(pivotId)).toEqual("(#2) Pivot (copy)");
    expect(fixture.querySelector(".o-sidePanelTitle")?.textContent).toEqual("Pivot #2");
    expect(model.getters.getSheetIds()).toHaveLength(2);
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe(
      "Pivot (copy) (Pivot #2)"
    );
    expect(getCellText(model, "A1")).toBe("=PIVOT(2)");
    expect(getTable(model, "A1")).toMatchObject({
      range: { zone: toZone("A1:A3") },
      config: { styleId: PIVOT_INSERT_TABLE_STYLE_ID },
    });

    undo(model);

    expect(model.getters.getPivotId("2")).toBeUndefined();
    expect(model.getters.getSheetIds()).toHaveLength(1);
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet1");
    expect(getTable(model, "A1")).toBe(undefined);
  });

  test("Can duplicate a pivot when a duplicate sheet name already exists", async () => {
    createSheet(model, { name: "Pivot (copy) (Pivot #2)" });
    await click(fixture, SELECTORS.COG_WHEEL);
    await click(fixture, SELECTORS.DUPLICATE_PIVOT);
    const pivotId = model.getters.getPivotId("2")!;
    expect(model.getters.getPivot(pivotId)).toBeDefined();
    expect(model.getters.getPivotDisplayName(pivotId)).toEqual("(#2) Pivot (copy)");
    expect(fixture.querySelector(".o-sidePanelTitle")?.textContent).toEqual("Pivot #2");
    expect(model.getters.getSheetIds()).toHaveLength(3);
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe(
      "Pivot (copy) (Pivot #2) (1)"
    );
    expect(getCellText(model, "A1")).toBe("=PIVOT(2)");
  });

  test("Can flip axes of a pivot", async () => {
    updatePivot(model, "1", {
      rows: [{ fieldName: "Contact Name", order: "asc" }],
      columns: [{ fieldName: "Active", order: "asc" }],
    });
    await click(fixture, SELECTORS.COG_WHEEL);
    await click(fixture, SELECTORS.FLIP_AXIS_PIVOT);
    const pivotId = model.getters.getPivotId("1")!;
    expect(model.getters.getPivotCoreDefinition(pivotId).rows).toEqual([
      { fieldName: "Active", order: "asc" },
    ]);
    expect(model.getters.getPivotCoreDefinition(pivotId).columns).toEqual([
      { fieldName: "Contact Name", order: "asc" },
    ]);
  });

  test("Pivot dimensions are ordered 'asc' by default", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "A3", "20");
    addPivot(model, "A1:A3", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelector(".add-dimension")!);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture, ".o-autocomplete-value");
    expect(model.getters.getPivotCoreDefinition("3").columns).toEqual([
      { fieldName: "amount", order: "asc" },
    ]);
  });

  test("should reset side panel if discard is clicked", async () => {
    await click(fixture.querySelector(".pivot-defer-update input")!);
    expect(fixture.querySelectorAll(".pivot-dimension")).toHaveLength(0);
    await click(fixture.querySelector(".add-dimension")!);
    expect(fixture.querySelector(".o-popover")).toBeDefined();
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    expect(fixture.querySelectorAll(".pivot-dimension")).toHaveLength(1);
    await click(fixture.querySelector("[data-icon='undo']")!);
    expect(fixture.querySelectorAll(".pivot-dimension")).toHaveLength(0);
  });

  test("can add a calculated measure with defer update", async () => {
    await click(fixture.querySelector(".pivot-defer-update input")!);
    await click(fixture.querySelectorAll(".add-dimension")[2]);
    await click(fixture, ".add-calculated-measure");

    await editStandaloneComposer(".pivot-dimension .o-composer", "=1+");
    await click(fixture.querySelector(".sp_apply_update")!);
    expect(".o-standalone-composer.o-invalid").toHaveCount(1);

    await editStandaloneComposer(".pivot-dimension .o-composer", "=1+1");
    await click(fixture.querySelector(".sp_apply_update")!);
    expect(model.getters.getPivotCoreDefinition("1").measures[0].computedBy?.formula).toBe("=1+1");
  });

  test("filter unsupported measures", async () => {
    setCellContent(model, "A1", "integer");
    setCellContent(model, "A2", "10");
    setCellContent(model, "B1", "float");
    setCellContent(model, "B2", "10.1");
    setCellContent(model, "C1", "bool");
    setCellContent(model, "C2", "true");
    setCellContent(model, "D1", "date");
    setCellContent(model, "D2", "2024/01/01");
    setCellContent(model, "E1", "datetime");
    setCellContent(model, "E2", "2024/01/01 08:00:00");
    setCellContent(model, "F1", "text");
    setCellContent(model, "F2", "hi");
    addPivot(model, "A1:F2", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    const measures = [...fixture.querySelectorAll(".o-autocomplete-value")].map(
      (el) => el.textContent
    );
    expect(measures).toEqual(["Count", "date", "datetime", "float", "integer", "text"]);
  });

  test("defer update option is persistent", async () => {
    const pivotId = model.getters.getPivotIds()[0];
    expect(".pivot-defer-update input").toHaveValue(false);
    expect(model.getters.getPivotCoreDefinition(pivotId).deferUpdates).toBeFalsy();

    await click(fixture, ".pivot-defer-update input");
    expect(".pivot-defer-update input").toHaveValue(true);
    expect(model.getters.getPivotCoreDefinition(pivotId).deferUpdates).toBeTruthy();

    await click(fixture, ".o-sidePanelClose");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId });
    await nextTick();
    expect(".pivot-defer-update input").toHaveValue(true);
  });

  test("Measures have the correct default aggregator", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "B1", "person");
    setCellContent(model, "B2", "Alice");
    addPivot(model, "A1:B2", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();

    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "amount:sum", fieldName: "amount", aggregator: "sum" },
    ]);

    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[2]);
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "amount:sum", fieldName: "amount", aggregator: "sum" },
      { id: "person:count", fieldName: "person", aggregator: "count" },
    ]);
  });

  test("Supports SUM and AVG aggregators for duration fields", async () => {
    setCellContent(model, "A1", "name");
    setCellContent(model, "A2", "Alice");
    setCellContent(model, "B1", "duration");
    setCellContent(model, "B2", "01:30:00");
    addPivot(model, "A1:B2", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[1]);

    // Default aggregator for duration fields is "count"
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "duration:count", fieldName: "duration", aggregator: "count" },
    ]);

    await editSelectComponent(".pivot-measure .o-select", "sum");
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "duration:sum", fieldName: "duration", aggregator: "sum" },
    ]);

    await editSelectComponent(".pivot-measure .o-select", "avg");
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "duration:avg", fieldName: "duration", aggregator: "avg" },
    ]);
  });

  test("can add a datetime measure", async () => {
    setCellContent(model, "A1", "name");
    setCellContent(model, "A2", "Alice");
    setCellContent(model, "B1", "birthdate");
    setCellContent(model, "B2", "1995/12/15");
    addPivot(model, "A1:B2", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "birthdate:count", fieldName: "birthdate", aggregator: "count" },
    ]);
  });

  test("Can add date dimension", async () => {
    setCellContent(model, "G1", "=PIVOT(1)"); // TODO: remove once task 4781740 is done
    setCellContent(model, "A1", "Date");
    setCellContent(model, "A2", "2023-01-01");
    setCellContent(model, "A3", "2023-01-02");
    updatePivot(model, "1", {
      columns: [],
      measures: [{ id: "Amount:sum", fieldName: "Amount", aggregator: "sum" }],
    });
    await nextTick();

    await click(fixture.querySelector(".add-dimension")!);
    const autocompleteEls = [...fixture.querySelectorAll(".o-autocomplete-value")];
    await click(autocompleteEls.find((el) => el.textContent === "Date")!);
    expect(model.getters.getPivotCoreDefinition("1").columns).toMatchObject([
      { fieldName: "Date", granularity: "year" },
    ]);

    await click(fixture.querySelector(".add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    expect(model.getters.getPivotCoreDefinition("1").columns).toMatchObject([
      { fieldName: "Date", granularity: "year" },
      { fieldName: "Date", granularity: "quarter_number" },
    ]);
  });

  test("All granularities are displayed in order and not more than once", async () => {
    setCellContent(model, "G1", "=PIVOT(1)"); // TODO: remove once task 4781740 is done
    setCellContent(model, "A1", "Date");
    setCellContent(model, "A2", "2023-01-01");
    setCellContent(model, "A3", "2023-01-02");
    updatePivot(model, "1", {
      columns: [],
      measures: [{ id: "Amount:sum", fieldName: "Amount", aggregator: "sum" }],
    });
    await nextTick();

    for (let i = 0; i < datetimeGranularities.length; i++) {
      await click(fixture.querySelector(".add-dimension")!);
      await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    }

    expect(model.getters.getPivotCoreDefinition("1").columns).toMatchObject([
      { fieldName: "Date", granularity: "year" },
      { fieldName: "Date", granularity: "quarter_number" },
      { fieldName: "Date", granularity: "month_number" },
      { fieldName: "Date", granularity: "month" },
      { fieldName: "Date", granularity: "iso_week_number" },
      { fieldName: "Date", granularity: "day_of_month" },
      { fieldName: "Date", granularity: "day" },
      { fieldName: "Date", granularity: "day_of_week" },
      { fieldName: "Date", granularity: "hour_number" },
      { fieldName: "Date", granularity: "hour" },
      { fieldName: "Date", granularity: "minute_number" },
      { fieldName: "Date", granularity: "minute" },
      { fieldName: "Date", granularity: "second_number" },
    ]);

    await click(fixture.querySelector(".add-dimension")!);
    const availableFields = [...fixture.querySelectorAll(".o-autocomplete-value")].map(
      (el) => el.textContent
    );
    expect(availableFields).not.toContain("Date");
  });

  test("Date dimensions with undefined granularity is correctly displayed as month", async () => {
    setCellContent(model, "G1", "=PIVOT(1)"); // TODO: remove once task 4781740 is done
    setCellContent(model, "A1", "Date");
    setCellContent(model, "A2", "2023-01-01");
    setCellContent(model, "A3", "2023-01-02");
    updatePivot(model, "1", {
      columns: [{ fieldName: "Date" }],
      measures: [{ id: "Amount:sum", fieldName: "Amount", aggregator: "sum" }],
    });
    await nextTick();

    expect(".pivot-dimension .o-select").toHaveText("Month & Year");

    // Note:  this behaviour is somewhat buggy. The granularity was set to undefined (=month), but adding a new
    // dimension with the same name will set the granularity to year. We decided that the additional
    // code complexity to fix this wasn't worth it.
    await click(fixture.querySelector(".add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    expect(model.getters.getPivotCoreDefinition("1").columns).toMatchObject([
      { fieldName: "Date", granularity: "year" },
      { fieldName: "Date", granularity: "quarter_number" },
    ]);
  });

  test("should preserve the sorting of the dimension after ordering is changed", async () => {
    extendMockGetBoundingClientRect({
      "h-100": () => ({
        height: 100,
        y: 0,
      }),
      /**
       * 'pt-1' is the class of the main div of the pivot dimension
       */
      "pt-1": () => ({
        height: 10,
        y: 0,
      }),
      "o-section-title": () => ({
        height: 10,
        y: 10,
      }),
      "pivot-dimensions": () => ({
        height: 40,
        y: 0,
      }),
    });
    await click(fixture.querySelector(".add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    await editSelectComponent(".pivot-dimension .o-select", "desc");
    expect(model.getters.getPivotCoreDefinition("1").columns).toEqual([
      { fieldName: "Amount", order: "desc" },
    ]);
    await clickAndDrag(
      fixture.querySelector(".pivot-dimension")!,
      { x: 0, y: 30 },
      undefined,
      true
    );
    expect(model.getters.getPivotCoreDefinition("1").rows).toEqual([
      { fieldName: "Amount", order: "desc" },
    ]);
  });

  test("Can add the same measure multiple times", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "B1", "person");
    setCellContent(model, "B2", "Alice");
    addPivot(model, "A1:B2", {}, "3");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();

    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "amount:sum", fieldName: "amount", aggregator: "sum" },
      { id: "amount:sum:2", fieldName: "amount", aggregator: "sum" },
    ]);
  });

  test("Can update the name of a measure", async () => {
    setCellContent(model, "A1", "amount");
    setCellContent(model, "A2", "10");
    setCellContent(model, "B1", "person");
    setCellContent(model, "B2", "Alice");
    addPivot(
      model,
      "A1:B2",
      {
        measures: [{ id: "amount:sum", fieldName: "amount", aggregator: "sum" }],
      },
      "3"
    );
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();

    const input = fixture.querySelector(".pivot-measure input") as HTMLInputElement;
    expect(input.value).toBe("amount");
    await setInputValueAndTrigger(".pivot-measure input", "A lovely name");
    expect(input.value).toBe("A lovely name");

    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      {
        id: "amount:sum",
        fieldName: "amount",
        aggregator: "sum",
        userDefinedName: "A lovely name",
      },
    ]);
  });

  test("notify when no dynamic pivot is visible", async () => {
    setCellContent(model, "A4", "=PIVOT(1)");
    const mockNotify = jest.fn();
    mockNotificationMethods(getPlugin, { notifyUser: mockNotify });

    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[1]);
    // don't notify when only dynamic pivot is visible
    expect(mockNotify).toHaveBeenCalledTimes(0);

    // scroll beyond the =PIVOT formula
    setViewportOffset(env, 0, 1000);

    // add a static pivot in the viewport
    const { bottom: row, right: col } = env.getPlugin(ViewportsPlugin).activeMainViewport;
    setCellContent(model, toXC(col, row), '=PIVOT.VALUE(1, "amount:sum")');
    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[1]);
    expect(mockNotify).toHaveBeenCalledWith({
      text: "Pivot updates only work with dynamic pivot tables. Use the formula '=PIVOT(1)' or re-insert the static pivot from the Data menu.",
      sticky: true,
      type: "info",
    });

    // don't notify a second time
    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[1]);
    expect(mockNotify).toHaveBeenCalledTimes(1);
  });

  test("notification should not be triggered when the pivot opened in the side panel differs from the pivots visible in the viewport.", async () => {
    const mockNotify = jest.fn();
    mockNotificationMethods(getPlugin, { notifyUser: mockNotify });
    const pivotData = { measures: [{ id: "amount:sum", fieldName: "amount", aggregator: "sum" }] };
    addPivot(model, "B1:B2", pivotData, "2");
    // insert the first pivot as static pivot in a new empty sheet
    const sheet2Id = "sheet2";
    createSheet(model, { sheetId: sheet2Id, activate: true });
    const reinsertStaticPivotPath = ["data", "reinsert_static_pivot", "reinsert_static_pivot_1"];
    await doAction(reinsertStaticPivotPath, env, topbarMenuRegistry);
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "2" });
    await nextTick();
    // update the pivot
    await click(fixture.querySelector(".pivot-measure [data-icon='visibility_f']")!);
    expect(mockNotify).toHaveBeenCalledTimes(0);
  });

  test("Invalid pivot dimensions are displayed as such in the side panel", async () => {
    setCellContent(model, "A1", "ValidDimension");
    setCellContent(model, "A2", "10");
    addPivot(
      model,
      "A1:A2",
      {
        columns: [{ fieldName: "ValidDimension" }],
        rows: [{ fieldName: "InvalidDimension" }],
      },
      "2"
    );
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "2" });
    await nextTick();
    const pivotDimensionEls = fixture.querySelectorAll<HTMLElement>(".pivot-dimension")!;
    const validDimensionEl = pivotDimensionEls[0];
    expect(validDimensionEl.classList).not.toContain("pivot-dimension-invalid");
    expect(validDimensionEl.querySelector("[data-icon='warning']")).toBe(null);

    const invalidDimensionEl = pivotDimensionEls[1];
    expect(invalidDimensionEl.classList).toContain("pivot-dimension-invalid");
    expect(invalidDimensionEl.querySelector("[data-icon='warning']")).not.toBe(null);
  });

  test("Can update the name of a computed measure", async () => {
    setCellContent(model, "B1", "person");
    setCellContent(model, "B2", "Alice");
    const sheetId = model.getters.getActiveSheetId();
    addPivot(
      model,
      "B1:B2",
      {
        measures: [
          {
            id: "amount:sum",
            fieldName: "amount",
            aggregator: "sum",
            computedBy: { sheetId, formula: "=10" },
          },
        ],
      },
      "3"
    );
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();

    const input = fixture.querySelector(".pivot-measure input") as HTMLInputElement;
    expect(input.value).toBe("amount");
    await setInputValueAndTrigger(".pivot-measure input", "A lovely name");
    expect(input.value).toBe("A lovely name");

    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      {
        id: "A lovely name:sum",
        fieldName: "A lovely name",
        aggregator: "sum",
        userDefinedName: "A lovely name",
        computedBy: { sheetId, formula: "=10" },
      },
    ]);
  });

  test("can hide and unhide a measure", async () => {
    addPivot(
      model,
      "B1:B2",
      {
        measures: [{ id: "amount:sum", fieldName: "amount", aggregator: "sum" }],
      },
      "3"
    );
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "3" });
    await nextTick();
    await click(fixture.querySelector(".pivot-measure [data-icon='visibility_f']")!);
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "amount:sum", fieldName: "amount", aggregator: "sum", isHidden: true },
    ]);
    await click(fixture.querySelector(".pivot-measure [data-icon='visibility_off_f']")!);
    expect(model.getters.getPivotCoreDefinition("3").measures).toEqual([
      { id: "amount:sum", fieldName: "amount", aggregator: "sum", isHidden: false },
    ]);
  });

  test("Cannot drag a dimension when clicking on one of its clickable element", async () => {
    extendMockGetBoundingClientRect({
      "h-100": () => ({ height: 40, y: 0 }), // side panel, it is the parent container of the drag & drop
      "pt-1": () => ({ height: 10, y: 0 }), // main div of a pivot dimension
      "o-section-title": () => ({ height: 10, y: 10 }),
    });
    updatePivot(model, "1", { columns: [{ fieldName: "Amount" }] });
    await nextTick();

    const dragAndDropContainer = () => fixture.querySelector(".pivot-dimension")?.parentElement;

    expect(dragAndDropContainer()).not.toHaveStyle({ position: "relative" }); // this style is added during the drag & drop

    await clickAndDrag(
      ".pivot-dimension [data-icon='delete_f']",
      { x: 0, y: 30 },
      undefined,
      false
    );
    expect(dragAndDropContainer()).not.toHaveStyle({ position: "relative" });

    await clickAndDrag(".pivot-dimension .o-select", { x: 0, y: 30 }, undefined, false);
    expect(dragAndDropContainer()).not.toHaveStyle({ position: "relative" });
  });

  test("Cannot drag a measure when clicking on one of its clickable element", async () => {
    extendMockGetBoundingClientRect({
      "h-100": () => ({ height: 40, y: 0 }), // side panel, it is the parent container of the drag & drop
      "pt-1": () => ({ height: 10, y: 0 }), // main div of a pivot measure
    });
    updatePivot(model, "1", {
      measures: [
        { id: "amount:sum", fieldName: "amount", aggregator: "sum" },
        { id: "amount:avg", fieldName: "person", aggregator: "avg" },
      ],
    });
    await nextTick();

    expect(".pivot-measure").not.toHaveStyle({ position: "relative" }); // this style is added during the drag & drop

    await clickAndDrag(".pivot-measure [data-icon='delete_f']", { x: 0, y: 30 }, undefined, false);
    expect(".pivot-measure").not.toHaveStyle({ position: "relative" });

    await clickAndDrag(".pivot-measure .o-select", { x: 0, y: 30 }, undefined, false);
    expect(".pivot-measure").not.toHaveStyle({ position: "relative" });

    await clickAndDrag(".pivot-measure .os-input", { x: 0, y: 30 }, undefined, false);
    expect(".pivot-measure").not.toHaveStyle({ position: "relative" });
  });

  test("Pivot with multiple time the same dimension does not crash the side panel", async () => {
    setCellContent(model, "A1", "ValidDimension");
    setCellContent(model, "A2", "10");
    addPivot(model, "A1:A2", {
      columns: [{ fieldName: "ValidDimension" }, { fieldName: "ValidDimension" }],
    });
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "1" });
    await nextTick();
    expect(1).toBe(1);
  });

  describe("Pivot sorting", () => {
    const sortedColumn: PivotSortedColumn = {
      order: "asc",
      measure: "Amount",
      domain: [{ field: "Customer", value: "Bob", type: "char" }],
    };

    beforeEach(async () => {
      addPivot(
        model,
        "A1:C3",
        {
          columns: [{ fieldName: "Customer" }],
          measures: [{ id: "Amount", fieldName: "Amount", aggregator: "sum" }],
          sortedColumn,
        },
        "2"
      );
      getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "2" });
      await nextTick();
    });

    test("Pivot sorting is displayed in the side panel", async () => {
      expect(".o-sidePanel .o-pivot-sort").toHaveCount(1);
      const sortValues = [...fixture.querySelectorAll(".o-sort-card")].map((s) => s.textContent);
      expect(sortValues).toEqual(["Customer = Bob", "Measure = Amount"]);
    });

    test("Does not display sorting for pivot with no sorting or invalid sorting ", async () => {
      updatePivot(model, "2", { sortedColumn: undefined });
      getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "2" });
      await nextTick();
      expect(".o-sidePanel .o-pivot-sort").toHaveCount(0);

      updatePivot(model, "2", {
        sortedColumn: { order: "asc", measure: "Yolo", domain: [] },
      });
      await nextTick();
      expect(".o-sidePanel .o-pivot-sort").toHaveCount(0);
    });

    test("Pivot sorting is removed when removing the sorted measure", async () => {
      expect(model.getters.getPivotCoreDefinition("2").sortedColumn).toEqual(sortedColumn);
      await click(fixture, ".pivot-measure [data-icon='delete_f']");
      expect(model.getters.getPivotCoreDefinition("2").sortedColumn).toBeUndefined();
    });

    test("Pivot sorting is removed when removing a column", async () => {
      expect(model.getters.getPivotCoreDefinition("2").sortedColumn).toEqual(sortedColumn);
      const column = fixture.querySelectorAll(".pivot-dimension")[0];
      await click(column, "[data-icon='delete_f']");
      expect(model.getters.getPivotCoreDefinition("2").sortedColumn).toBeUndefined();
    });

    test("Pivot sorted columns is removed when changing the sorting of a row in the panel", async () => {
      updatePivot(model, "2", {
        rows: [{ fieldName: "Product", order: "asc" }],
      });
      await nextTick();

      const row = fixture.querySelectorAll(".pivot-dimension")[1];
      const select = row.querySelector(".o-select")!;
      expect(model.getters.getPivotCoreDefinition("2").sortedColumn).toEqual(sortedColumn);
      expect(select).toHaveText("Sorted by measure");

      await editSelectComponent(select, "desc");
      expect(model.getters.getPivotCoreDefinition("2").rows).toEqual([
        { fieldName: "Product", order: "desc" },
      ]);
      expect(model.getters.getPivotCoreDefinition("2").sortedColumn).toBeUndefined();
    });
  });

  test("Trying to load a very big pivot will raise an error message", async () => {
    setCellContent(model, "G1", "=PIVOT(1)");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "1" });
    await nextTick();

    jest.spyOn(SpreadsheetPivotTable.prototype, "getNumberOfCells").mockReturnValue(1000000);

    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);

    const errorMessage = getPivotTooBigErrorMessage(1000000, model.getters.getLocale());
    expect(notifyUser).toHaveBeenCalledWith({
      sticky: true,
      text: errorMessage,
      type: "warning",
    });
    expect(getEvaluatedCell(model, "G1").message).toEqual(errorMessage);
    jest.restoreAllMocks();
  });

  test("The size of a very big pivot is measured with the style of the pivot", async () => {
    updatePivot(model, "1", { style: { displayTotals: false } });
    setCellContent(model, "G1", "=PIVOT(1)");
    getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId: "1" });
    await nextTick();

    // the totals the pivot does not display must not be counted
    jest
      .spyOn(SpreadsheetPivotTable.prototype, "getNumberOfCells")
      .mockImplementation((style) => (style.displayTotals ? 1000000 : 600000));

    await click(fixture.querySelector(".o-pivot-measure .add-dimension")!);
    await click(fixture.querySelectorAll(".o-autocomplete-value")[0]);

    const errorMessage = getPivotTooBigErrorMessage(600000, model.getters.getLocale());
    expect(notifyUser).toHaveBeenCalledWith({
      sticky: true,
      text: errorMessage,
      type: "warning",
    });
    // the panel warns with the very number the PIVOT function errors with
    expect(getEvaluatedCell(model, "G1").message).toEqual(errorMessage);
    jest.restoreAllMocks();
  });
});
