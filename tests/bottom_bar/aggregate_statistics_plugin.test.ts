import { PluginInstance } from "@odoo/owl";
import { Model } from "../../src";
import { functionRegistry } from "../../src/functions/function_registry";
import { AggregateStatisticsPlugin } from "../../src/owl_plugins/aggregate_statistics_plugin";
import {
  activateSheet,
  addCellToSelection,
  createSheet,
  hideRows,
  selectAll,
  selectCell,
  setAnchorCorner,
  setCellContent,
  setFormat,
  setSelection,
} from "../test_helpers/commands_helpers";
import { getCellError, getEvaluatedCell } from "../test_helpers/getters_helpers";
import { addToRegistry } from "../test_helpers/helpers";
import { makeOwlPluginManager } from "../test_helpers/owl_plugins_helpers";

function makePlugin(model: Model = new Model()) {
  const { getPlugin } = makeOwlPluginManager([AggregateStatisticsPlugin], { model });
  return { plugin: getPlugin(AggregateStatisticsPlugin), model };
}

describe("Aggregate statistic functions", () => {
  test("functions are applied on deduplicated cells in zones", () => {
    const { plugin, model } = makePlugin();
    setCellContent(model, "A1", "1");
    setCellContent(model, "A2", "2");
    setCellContent(model, "A3", "3");

    setSelection(model, ["A1:A2"]);
    let statisticFnResults = plugin.statisticFnResults();
    expect(statisticFnResults["Count"]?.value?.()).toBe(2);

    // expand selection with the range A3:A2
    addCellToSelection(model, "A3");
    setAnchorCorner(model, "A2");

    // A2 is now present in two selection
    statisticFnResults = plugin.statisticFnResults();
    expect(statisticFnResults["Count"]?.value?.()).toBe(3);
  });

  test.each(["Count", "Count Numbers"])("%s aggregate does not inherit format", (statName) => {
    const { plugin, model } = makePlugin();
    setCellContent(model, "A1", "1");
    setCellContent(model, "A2", "2");
    setCellContent(model, "A3", "3");

    setFormat(model, "A1:A3", "0.00%");

    setSelection(model, ["A1:A3"]);
    const statisticFnResults = plugin.statisticFnResults();
    expect(statisticFnResults[statName]?.format()).toBe("");
  });

  test.each(["Avg", "Min", "Max"])("%s aggregate inherits first found format", (statName) => {
    const { plugin, model } = makePlugin();
    setCellContent(model, "A1", "Hello");
    setCellContent(model, "A2", "1");
    setCellContent(model, "A3", "2");

    setFormat(model, "A2", "0.00%");

    setSelection(model, ["A1:A3"]);
    const statisticFnResults = plugin.statisticFnResults();
    expect(statisticFnResults[statName]?.format()).toBe("0.00%");
  });

  test("Sum inherits first found format that is not a date", () => {
    const { plugin, model } = makePlugin();
    setCellContent(model, "A1", "Hello");
    setCellContent(model, "A2", "1");
    setCellContent(model, "A3", "2");

    setFormat(model, "A2", "mm/dd/yyyy");
    setFormat(model, "A3", "0.00%");

    setSelection(model, ["A1:A3"]);
    const statisticFnResults = plugin.statisticFnResults();
    expect(statisticFnResults["Sum"]?.format()).toBe("0.00%");
  });

  test("Sum is not visible when only selecting numbers that are dates", () => {
    const { plugin, model } = makePlugin();
    setCellContent(model, "A1", "Hello");
    setCellContent(model, "A2", "1");
    setCellContent(model, "A3", "2");

    setFormat(model, "A2:A3", "mm/dd/yyyy");

    setSelection(model, ["A1:A3"]);
    const statisticFnResults = plugin.statisticFnResults();
    expect(statisticFnResults["Sum"]).toBeUndefined();
  });

  test("statistic function should not include hidden rows/columns in calculations", () => {
    const { plugin, model } = makePlugin();
    setCellContent(model, "A1", "1");
    setCellContent(model, "A2", "2");
    setCellContent(model, "A3", "3");

    setSelection(model, ["A1:A4"]);
    let statisticFnResults = plugin.statisticFnResults();
    expect(statisticFnResults["Sum"]?.value?.()).toBe(6);

    hideRows(model, [1, 2]);
    statisticFnResults = plugin.statisticFnResults();
    expect(statisticFnResults["Sum"]?.value?.()).toBe(1);
  });

  describe("return undefined if the types handled by the function are not present among the types of the selected cells", () => {
    let model: Model;
    let plugin: PluginInstance<typeof AggregateStatisticsPlugin>;
    beforeEach(() => {
      ({ plugin, model } = makePlugin());
      setCellContent(model, "A1", "24");
      setCellContent(model, "A2", "=42");
      setCellContent(model, "A3", "107% of people don't get statistics");
      setCellContent(model, "A4", "TRUE");
      setCellContent(model, "A5", "=A5");
      setCellContent(model, "A6", "=A7");
    });

    test('return the "SUM" value only on cells interpreted as number', () => {
      // select the range A1:A7
      selectCell(model, "A1");
      setAnchorCorner(model, "A7");
      let statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Sum"]?.value?.()).toBe(66);

      selectCell(model, "A7");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Sum"]?.value).toBe(undefined);
    });

    test('return the "Avg" result only on cells interpreted as number', () => {
      // select the range A1:A7
      selectCell(model, "A1");
      setAnchorCorner(model, "A7");
      let statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Avg"]?.value?.()).toBe(22);

      selectCell(model, "A7");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Avg"]?.value).toBe(undefined);
    });

    test('return "Min" value only on cells interpreted as number', () => {
      // select the range A1:A7
      selectCell(model, "A1");
      setAnchorCorner(model, "A7");
      let statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Min"]?.value?.()).toBe(0);

      selectCell(model, "A7");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Min"]?.value).toBe(undefined);
    });

    test('return the "Max" value only on cells interpreted as number', () => {
      // select the range A1:A7
      selectCell(model, "A1");
      setAnchorCorner(model, "A7");
      let statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Max"]?.value?.()).toBe(42);

      selectCell(model, "A7");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Max"]?.value).toBe(undefined);
    });

    test('return the "Count" value on all types of interpreted cells except on cells interpreted as empty', () => {
      // select the range A1:A7
      selectCell(model, "A1");
      setAnchorCorner(model, "A7");
      let statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Count"]?.value?.()).toBe(6);

      selectCell(model, "A7");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Count"]?.value).toBe(undefined);
    });

    test('return the "Count numbers" value on all types of interpreted cells except on cells interpreted as empty', () => {
      selectCell(model, "A1");
      let statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Count Numbers"]?.value?.()).toBe(1);

      selectCell(model, "A2");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Count Numbers"]?.value?.()).toBe(1);

      selectCell(model, "A3");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Count Numbers"]?.value?.()).toBe(0);

      selectCell(model, "A4");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Count Numbers"]?.value?.()).toBe(0);

      selectCell(model, "A5");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Count Numbers"]?.value?.()).toBe(0);

      // select the range A6:A7
      selectCell(model, "A6");
      setAnchorCorner(model, "A7");
      statisticFnResults = plugin.statisticFnResults();
      expect(statisticFnResults["Count"]?.value?.()).toBe(1);
    });
  });

  test("raise error from compilation with specific error message", () => {
    addToRegistry(functionRegistry, "TWOARGSNEEDED", {
      description: "any function",
      compute: () => {
        return { value: true };
      },
      args: [
        { name: "arg1", description: "", type: ["ANY"] },
        { name: "arg2", description: "", type: ["ANY"] },
      ],
    });

    const model = new Model();
    setCellContent(model, "A1", "=TWOARGSNEEDED(42)");

    expect(getEvaluatedCell(model, "A1").value).toBe("#BAD_EXPR");
    expect(getCellError(model, "A1")).toBe(
      `Invalid number of arguments for the TWOARGSNEEDED function. Expected 2 minimum, but got 1 instead.`
    );
  });

  test("Statistics are recomputed when switching sheets", () => {
    const { plugin, model } = makePlugin();
    setCellContent(model, "A1", "1");
    setCellContent(model, "A2", "2");
    setCellContent(model, "A3", "3");
    selectAll(model);
    const sId1 = model.getters.getActiveSheetId();
    const sId2 = "sh2";
    createSheet(model, { sheetId: sId2 });
    setCellContent(model, "A2", "4", sId2);
    setCellContent(model, "A3", "4", sId2);
    expect(plugin.statisticFnResults()["Count"]?.value?.()).toBe(3);
    activateSheet(model, sId2);
    selectAll(model);
    expect(plugin.statisticFnResults()["Count"]?.value?.()).toBe(2);
    activateSheet(model, sId1);
    selectAll(model);
    expect(plugin.statisticFnResults()["Count"]?.value?.()).toBe(3);
  });

  test("statistic is updated when a cell format changes", () => {
    const { plugin, model } = makePlugin();
    setCellContent(model, "A1", '=IF(CELL("format",B1)="0.00%",3,0)');
    setSelection(model, ["A1"]);

    expect(plugin.statisticFnResults()["Sum"]?.value?.()).toBe(0);

    setFormat(model, "B1", "0.00%");
    expect(plugin.statisticFnResults()["Sum"]?.value?.()).toBe(3);
  });
});
