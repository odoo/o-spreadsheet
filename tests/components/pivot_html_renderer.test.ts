import { Model, UID } from "../../src";
import { PivotHTMLRenderer } from "../../src/components/pivot_html_renderer/pivot_html_renderer";
import { SpreadsheetPivotCoreDefinition } from "../../src/types/pivot";
import {
  createSheet,
  deleteContent,
  evaluateCells,
  insertPivotWithTable,
} from "../test_helpers/commands_helpers";
import { click } from "../test_helpers/dom_helper";
import { getCellText } from "../test_helpers/getters_helpers";
import { createModelFromGrid, mountComponent } from "../test_helpers/helpers";
import { addPivot } from "../test_helpers/pivot_helpers";

let fixture: HTMLElement;

async function mountPivotHtmlRenderer(
  model: Model,
  pivotId: UID,
  onCellClicked: PivotHTMLRenderer["props"]["onCellClicked"] = () => {}
) {
  const props = {
    pivotId,
    onCellClicked,
    model,
  };
  const sheetId = model.getters.getActiveSheetId();
  model.dispatch("PIVOT_START_PRESENCE_TRACKING", { pivotId, sheetId });
  evaluateCells(model);
  ({ fixture } = await mountComponent(PivotHTMLRenderer, { model, props }));
}

// prettier-ignore
const PARTNER_GRID = {
  A1: "Foo", B1: "Bar",   C1: "Product", D1: "Probability", E1: "Date",
  A2: "12",  B2: "TRUE",  C2: "xphone",  D2: "10",          E2: "2016-04-14",
  A3: "1",   B3: "TRUE",  C3: "xpad",    D3: "11",          E3: "2016-10-26",
  A4: "17",  B4: "TRUE",  C4: "xpad",    D4: "95",          E4: "2016-12-15",
  A5: "2",   B5: "FALSE", C5: "xpad",    D5: "15",          E5: "2016-12-11",
};

const PROBABILITY_AVG = {
  id: "Probability:avg",
  fieldName: "Probability",
  aggregator: "avg",
};

function createPartnerPivotModel(definition: Partial<SpreadsheetPivotCoreDefinition>): Model {
  const model = createModelFromGrid(PARTNER_GRID);
  addPivot(model, "A1:E5", definition);
  return model;
}

/**
 * Write the whole pivot as static formulas in G1, then delete the content of
 * the given cell.
 */
function insertPivotAndRemoveCell(model: Model, xc: string): string {
  const pivotId = model.getters.getPivotIds()[0];
  insertPivotWithTable(model, "G1", pivotId, "static");
  const formula = getCellText(model, xc);
  deleteContent(model, [xc]);
  return formula;
}

