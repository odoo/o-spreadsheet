import { createNamedRange, selectCell, setCellContent } from "../../test_helpers/commands_helpers";
import { nextTick } from "../../test_helpers/helpers";
import { makeComposerPlugin } from "../../test_helpers/owl_plugins_helpers";

describe("Function auto complete", () => {
  test("start with exact match, but with other proposals", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "=SUM");
    composer.startEdition();
    await nextTick();
    const proposals = composer.autoCompleteProposals;
    expect(proposals).toHaveLength(10);
    expect(proposals?.[0].text).toEqual("SUM");
    expect(proposals?.[1].text).toEqual("SUMIF");
    composer.insertAutoCompleteValue(proposals![0]);
    expect(composer.currentContent).toEqual("=SUM(");
  });

  test("typing a single exact match does not shows the autocomplete", async () => {
    const { store: composer } = makeStore(CellComposerStore);
    composer.startEdition("=");
    composer.setCurrentContent("=VLOOKUP");
    await nextTick();
    expect(composer.autoCompleteProposals.length).toEqual(0);
  });

  test("typing a non-single exact match shows the autocomplete", async () => {
    const { store: composer } = makeStore(CellComposerStore);
    composer.startEdition("=");
    composer.setCurrentContent("=PI"); // Has PI and PIVOT formulas
    await nextTick();
    expect(composer.autoCompleteProposals.length).not.toEqual(0);
    expect(composer.autoCompleteProposals[0].text).toEqual("PI");
  });

  test("autocomplete is shown again when typing after selecting a proposal", async () => {
    const { store: composer, model } = makeStore(CellComposerStore);
    createNamedRange(model, "MyRange", "B1:B10");
    composer.startEdition("=MyR");
    await nextTick();
    composer.insertAutoCompleteValue(composer.autoCompleteProposals[0]);
    await nextTick();
    expect(composer.currentContent).toBe("=MyRange");
    expect(composer.isAutoCompleteDisplayed).toBe(false);

    composer.setCurrentContent("=MyRang");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).toEqual(["MyRange"]);
  });

  test.each(["=TRUE", "=true", "=FALSE", "=false"])(
    "typing %s does not show the autocomplete",
    async (content) => {
      const { store: composer } = makeStore(CellComposerStore);
      composer.startEdition("=");
      composer.setCurrentContent(content);
      await nextTick();
      expect(composer.isAutoCompleteDisplayed).toBe(false);
    }
  );

  test("function auto complete uses fuzzy search", async () => {
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "=VOK");
    composer.startEdition();
    await nextTick();
    const proposals = composer.autoCompleteProposals;
    expect(proposals).toHaveLength(1);
    expect(proposals?.[0].text).toBe("VLOOKUP");
    composer.insertAutoCompleteValue(proposals![0]);
    expect(composer.currentContent).toEqual("=VLOOKUP(");
  });

  test("reselect cell with existing content shows correct autocomplete proposals", async () => {
<<<<<<< 7239f720cd6520e774a4c2481973cf720d53ae22:tests/composer/auto_complete/function_auto_complete_plugin.test.ts
    const { composer, model } = makeComposerPlugin();
    setCellContent(model, "A1", "=VLOOKUP");
||||||| b4b8f4e4359664d5d693d1e397983b8307684db4:tests/composer/auto_complete/function_auto_complete_store.test.ts
    const { store: composer, model } = makeStore(CellComposerStore);
    setCellContent(model, "A1", "=VLOOKUP");
=======
    const { store: composer, model } = makeStore(CellComposerStore);
    setCellContent(model, "A1", "=VLOOKU");
>>>>>>> 9afaaaf4bed33012f3b5469cfb89b52e6e3ec117:tests/composer/auto_complete/function_auto_complete_store.test.ts
    selectCell(model, "A1");
    composer.startEdition();
    await nextTick();
    const proposals = composer.autoCompleteProposals;
    expect(proposals).toHaveLength(1);
    expect(proposals?.[0].text).toBe("VLOOKUP");
    composer.insertAutoCompleteValue(proposals![0]);
    expect(composer.currentContent).toEqual("=VLOOKUP(");
  });

  test("Function autocomplete also shows named ranges", async () => {
    const { composer, model } = makeComposerPlugin();
    createNamedRange(model, "VLookupNamedRange", "B1:B10");
    setCellContent(model, "A1", "=VLOOKUP");
    composer.startEdition();
    await nextTick();

    const proposals = composer.autoCompleteProposals;
    expect(proposals).toHaveLength(2);
    expect(proposals[0].text).toBe("VLOOKUP");
    expect(proposals[1].text).toBe("VLookupNamedRange");

    composer.insertAutoCompleteValue(proposals[1]);
    expect(composer.currentContent).toBe("=VLookupNamedRange"); // No parentheses for named ranges
  });

  test("Autocomplete works if the named range has the same name as a formula", async () => {
    const { composer, model } = makeComposerPlugin();
    createNamedRange(model, "VLOOKUP", "B1:B10");
    setCellContent(model, "A1", "=VLOOK");
    composer.startEdition();
    await nextTick();

    const proposals = composer.autoCompleteProposals;
    expect(proposals).toHaveLength(2);
    expect(proposals?.[0].text).toBe("VLOOKUP");
    expect(proposals?.[1].text).toBe("VLOOKUP");

    // Insert the formula
    composer.insertAutoCompleteValue(proposals[0]);
    expect(composer.currentContent).toBe("=VLOOKUP(");

    // Restart edition
    setCellContent(model, "A1", "=VLOOK");
    composer.startEdition();
    await nextTick();

    // Insert the named range
    composer.insertAutoCompleteValue(composer.autoCompleteProposals[1]);
    expect(composer.currentContent).toBe("=VLOOKUP"); // No parentheses for named ranges
  });

  test("Autocomplete is closed after selecting a named range from an empty content", async () => {
    const { composer, model } = makeComposerPlugin();
    createNamedRange(model, "MyRange", "B1:B10");

    composer.startEdition("=MyRa");
    await nextTick();
    expect(composer.autoCompleteProposals).toHaveLength(1);

    composer.insertAutoCompleteValue(composer.autoCompleteProposals[0]);
    await nextTick();
    expect(composer.currentContent).toBe("=MyRange");
    expect(composer.autoCompleteProposals).toHaveLength(0);
    expect(composer.editionMode()).toBe("editing");
  });

  test("Autocomplete is closed after selecting a named range from a content that already has the named range", async () => {
    const { composer, model } = makeComposerPlugin();
    createNamedRange(model, "MyRange", "B1:B10");
    setCellContent(model, "A1", "=MyR");

    composer.startEdition();
    await nextTick();
    expect(composer.autoCompleteProposals).toHaveLength(1);

    composer.insertAutoCompleteValue(composer.autoCompleteProposals[0]);
    await nextTick();
    expect(composer.currentContent).toBe("=MyRange");
    expect(composer.autoCompleteProposals).toHaveLength(0);
    expect(composer.editionMode()).toBe("editing");
  });
});
