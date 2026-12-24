import { Model } from "../../src";
import { ColumnAnalysis } from "../../src/helpers/data_statistics/data_analysis";
import { createDataAnalysisPlugin } from "../data_statistics/data_analysis_plugin.test";
import { createTable, setCellContent, setFormat } from "../test_helpers";
import { createModelFromGrid } from "../test_helpers/helpers";
import { createModelWithPivot, updatePivot } from "../test_helpers/pivot_helpers";

function analyzeColumn(model: Model, xc: string): ColumnAnalysis {
  const plugin = createDataAnalysisPlugin(model, [xc]);
  return plugin.analyzedColumns()[0];
}

function columnType(model: Model, xc: string): string {
  return analyzeColumn(model, xc).type;
}

describe("analyzeColumns", () => {
  test("all-error column", () => {
    const model = createModelFromGrid({ A1: "=1/0", A2: "=1/0" });
    expect(columnType(model, "A1:A2")).toBe("error");
  });

  test("numeric column", () => {
    const model = createModelFromGrid({ A1: "1", A2: "2", A3: "3" });
    expect(columnType(model, "A1:A3")).toBe("number");
  });

  test("date column", () => {
    const model = new Model();
    setCellContent(model, "A1", "1/1/2024");
    setCellContent(model, "A2", "2/1/2024");
    setFormat(model, "A1:A2", "mm/dd/yyyy");
    expect(columnType(model, "A1:A2")).toBe("date");
  });

  test("percentage column — explicit format", () => {
    const model = new Model();
    setCellContent(model, "A1", "0.3");
    setCellContent(model, "A2", "0.5");
    setFormat(model, "A1:A2", "0%");
    expect(columnType(model, "A1:A2")).toBe("percentage");
  });

  test("categorical column — low unique ratio", () => {
    const model = createModelFromGrid({
      A1: "apple",
      A2: "banana",
      A3: "apple",
      A4: "banana",
      A5: "apple",
    });
    expect(columnType(model, "A1:A5")).toBe("categorical");
  });

  test("label column — high unique ratio", () => {
    const model = createModelFromGrid({
      A1: "Alice",
      A2: "Bob",
      A3: "Charlie",
      A4: "Dave",
    });
    expect(columnType(model, "A1:A4")).toBe("label");
  });

  test("boolean column", () => {
    const model = createModelFromGrid({ A1: "=TRUE", A2: "=FALSE" });
    expect(columnType(model, "A1:A2")).toBe("boolean");
  });
});

describe("header detection", () => {
  test("header is taken from the table header row", () => {
    const model = createModelFromGrid({ A1: "Revenue", A2: "100", A3: "200", A4: "300" });
    createTable(model, "A1:A4");
    const plugin = createDataAnalysisPlugin(model, ["A1:A4"]);
    const col = plugin.analyzedColumns()[0];
    expect(plugin.hasHeader()).toBe(true);
    expect(col.title).toBe("Revenue");
    expect(col.rowCount).toBe(3);
  });

  test("table header is detected even when the header row is not part of the analyzed zone", () => {
    const model = createModelFromGrid({ A1: "Revenue", A2: "100", A3: "200", A4: "300" });
    createTable(model, "A1:A4");
    const plugin = createDataAnalysisPlugin(model, ["A2:A4"]);
    const col = plugin.analyzedColumns()[0];
    expect(plugin.hasHeader()).toBe(false);
    expect(col.title).toBe("Revenue");
    expect(col.rowCount).toBe(3);
  });

  test("table header is detected even when the header row is not part of the analyzed zone in multicolumn", () => {
    const model = createModelFromGrid({
      A1: "Revenue",
      A2: "100",
      A3: "200",
      A4: "300",
      B1: "Cost",
      B2: "50",
      B3: "100",
      B4: "150",
    });
    createTable(model, "A1:B4");
    const plugin = createDataAnalysisPlugin(model, ["A2:A4", "B2:B4"]);
    const cols = plugin.analyzedColumns();
    expect(plugin.hasHeader()).toBe(false);
    expect(cols[0].title).toBe("Revenue");
    expect(cols[0].rowCount).toBe(3);
    expect(cols[1].title).toBe("Cost");
    expect(cols[1].rowCount).toBe(3);
  });

  test("table without a header -> no title", () => {
    const model = createModelFromGrid({ A1: "100", A2: "200", A3: "300" });
    createTable(model, "A1:A3", { numberOfHeaders: 0 });
    const plugin = createDataAnalysisPlugin(model, ["A1:A3"]);
    const col = plugin.analyzedColumns()[0];
    expect(plugin.hasHeader()).toBe(false);
    expect(col.title).toBeUndefined();
    expect(col.rowCount).toBe(3);
  });

  test("the analyzed zone extends past the table and the header is not in the zone -> no title", () => {
    const model = createModelFromGrid({
      A1: "Revenue",
      A2: "100",
      A3: "200",
      A4: "300",
      A5: "400",
    });
    createTable(model, "A1:A3");
    const plugin = createDataAnalysisPlugin(model, ["A2:A5"]);
    const col = plugin.analyzedColumns()[0];
    expect(plugin.hasHeader()).toBe(false);
    expect(col.title).toBeUndefined();
    expect(col.rowCount).toBe(4);
  });

  test("header is detected from a pivot table with a row groupby", () => {
    const model = createModelWithPivot("A1:I22");
    updatePivot(model, "1", {
      columns: [],
      rows: [{ fieldName: "Salesperson" }],
      measures: [{ id: "revenue:sum", fieldName: "Expected Revenue", aggregator: "sum" }],
      style: { tableStyleId: "PivotTableStyleMedium9" },
    });
    setCellContent(model, "A25", "=PIVOT(1)");
    const plugin = createDataAnalysisPlugin(model, ["B27:B28"]);
    const col = plugin.analyzedColumns()[0];
    expect(plugin.hasHeader()).toBe(false);
    expect(col.title).toBe("Expected Revenue");
    expect(col.rowCount).toBe(2);
  });
});
