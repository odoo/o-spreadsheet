import { getPivotIconSvg } from "../../src/components/icons/icons";
import { PIVOT_COLLAPSE_ICON_SIZE } from "../../src/constants";
import { clickGridIcon, hoverGridIcon } from "../test_helpers/dom_helper";
import { getCellIcons } from "../test_helpers/getters_helpers";
import { createModelFromGrid, mountSpreadsheet, nextTick } from "../test_helpers/helpers";
import { addPivot } from "../test_helpers/pivot_helpers";

const collapseIconSVG = getPivotIconSvg(false, false);
const expandIconSVG = getPivotIconSvg(true, false);

describe("Pivot collapse icon", () => {
  test("Can collapse pivot row", async () => {
    // prettier-ignore
    const grid = {
        A1: "Customer", B1: "Price",  C1: "Year", D1: "=PIVOT(1)",
        A2: "Alice",    B2: "10",     C2: "2020",
        A3: "Alice",    B3: "20",     C3: "2021",
    };
    const model = createModelFromGrid(grid);
    addPivot(model, "A1:C3", {
      rows: [{ fieldName: "Customer" }, { fieldName: "Year" }],
      measures: [{ id: "Price", fieldName: "Price", aggregator: "sum" }],
    });
    const { env } = await mountSpreadsheet({ model });

    expect(getCellIcons(model, "D3")[0].svg).toEqual(collapseIconSVG);
    await clickGridIcon(env, "D3");

    expect(getCellIcons(model, "D3")[0].svg).toEqual(expandIconSVG);
    expect(model.getters.getPivotCoreDefinition("1").collapsedDomains).toEqual({
      ROW: [[{ field: "Customer", value: "Alice", type: "char" }]],
      COL: [],
    });

    await clickGridIcon(env, "D3");
    expect(getCellIcons(model, "D3")[0].svg).toEqual(collapseIconSVG);
    expect(model.getters.getPivotCoreDefinition("1").collapsedDomains).toEqual({
      ROW: [],
      COL: [],
    });
  });

  test("Can collapse pivot column", async () => {
    // prettier-ignore
    const grid = {
        A1: "Customer", B1: "Price",  C1: "Year", D1: "=PIVOT(1)",
        A2: "Alice",    B2: "10",     C2: "2020",
        A3: "Alice",    B3: "20",     C3: "2021",
    };
    const model = createModelFromGrid(grid);
    addPivot(model, "A1:C3", {
      columns: [{ fieldName: "Customer" }, { fieldName: "Year" }],
      measures: [{ id: "Price", fieldName: "Price", aggregator: "sum" }],
    });
    const { env } = await mountSpreadsheet({ model });

    expect(getCellIcons(model, "E1")[0].svg).toEqual(collapseIconSVG);
    await clickGridIcon(env, "E1");

    expect(getCellIcons(model, "E1")[0].svg).toEqual(expandIconSVG);
    expect(model.getters.getPivotCoreDefinition("1").collapsedDomains).toEqual({
      COL: [[{ field: "Customer", value: "Alice", type: "char" }]],
      ROW: [],
    });

    await clickGridIcon(env, "E1");
    expect(getCellIcons(model, "E1")[0].svg).toEqual(collapseIconSVG);
    expect(model.getters.getPivotCoreDefinition("1").collapsedDomains).toEqual({
      ROW: [],
      COL: [],
    });
  });

  test("Pivot collapse icon is disabled in readonly mode", async () => {
    // prettier-ignore
    const grid = {
        A1: "Customer", B1: "Price",  C1: "Year", D1: "=PIVOT(1)",
        A2: "Alice",    B2: "10",     C2: "2020",
        A3: "Alice",    B3: "20",     C3: "2021",
    };
    const model = createModelFromGrid(grid);
    addPivot(model, "A1:C3", {
      rows: [{ fieldName: "Customer" }, { fieldName: "Year" }],
      measures: [{ id: "Price", fieldName: "Price", aggregator: "sum" }],
    });
    model.updateMode("readonly");
    const { env, fixture } = await mountSpreadsheet({ model });

    await hoverGridIcon(env, "D3");
    expect(fixture.querySelector<HTMLElement>(".o-grid-overlay")!.style.cursor).toBe("inherit");

    await clickGridIcon(env, "D3");
    expect(model.getters.getPivotCoreDefinition("1").collapsedDomains).toBeUndefined();
  });

  test("Collapse icon is not visible when showing formulas", async () => {
    // prettier-ignore
    const grid = {
        A1: "Customer", B1: "Price",  C1: "Year", D1: "=PIVOT(1)",
        A2: "Alice",    B2: "10",     C2: "2020",
        A3: "Alice",    B3: "20",     C3: "2021",
    };
    const model = createModelFromGrid(grid);
    addPivot(model, "A1:C3", {
      columns: [{ fieldName: "Customer" }, { fieldName: "Year" }],
      measures: [{ id: "Price", fieldName: "Price", aggregator: "sum" }],
    });
    await mountSpreadsheet({ model });

    expect(getCellIcons(model, "E1")[0].size).toBe(PIVOT_COLLAPSE_ICON_SIZE);
    model.dispatch("SET_FORMULA_VISIBILITY", { show: true });
    await nextTick();
    expect(getCellIcons(model, "E1")[0].size).toBe(0);
  });
});
