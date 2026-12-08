import { autoCompleteProviders } from "../../../src/registries/auto_completes/auto_complete_registry";
import { registerCleanup } from "../../setup/jest.setup";
import { nextTick } from "../../test_helpers/helpers";
import { makeComposerPlugin } from "../../test_helpers/owl_plugins_helpers";

function addTestProviders(exclusive: boolean) {
  autoCompleteProviders.add("first_test", {
    sequence: 0,
    exclusive,
    getProposals: () => [{ text: "apex" }],
    selectProposal() {},
  });
  autoCompleteProviders.add("second_test", {
    sequence: 1,
    getProposals: () => [{ text: "apricot" }],
    selectProposal() {},
  });
  registerCleanup(() => {
    autoCompleteProviders.remove("first_test");
    autoCompleteProviders.remove("second_test");
  });
}

describe("Auto complete provider chain", () => {
  test("falls through to the next provider when no proposal matches", async () => {
    addTestProviders(false);
    const { composer } = makeComposerPlugin();
    composer.startEdition("apr");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).toEqual(["apricot"]);
  });

  test("an exclusive provider with proposals stops the chain even if none matches", async () => {
    addTestProviders(true);
    const { composer } = makeComposerPlugin();
    composer.startEdition("apr");
    await nextTick();
    expect(composer.isAutoCompleteDisplayed).toBe(false);
  });

  test("an exclusive provider still shows its matching proposals", async () => {
    addTestProviders(true);
    const { composer } = makeComposerPlugin();
    composer.startEdition("ap");
    await nextTick();
    expect(composer.autoCompleteProposals.map((p) => p.text)).toEqual(["apex"]);
  });
});
