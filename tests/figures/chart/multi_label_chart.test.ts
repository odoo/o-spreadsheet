import { findGroups } from "../../../src/components/figures/chart/chartJs/chartjs_grouped_labels_plugin";
import { getCategoryAxisTickLabels, getChartConfiguration } from "../../test_helpers/chart_helpers";
import { createChart } from "../../test_helpers/commands_helpers";
import { createModelFromGrid } from "../../test_helpers/helpers";

describe("findGroups", () => {
  test("empty labels are treated as is", () => {
    expect(findGroups(["2024", "", "", "2025", ""], true)).toEqual([
      { start: 0, end: 0, label: "2024" },
      { start: 1, end: 2, label: "" },
      { start: 3, end: 3, label: "2025" },
      { start: 4, end: 4, label: "" },
    ]);
  });

  test("contiguous identical labels are grouped", () => {
    expect(findGroups(["A", "A", "B", "B"], true)).toEqual([
      { start: 0, end: 1, label: "A" },
      { start: 2, end: 3, label: "B" },
    ]);
  });

  test("merge=false keeps every label as its own group", () => {
    expect(findGroups(["A", "A", "B", "B"], false)).toEqual([
      { start: 0, end: 0, label: "A" },
      { start: 1, end: 1, label: "A" },
      { start: 2, end: 2, label: "B" },
      { start: 3, end: 3, label: "B" },
    ]);
  });
});

describe("multiple label ranges", () => {
  test.each(["line", "bar", "scatter", "combo"] as const)(
    "%s chart with multiple label ranges",
    (chartType) => {
      // prettier-ignore
      const model = createModelFromGrid({
        A1: "A", B1: "X1", C1: "1", D1: "10",
        A2: "B", B2: "X2", C2: "2", D2: "20",
      });

      createChart(
        model,
        {
          type: chartType,
          dataSource: {
            type: "range",
            dataSets: [{ dataSetId: "0", dataRange: "Sheet1!C1:D2" }],
            dataSetsHaveTitle: false,
            labelRanges: ["Sheet1!B1:B2", "Sheet1!A1:A2"],
          },
          dataSetStyles: {},
        },
        "chartId"
      );

      const ticksLabels = getCategoryAxisTickLabels(model, "chartId");
      expect(ticksLabels).toEqual(["A", "B"]);

      const config = getChartConfiguration(model, "chartId");
      const labels = config.data.labels;
      expect(labels).toEqual(["A", "B"]);

      const parentCategories = config.options.plugins?.chartGroupedLabelsPlugin?.parentCategories;
      expect(parentCategories).toEqual([["X1", "X2"]]);
    }
  );

  function createMultiLabelBarChart(
    grid: Record<string, string>,
    labelRanges: string[],
    dataRange: string,
    definition: { mergeGroups?: boolean } = {}
  ) {
    const model = createModelFromGrid(grid);
    createChart(
      model,
      {
        type: "bar",
        dataSource: {
          type: "range",
          dataSets: [{ dataSetId: "0", dataRange }],
          dataSetsHaveTitle: false,
          labelRanges,
        },
        dataSetStyles: {},
        ...definition,
      },
      "chartId"
    );
    return getChartConfiguration(model, "chartId").options.plugins?.chartGroupedLabelsPlugin;
  }

  test("consecutive identical secondary labels are merged by default", () => {
    // prettier-ignore
    const grid = {
      A1: "2024", B1: "Q1", C1: "1",
      A2: "2025", B2: "Q2", C2: "2",
    };
    const plugin = createMultiLabelBarChart(grid, ["Sheet1!A1:A2", "Sheet1!B1:B2"], "Sheet1!C1:C2");
    expect(plugin?.mergeGroups).toBe(true);
  });

  test("can disable merging of consecutive identical secondary labels", () => {
    // prettier-ignore
    const grid = {
      A1: "2024", B1: "Q1", C1: "1",
      A2: "2025", B2: "Q2", C2: "2",
    };
    const plugin = createMultiLabelBarChart(
      grid,
      ["Sheet1!A1:A2", "Sheet1!B1:B2"],
      "Sheet1!C1:C2",
      { mergeGroups: false }
    );
    expect(plugin?.mergeGroups).toBe(false);
  });

  test("a secondary level with a single group spanning all the labels is not displayed", () => {
    // prettier-ignore
    const grid = {
      A1: "World", B1: "2024", C1: "Q1", D1: "1",
      A2: "World", B2: "2025", C2: "Q2", D2: "2",
    };
    const plugin = createMultiLabelBarChart(
      grid,
      ["Sheet1!A1:A2", "Sheet1!B1:B2", "Sheet1!C1:C2"],
      "Sheet1!D1:D2"
    );
    expect(plugin?.parentCategories).toEqual([["2024", "2025"]]);
  });

  test("no grouped labels when every secondary level spans all the labels", () => {
    // prettier-ignore
    const grid = {
      A1: "2024", B1: "Q1", C1: "1",
      A2: "2024", B2: "Q2", C2: "2",
    };
    const plugin = createMultiLabelBarChart(grid, ["Sheet1!A1:A2", "Sheet1!B1:B2"], "Sheet1!C1:C2");
    expect(plugin?.parentCategories).toBeUndefined();
  });

  test("grouped labels are capped to the 3 levels closest to the axis", () => {
    // prettier-ignore
    const grid = {
      A1: "L4a", B1: "L3a", C1: "L2a", D1: "L1a", E1: "A", F1: "1",
      A2: "L4b", B2: "L3b", C2: "L2b", D2: "L1b", E2: "B", F2: "2",
    };
    const plugin = createMultiLabelBarChart(
      grid,
      ["Sheet1!A1:A2", "Sheet1!B1:B2", "Sheet1!C1:C2", "Sheet1!D1:D2", "Sheet1!E1:E2"],
      "Sheet1!F1:F2"
    );
    expect(plugin?.parentCategories).toEqual([
      ["L1a", "L1b"],
      ["L2a", "L2b"],
      ["L3a", "L3b"],
    ]);
  });

  test("horizontal bar chart with multiple label ranges draws secondary labels on the y-axis", () => {
    // prettier-ignore
    const model = createModelFromGrid({
      A1: "A", B1: "X1", C1: "2",
      A2: "B", B2: "X2", C2: "2",
    });

    createChart(
      model,
      {
        type: "bar",
        horizontal: true,
        dataSource: {
          type: "range",
          dataSets: [{ dataSetId: "0", dataRange: "Sheet1!C1:C2" }],
          dataSetsHaveTitle: false,
          labelRanges: ["Sheet1!B1:B2", "Sheet1!A1:A2"],
        },
        dataSetStyles: {},
      },
      "chartId"
    );

    const config = getChartConfiguration(model, "chartId");
    const plugin = config.options.plugins?.chartGroupedLabelsPlugin;
    expect(plugin?.indexAxis).toBe("y");
    expect(plugin?.parentCategories).toEqual([["X1", "X2"]]);
  });
});
