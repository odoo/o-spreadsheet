import { Model } from "../../../src";
import { clickableCellRegistry } from "../../../src/registries/cell_clickable_registry";
import { simulateClick } from "../../test_helpers";
import { mountSpreadsheet, nextTick } from "../../test_helpers/helpers";

test("Stale clickable cell does not execute its action if its condition is false", async () => {
  let activeCondition = true;
  clickableCellRegistry.add("test", {
    condition: (position, getters) => {
      return activeCondition;
    },
    execute: (position, env) => {
      throw new Error("Stale clickable cell");
    },
    sequence: 5,
  });
  const data = {
    sheets: [
      {
        cells: {
          A1: { content: 1 },
          A2: { content: 2 },
        },
      },
    ],
  };
  const model = new Model({ data });
  await mountSpreadsheet({ model });
  model.updateMode("dashboard");
  await nextTick();
  const callback = async () => await simulateClick(".o-dashboard-clickable-cell");
  activeCondition = false;
  expect(callback).not.toThrow();
});
