import { CellComposerStore } from "../../../src/components/composer/composer/cell_composer_store";
import { selectCell, setCellContent } from "../../test_helpers/commands_helpers";
import { makeStore } from "../../test_helpers/stores";

describe("Function auto complete", () => {
  test("start with exact match, but with other proposals", () => {
    const { store: composer, model } = makeStore(CellComposerStore);
    setCellContent(model, "A1", "=SUM");
    composer.startEdition();
    const autoComplete = composer.autocompleteProvider;
    const proposals = autoComplete?.proposals;
    expect(proposals).toHaveLength(10);
    expect(proposals?.[0].text).toEqual("SUM");
    expect(proposals?.[1].text).toEqual("SUMIF");
    autoComplete?.selectProposal(proposals![0].text);
    expect(composer.currentContent).toEqual("=SUM(");
  });

  test("typing an exact match that also matches other functions keeps the proposals", () => {
    const { store: composer } = makeStore(CellComposerStore);
    composer.startEdition();
    composer.setCurrentContent("=PI");
    const proposals = composer.autocompleteProvider?.proposals.map((p) => p.text);
    expect(proposals).toContain("PI");
    expect(proposals).toContain("PIVOT");
  });

  test("typing a single exact match closes the auto complete", () => {
    const { store: composer } = makeStore(CellComposerStore);
    composer.startEdition();
    composer.setCurrentContent("=vlookup");
    expect(composer.autocompleteProvider).toBeUndefined();
  });

  test("function auto complete uses fuzzy search", () => {
    const { store: composer, model } = makeStore(CellComposerStore);
    setCellContent(model, "A1", "=VOK");
    composer.startEdition();
    const autoComplete = composer.autocompleteProvider;
    const proposals = autoComplete?.proposals;
    expect(proposals).toHaveLength(1);
    expect(proposals?.[0].text).toBe("VLOOKUP");
    autoComplete?.selectProposal(proposals![0].text);
    expect(composer.currentContent).toEqual("=VLOOKUP(");
  });

  test("reselect cell with existing content shows correct autocomplete proposals", () => {
    const { store: composer, model } = makeStore(CellComposerStore);
    setCellContent(model, "A1", "=PI");
    selectCell(model, "A1");
    composer.startEdition();
    const autoComplete = composer.autocompleteProvider;
    const proposals = autoComplete?.proposals;
    expect(proposals).not.toHaveLength(0);
    expect(proposals?.[0].text).toBe("PI");
    autoComplete?.selectProposal(proposals![0].text);
    expect(composer.currentContent).toEqual("=PI(");
  });
});
