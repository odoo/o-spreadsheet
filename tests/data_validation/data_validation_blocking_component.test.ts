import { PluginInstance } from "@odoo/owl";
import { Model, UID } from "../../src";
import { CellComposerPlugin } from "../../src/components/composer/composer/cell_composer_owl_plugin";
import { addDataValidation, setCellContent, updateLocale } from "../test_helpers/commands_helpers";
import { FR_LOCALE } from "../test_helpers/constants";
import { keyDown } from "../test_helpers/dom_helper";
import { getCellContent, getCellRawContent } from "../test_helpers/getters_helpers";
import {
  makeTestComposerPlugin,
  mockNotificationMethods,
  mountSpreadsheet,
  typeInComposerGrid,
} from "../test_helpers/helpers";

describe("Data validation with blocking rule", () => {
  let model: Model;
  let sheetId: UID;
  let composerPlugin: PluginInstance<typeof CellComposerPlugin>;

  beforeEach(async () => {
    model = new Model();
    sheetId = model.getters.getActiveSheetId();
    composerPlugin = makeTestComposerPlugin(model);
  });

  test("Interactive raiseError on inputting invalid value", async () => {
    const raiseError = jest.fn();
    const { getPlugin } = await mountSpreadsheet({ model });
    mockNotificationMethods(getPlugin, { raiseError });
    addDataValidation(model, "A1", "id", { type: "containsText", values: ["ok"] }, "blocking");

    await typeInComposerGrid("hey");
    await keyDown({ key: "Enter" });

    expect(raiseError).toHaveBeenCalled();
    expect(getCellContent(model, "A1")).toBe("");
  });

  test("User can input wrong value in non-blocking DV rule", async () => {
    addDataValidation(model, "A1", "id", { type: "containsText", values: ["ok"] });

    composerPlugin.startEdition("hey");
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("hey");
    expect(model.getters.isDataValidationInvalid({ col: 0, row: 0, sheetId })).toEqual(true);
  });

  test("User can input correct number value in blocking DV rule", async () => {
    addDataValidation(model, "A1", "id", { type: "isEqual", values: ["3"] }, "blocking");

    composerPlugin.startEdition("3");
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("3");
    expect(model.getters.isDataValidationInvalid({ col: 0, row: 0, sheetId })).toEqual(false);
  });

  test("User can input correct localized number value in blocking DV rule", async () => {
    updateLocale(model, FR_LOCALE);
    addDataValidation(model, "A1", "id", { type: "isEqual", values: ["3.5"] }, "blocking");

    composerPlugin.startEdition("3,5");
    composerPlugin.stopEdition();

    expect(getCellRawContent(model, "A1", sheetId)).toBe("3.5");
    expect(model.getters.isDataValidationInvalid({ col: 0, row: 0, sheetId })).toEqual(false);
  });

  test("User cannot input wrong number value in blocking DV rule", async () => {
    addDataValidation(model, "A1", "id", { type: "isBetween", values: ["5", "8"] }, "blocking");
    composerPlugin.startEdition("9");
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("");
  });

  test("User cannot input formula with wrong result in blocking DV rule", async () => {
    setCellContent(model, "B1", "5");
    addDataValidation(model, "A1", "id", { type: "isBetween", values: ["5", "8"] }, "blocking");
    composerPlugin.startEdition("=SUM(B1, 10)");
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("");
  });

  test("User can input formula with correct result in blocking DV rule", async () => {
    setCellContent(model, "B1", "i");
    addDataValidation(model, "A1", "id", { type: "containsText", values: ["hi"] }, "blocking");
    composerPlugin.startEdition('=CONCAT("h", B1)');
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("hi");
  });

  test("User can input localized formula with correct result in blocking DV rule", async () => {
    setCellContent(model, "B1", "5.5");
    updateLocale(model, FR_LOCALE);
    addDataValidation(model, "A1", "id", { type: "isEqual", values: ["10"] }, "blocking");
    composerPlugin.startEdition("=SUM(4,5; B1)");
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("10");
  });

  test("User cannot input formula in error in blocking DV rule", async () => {
    addDataValidation(model, "A1", "id", { type: "containsText", values: ["hi"] }, "blocking");
    composerPlugin.startEdition("=0/0");
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("");
  });

  test("User can input spreading formula in blocking DV rule", async () => {
    addDataValidation(model, "A1", "id", { type: "containsText", values: ["hi"] }, "blocking");
    composerPlugin.startEdition("=MUNIT(6)");
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("1");
  });

  test("User cannot input formula returning 1x1 matrix that fails blocking DV rule", async () => {
    addDataValidation(model, "A1", "id", { type: "containsText", values: ["hi"] }, "blocking");
    composerPlugin.startEdition('=IF(TRUE, A2, "something else")');
    composerPlugin.stopEdition();

    expect(getCellContent(model, "A1")).toBe("");
  });
});
