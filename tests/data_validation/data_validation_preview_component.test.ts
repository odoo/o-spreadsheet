import { DataValidationRuleData, DEFAULT_LOCALE, Model } from "../../src";
import { DataValidationPreview } from "../../src/components/side_panel/data_validation/dv_preview/dv_preview";
import { SidePanelPlugin } from "../../src/components/side_panel/side_panel/side_panel_plugin";
import { toZone } from "../../src/helpers/zones";
import { criterionEvaluatorRegistry } from "../../src/registries/criterion_registry";
import { DataValidationCriterion } from "../../src/types/data_validation";
import { OwlPluginGetter, SpreadsheetActionEnv } from "../../src/types/spreadsheet_env";
import { addDataValidation, updateLocale } from "../test_helpers/commands_helpers";
import { click, triggerMouseEvent } from "../test_helpers/dom_helper";
import {
  flattenHighlightRange,
  getHighlightsFromPlugin,
  mountComponent,
  mountSpreadsheet,
  nextTick,
  spyModelDispatch,
} from "../test_helpers/helpers";

const testDataValidationRule: DataValidationRuleData = {
  id: "id",
  ranges: ["A1"],
  criterion: { type: "containsText", values: ["foo"] },
};

describe("Data validation preview", () => {
  let fixture: HTMLElement;
  let model: Model;
  let env: SpreadsheetActionEnv;
  let getPlugin: OwlPluginGetter;

  async function mountDataValidationPreview(ruleData: DataValidationRuleData) {
    model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    const rule = {
      ...ruleData,
      id: "1",
      ranges: ruleData.ranges.map((range) => model.getters.getRangeFromSheetXC(sheetId, range)),
    };
    ({ fixture, model, env, getPlugin } = await mountComponent(DataValidationPreview, {
      props: { rule },
    }));
  }

  test("Single range is displayed", async () => {
    const rule = { ...testDataValidationRule, ranges: ["A1"] };
    await mountDataValidationPreview(rule);

    const displayedRange = fixture.querySelector(".o-dv-preview-ranges") as HTMLElement;
    expect(displayedRange.textContent).toBe("A1");
  });

  test("Multiple ranges are displayed", async () => {
    const rule = { ...testDataValidationRule, ranges: ["A1", "A2"] };
    await mountDataValidationPreview(rule);

    const displayedRange = fixture.querySelector(".o-dv-preview-ranges") as HTMLElement;
    expect(displayedRange.textContent).toBe("A1, A2");
  });

  test("Can delete rule from preview", async () => {
    await mountDataValidationPreview(testDataValidationRule);
    const spyDispatch = spyModelDispatch(model);
    const sheetId = model.getters.getActiveSheetId();
    await click(fixture, ".o-dv-delete-button");
    expect(spyDispatch).toHaveBeenCalledWith("REMOVE_DATA_VALIDATION_RULE", {
      id: "1",
      sheetId,
    });
  });

  test("Ranges of hovered previews are highlighted", async () => {
    const rule = { ...testDataValidationRule, ranges: ["A1", "A3"] };
    await mountDataValidationPreview(rule);
    expect(getHighlightsFromPlugin(env.getPlugin)).toEqual([]);
    triggerMouseEvent(".o-dv-preview", "mouseenter");
    expect(getHighlightsFromPlugin(env.getPlugin).map(flattenHighlightRange)).toMatchObject([
      { zone: toZone("A1") },
      { zone: toZone("A3") },
    ]);
    triggerMouseEvent(".o-dv-preview", "mouseleave");
    expect(getHighlightsFromPlugin(env.getPlugin)).toEqual([]);
  });

  test("Highlights disappear when preview is unmounted", async () => {
    model = new Model();
    addDataValidation(model, "A1", "ruleId", testDataValidationRule.criterion);
    ({ fixture, env, getPlugin } = await mountSpreadsheet({ model }));
    getPlugin(SidePanelPlugin).open("DataValidation");
    await nextTick();
    triggerMouseEvent(".o-dv-preview", "mouseenter");
    expect(getHighlightsFromPlugin(env.getPlugin)).not.toEqual([]);
    getPlugin(SidePanelPlugin).close();
    await nextTick();
    expect(getHighlightsFromPlugin(env.getPlugin)).toEqual([]);
  });

  describe("Date rules previews", () => {
    beforeEach(() => {
      model = new Model();
    });

    function getCriterionPreview(criterion: DataValidationCriterion) {
      return criterionEvaluatorRegistry
        .get(criterion.type)
        .getPreview(criterion, model.getters)
        .toString();
    }

    test("dateIs with exact date", () => {
      const description = getCriterionPreview({
        type: "dateIs",
        values: ["1/1/2001"],
        dateValue: "exactDate",
      });
      expect(description).toBe("Date is 1/1/2001");
    });

    test("dateIs with relative dates", () => {
      const criterion: DataValidationCriterion = {
        type: "dateIs",
        values: [],
        dateValue: "tomorrow",
      };

      let description = getCriterionPreview({ ...criterion, dateValue: "tomorrow" });
      expect(description).toBe("Date is tomorrow");

      description = getCriterionPreview({ ...criterion, dateValue: "yesterday" });
      expect(description).toBe("Date is yesterday");

      description = getCriterionPreview({ ...criterion, dateValue: "today" });
      expect(description).toBe("Date is today");

      description = getCriterionPreview({ ...criterion, dateValue: "lastWeek" });
      expect(description).toBe("Date is in the past week");

      description = getCriterionPreview({ ...criterion, dateValue: "lastMonth" });
      expect(description).toBe("Date is in the past month");

      description = getCriterionPreview({ ...criterion, dateValue: "lastYear" });
      expect(description).toBe("Date is in the past year");
    });

    test("Number in exactDate value is formatted as a date", () => {
      const description = getCriterionPreview({
        type: "dateIs",
        values: ["0"],
        dateValue: "exactDate",
      });
      expect(description).toBe("Date is 12/30/1899");
    });

    test("Date is formatted based on locale", () => {
      updateLocale(model, { ...DEFAULT_LOCALE, dateFormat: "yyyy-mm-dd" });

      const description = getCriterionPreview({
        type: "dateIs",
        values: ["0"],
        dateValue: "exactDate",
      });
      expect(description).toBe("Date is 1899-12-30");
    });
  });
});