describe("Pivot HTML Renderer", () => {
  test("Rendering a simple pivot table", async () => {
    // prettier-ignore
    const grid = {
      A1: "Name",  B1: "Age", C1: "Score",
      A2: "Alice", B2: "25",  C2: "90",
      A3: "Bob",   B3: "30",  C3: "85",
    };
    const model = createModelFromGrid(grid);
    addPivot(model, "A1:C3", {
      rows: [{ fieldName: "Name" }],
      measures: [{ id: "Score", fieldName: "Score", aggregator: "count" }],
    });

    await mountPivotHtmlRenderer(model, model.getters.getPivotIds()[0]);
    expect(fixture).toMatchSnapshot();
  });

  test("Pivot with all formula on sheet", async () => {
    // prettier-ignore
    const grid = {
      A1: "Name",                            B1: "Age",                                    C1: "Score",
      A2: "Alice",                           B2: "25",                                     C2: "90",
      A3: "Bob",                             B3: "30",                                     C3: "85",

      A5: "",                                B5: "=PIVOT.HEADER(1)",
      A6: "",                                B6: `=PIVOT.HEADER(1,"measure","Score")`,
      A7: `=PIVOT.HEADER(1,"Name","Alice")`, B7: `=PIVOT.VALUE(1,"Score","Name","Alice")`,
      A8: `=PIVOT.HEADER(1,"Name","Bob")`,   B8: `=PIVOT.VALUE(1,"Score","Name","Bob")`,
      A9: "=PIVOT.HEADER(1)",                B9: `=PIVOT.VALUE(1,"Score")`,
    };
    const model = createModelFromGrid(grid);
    addPivot(model, "A1:C3", {
      rows: [{ fieldName: "Name" }],
      measures: [{ id: "Score", fieldName: "Score", aggregator: "count" }],
    });
    await mountPivotHtmlRenderer(model, model.getters.getPivotIds()[0]);
    expect(fixture.querySelectorAll(".o_missing_value")).toHaveLength(0);
    await click(fixture, "input[type=checkbox]");
    expect(fixture.querySelector("table")).toBeNull();
    expect(fixture.querySelector(".alert-info")?.innerHTML).toEqual(
      "This pivot has no cell missing on this sheet"
    );
  });

  test("Pivot with all formula on another sheet", async () => {
    // prettier-ignore
    const grid = {
      A1: "Name",                            B1: "Age",                                    C1: "Score",
      A2: "Alice",                           B2: "25",                                     C2: "90",
      A3: "Bob",                             B3: "30",                                     C3: "85",

      A5: "",                                B5: "=PIVOT.HEADER(1)",
      A6: "",                                B6: `=PIVOT.HEADER(1,"measure","Score")`,
      A7: `=PIVOT.HEADER(1,"Name","Alice")`, B7: `=PIVOT.VALUE(1,"Score","Name","Alice")`,
      A8: `=PIVOT.HEADER(1,"Name","Bob")`,   B8: `=PIVOT.VALUE(1,"Score","Name","Bob")`,
      A9: "=PIVOT.HEADER(1)",                B9: `=PIVOT.VALUE(1,"Score")`,
    };
    const model = createModelFromGrid(grid);
    addPivot(model, "A1:C3", {
      rows: [{ fieldName: "Name" }],
      measures: [{ id: "Score", fieldName: "Score", aggregator: "count" }],
    });
    createSheet(model, { activate: true });
    await mountPivotHtmlRenderer(model, model.getters.getPivotIds()[0]);
    expect(fixture.querySelectorAll(".o_missing_value")).toHaveLength(8);
  });

  test("Clicking a header gives its formula to the onCellClicked prop", async () => {
    const model = createPartnerPivotModel({
      columns: [{ fieldName: "Foo" }],
      rows: [{ fieldName: "Bar" }],
      measures: [PROBABILITY_AVG],
    });
    insertPivotWithTable(model, "G1");
    evaluateCells(model);
    const onCellClicked = jest.fn();
    await mountPivotHtmlRenderer(model, "1", onCellClicked);

    const header = fixture.querySelectorAll("tr")[0].querySelectorAll("th")[1];
    expect(header).toHaveText("1");
    await click(header);
    expect(onCellClicked).toHaveBeenCalledTimes(1);
    expect(onCellClicked).toHaveBeenCalledWith(getCellText(model, "H1"));
  });

  test("pivot dialog with row date field (day)", async () => {
    const model = createPartnerPivotModel({
      rows: [{ fieldName: "Date", granularity: "day" }],
      columns: [],
      measures: [PROBABILITY_AVG],
    });
    await mountPivotHtmlRenderer(model, "1");

    const firstRowHeader = fixture.querySelectorAll("tr")[2].querySelector("th");
    expect(firstRowHeader).toHaveText("14 Apr 2016");
  });

  test("pivot dialog with col date field (day)", async () => {
    const model = createPartnerPivotModel({
      columns: [{ fieldName: "Date", granularity: "day" }],
      rows: [],
      measures: [PROBABILITY_AVG],
    });
    await mountPivotHtmlRenderer(model, "1");

    const firstColHeader = fixture.querySelectorAll("tr")[0].querySelectorAll("th")[1];
    expect(firstColHeader).toHaveText("14 Apr 2016");
  });

  test("Insert missing value modal can show only the values not used in the current sheet", async () => {
    const model = createPartnerPivotModel({
      columns: [{ fieldName: "Foo" }],
      rows: [{ fieldName: "Bar" }],
      measures: [PROBABILITY_AVG],
    });
    const formula = insertPivotAndRemoveCell(model, "H3");
    const onCellClicked = jest.fn();
    await mountPivotHtmlRenderer(model, "1", onCellClicked);

    expect(".o_missing_value").toHaveCount(1);
    expect("th").toHaveCount(14);
    expect("td").toHaveCount(15);

    await click(fixture, "input[type=checkbox]");
    expect(".o_missing_value").toHaveCount(1);
    expect("th").toHaveCount(4);
    expect("td").toHaveCount(1);

    await click(fixture, ".o_missing_value");
    expect(onCellClicked).toHaveBeenCalledTimes(1);
    expect(onCellClicked).toHaveBeenCalledWith(formula);
  });

  test("Insert missing pivot value with two level of grouping", async () => {
    const model = createPartnerPivotModel({
      rows: [{ fieldName: "Bar" }, { fieldName: "Product" }],
      columns: [],
      measures: [PROBABILITY_AVG],
    });
    insertPivotAndRemoveCell(model, "H4");
    await mountPivotHtmlRenderer(model, "1");

    expect("th").toHaveCount(9);
    expect("td").toHaveCount(6);

    await click(fixture, "input[type=checkbox]");
    expect(".o_missing_value").toHaveCount(1);
    expect("td").toHaveCount(2);
    // the "TRUE" parent row is kept to give context to the missing "xphone" row
    expect([...fixture.querySelectorAll("tr")].at(-2)?.querySelector("th")).toHaveText("TRUE");
    expect([...fixture.querySelectorAll("tr")].at(-1)?.querySelector("th")).toHaveText("xphone");
  });

  test("Insert missing value modal can show only the values not used in the current sheet with multiple levels", async () => {
    const model = createPartnerPivotModel({
      columns: [{ fieldName: "Foo" }, { fieldName: "Product" }],
      rows: [{ fieldName: "Bar" }],
      measures: [PROBABILITY_AVG],
    });
    const formula = insertPivotAndRemoveCell(model, "H4");
    const onCellClicked = jest.fn();
    await mountPivotHtmlRenderer(model, "1", onCellClicked);

    expect(".o_missing_value").toHaveCount(1);
    expect("th").toHaveCount(18);

    await click(fixture, "input[type=checkbox]");
    expect(".o_missing_value").toHaveCount(1);
    expect("th").toHaveCount(5);
    expect("td").toHaveCount(1);

    await click(fixture, ".o_missing_value");
    expect(onCellClicked).toHaveBeenCalledWith(formula);
  });

  test("One col header as missing value should be displayed", async () => {
    const model = createPartnerPivotModel({
      columns: [{ fieldName: "Foo" }],
      rows: [{ fieldName: "Bar" }],
      measures: [PROBABILITY_AVG],
    });
    const formula = insertPivotAndRemoveCell(model, "H1");
    const onCellClicked = jest.fn();
    await mountPivotHtmlRenderer(model, "1", onCellClicked);

    expect(".o_missing_value").toHaveCount(1);
    expect(".o_missing_value").toHaveText("1");

    await click(fixture, "input[type=checkbox]");
    expect(".o_missing_value").toHaveCount(1);
    expect("th").toHaveCount(3);
    expect("td").toHaveCount(0);

    await click(fixture, ".o_missing_value");
    expect(onCellClicked).toHaveBeenCalledWith(formula);
  });

  test("One row header as missing value should be displayed", async () => {
    const model = createPartnerPivotModel({
      columns: [{ fieldName: "Foo" }],
      rows: [{ fieldName: "Bar" }],
      measures: [PROBABILITY_AVG],
    });
    const formula = insertPivotAndRemoveCell(model, "G3");
    const onCellClicked = jest.fn();
    await mountPivotHtmlRenderer(model, "1", onCellClicked);

    expect(".o_missing_value").toHaveCount(1);
    expect(".o_missing_value").toHaveText("TRUE");

    await click(fixture, "input[type=checkbox]");
    expect(".o_missing_value").toHaveCount(1);
    expect("th").toHaveCount(2);
    expect("td").toHaveCount(0);

    await click(fixture, ".o_missing_value");
    expect(onCellClicked).toHaveBeenCalledWith(formula);
  });

  test("A missing col in the total measures with a pivot of two GB of cols", async () => {
    const model = createPartnerPivotModel({
      columns: [{ fieldName: "Bar" }, { fieldName: "Product" }],
      rows: [],
      measures: [PROBABILITY_AVG, { id: "Foo:sum", fieldName: "Foo", aggregator: "sum" }],
    });
    const formula = insertPivotAndRemoveCell(model, "N4");
    const onCellClicked = jest.fn();
    await mountPivotHtmlRenderer(model, "1", onCellClicked);

    expect(".o_missing_value").toHaveCount(1);
    expect("th").toHaveCount(16);
    expect("td").toHaveCount(8);

    await click(fixture, "input[type=checkbox]");
    expect(".o_missing_value").toHaveCount(1);
    expect("th").toHaveCount(4);
    expect("td").toHaveCount(1);

    await click(fixture, ".o_missing_value");
    expect(onCellClicked).toHaveBeenCalledWith(formula);
  });
});
