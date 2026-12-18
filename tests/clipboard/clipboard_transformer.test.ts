import { Model } from "../../src";
import { parseOSClipboardContent } from "../../src/helpers/clipboard/clipboard_helpers";
import { ClipboardPlugin } from "../../src/owl_plugins/clipboard_owl_plugin";
import {
  CrossSpreadsheetClipboardTransformer,
  crossSpreadsheetClipboardTransformerRegistry,
} from "../../src/registries/clipboard_handlers_registries";
import {
  addDataValidation,
  addEqualCf,
  copy,
  getCellText,
  paste,
  pasteFromOSClipboard,
  setCellContent,
} from "../test_helpers";
import { addToRegistry } from "../test_helpers/helpers";
import { makeOwlPluginManager } from "../test_helpers/owl_plugins_helpers";

/**
 * A bogus cross spreadsheet transformer for testing purposes.
 * It collects all the SUM formulas from the copied content, transforms them to either PRODUCT
 * or MINUS depending on if a formula has the number "42", and writes something in A1 to confirm the operation was done.
 */
const sumTransformer: CrossSpreadsheetClipboardTransformer<any, any> = {
  collectData(getters, copiedContent, handlers) {
    const sums: string[] = [];
    for (const { handlerName, handler } of handlers) {
      handler.mapFormulas(copiedContent[handlerName], (formula) => {
        if (formula.includes("SUM")) {
          sums.push(formula);
        }
        return formula;
      });
    }
    return sums;
  },
  onCrossSpreadsheetPaste(getters, dispatch, notification, sums: string[]) {
    dispatch("UPDATE_CELL", {
      sheetId: getters.getActiveSheetId(),
      col: 0,
      row: 0,
      content: `Sums transformed !`,
    });
    const replaceWith = sums.some((formula) => formula.includes("42")) ? "PRODUCT" : "MINUS";
    return replaceWith;
  },
  transform(replaceWith, copiedContent, handlers) {
    for (const { handlerName, handler } of handlers) {
      handler.mapFormulas(copiedContent[handlerName], (formula) => {
        return formula.replace("SUM", replaceWith);
      });
    }
  },
};

beforeEach(() => {
  addToRegistry(crossSpreadsheetClipboardTransformerRegistry, "sumTransformer", sumTransformer);
});

function makeTwoSpreadsheets() {
  const modelA = new Model();
  const { getPlugin } = makeOwlPluginManager([], { model: modelA });
  const pluginA = getPlugin(ClipboardPlugin);
  const modelB = new Model();
  makeOwlPluginManager([], { model: modelB }).getPlugin(ClipboardPlugin);
  return { modelA, pluginA, modelB };
}

describe("Cross spreadsheet clipboard transformer", () => {
  test("Can transform a SUM cell", async () => {
    const { modelA, pluginA, modelB } = makeTwoSpreadsheets();
    setCellContent(modelA, "A1", "=SUM(1,2)");

    copy(modelA, "A1:A2");
    const osClipboardContent = parseOSClipboardContent(
      await pluginA.getClipboardTextAndImageContent()
    );
    pasteFromOSClipboard(modelB, "E1", osClipboardContent);

    expect(getCellText(modelB, "A1")).toBe("Sums transformed !");
    expect(getCellText(modelB, "E1")).toBe("=MINUS(1,2)");
  });

  test("Formulas in CFs/DVs are also transformed", async () => {
    const { modelA, pluginA, modelB } = makeTwoSpreadsheets();
    setCellContent(modelA, "A1", "=SUM(1,2)");
    addEqualCf(modelA, "A1:A2", { bold: true }, "=SUM(42)");
    addDataValidation(modelA, "A1:A2", "id", { type: "isEqual", values: ["=SUM(B1)"] });

    copy(modelA, "A1:A2");
    const osClipboardContent = parseOSClipboardContent(
      await pluginA.getClipboardTextAndImageContent()
    );
    pasteFromOSClipboard(modelB, "E1", osClipboardContent);

    expect(getCellText(modelB, "A1")).toBe("Sums transformed !");
    expect(getCellText(modelB, "E1")).toBe("=PRODUCT(1,2)");

    const sheetId = modelB.getters.getActiveSheetId();
    expect(modelB.getters.getDataValidationRules(sheetId)[0]?.criterion.values).toEqual([
      "=PRODUCT(B1)",
    ]);

    expect(modelB.getters.getConditionalFormats(sheetId)[0]?.rule).toMatchObject({
      values: ["=PRODUCT(42)"],
    });
  });

  test("Transformer is not used on normal copy paste", () => {
    const { model } = makeOwlPluginManager([]);
    setCellContent(model, "A1", "=SUM(1,2)");
    copy(model, "A1:A2");

    paste(model, "E1");
    expect(getCellText(model, "A1")).toBe("=SUM(1,2)");
    expect(getCellText(model, "E1")).toBe("=SUM(1,2)");
  });
});
