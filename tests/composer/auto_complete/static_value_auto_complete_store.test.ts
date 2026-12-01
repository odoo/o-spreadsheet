import { addDataValidation, selectCell, setCellContent } from "../../test_helpers/commands_helpers";
import { nextTick } from "../../test_helpers/helpers";
import { makeComposerPlugin } from "../../test_helpers/owl_plugins_helpers";

describe("Static value auto complete", () => {
  test("proposes distinct values of the contiguous block in the same column", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "apple");
    setCellContent(model, "A2", "apricot");
    setCellContent(model, "A3", "apple");
    setCellContent(model, "A4", "banana");
    selectCell(model, "A5");
    composer.startEdition("ap");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).toEqual(["apple", "apricot"]);
  });

  test("ignores values from other columns and from non-contiguous cells", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "apple"); // separated from A4 by empty rows
    setCellContent(model, "B3", "apricot"); // contiguous, but in another column
    setCellContent(model, "A3", "avocado");
    selectCell(model, "A4");
    composer.startEdition("a");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).toEqual(["avocado"]);
  });

  test("no proposal when nothing is typed", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "apple");
    selectCell(model, "A2");
    composer.startEdition();
    await nextTick();
    expect(composer.isAutoCompleteDisplayed).toBe(false);
  });

  test("selecting a proposal replaces the composer content", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "apple");
    selectCell(model, "A2");
    composer.startEdition("ap");
    await nextTick();
    composer.insertAutoCompleteValue(composer.autoCompleteProposals[0]);
    expect(composer.currentContent).toBe("apple");
  });

  test("values are not proposed while typing a formula", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "SUMMARY");
    selectCell(model, "A2");
    composer.startEdition("=SU");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).not.toContain("SUMMARY");
    expect(composer.autoCompleteProposals[0].text).toBe("SUM");
  });

  test("Enter on an unchanged cell commits and leaves edition", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "hello");
    selectCell(model, "A1");
    composer.startEdition();
    await nextTick();
    composer.autoCompleteOrStop("down");
    expect(composer.editionMode()).toBe("inactive");
  });

  test("Number should not autocomplete", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "10");
    selectCell(model, "A2");
    composer.startEdition("1");
    await nextTick();
    expect(composer.autoCompleteProposals).toHaveLength(0);
  });

  test("matching is case-insensitive", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "Apple");
    selectCell(model, "A2");
    composer.startEdition("app");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).toEqual(["Apple"]);
  });

  test("only data validation values are proposed when the cell has a list rule", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "apple");
    setCellContent(model, "A2", "apricot");
    addDataValidation(model, "A3", "id", {
      type: "isValueInList",
      values: ["apex", "banana"],
      displayStyle: "arrow",
    });
    selectCell(model, "A3");
    composer.startEdition("ap");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).toEqual(["apex"]);
  });

  test("editing an existing cell does not propose its own value", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "Hello");
    selectCell(model, "A1");
    composer.startEdition();
    await nextTick();
    expect(composer.isAutoCompleteDisplayed).toBe(false);
  });

  test("ignore column value propositions when a cell has datavalidation", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "apricot");
    addDataValidation(model, "A2", "id", {
      type: "isValueInList",
      values: ["apex", "banana"],
      displayStyle: "arrow",
    });
    selectCell(model, "A2");
    composer.startEdition("apr");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).not.toContain("apricot");
  });
});
