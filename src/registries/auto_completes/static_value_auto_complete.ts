import { isFormula } from "../../helpers/misc";
import { positionToZone } from "../../helpers/zones";
import { CellValueType } from "../../types/cells";
import { Getters } from "../../types/getters";
import { UID, Zone } from "../../types/misc";
import { AutoCompleteProposal, autoCompleteProviders } from "./auto_complete_registry";

autoCompleteProviders.add("static_values", {
  sequence: 1_000_000,
  autoSelectFirstProposal: false,
  maxDisplayedProposals: 5,
  getProposals(tokenAtCursor): AutoCompleteProposal[] {
    if (!tokenAtCursor || !tokenAtCursor?.value || isFormula(this.composer.currentContent)) {
      return [];
    }

    const activeCell = this.getters.getActivePosition();
    const zone = positionToZone(activeCell);
    const contiguousZone = this.getters.getContiguousZone(activeCell.sheetId, zone, "COL");

    return getDistinctCellValuesForZone(
      this.getters,
      activeCell.sheetId,
      tokenAtCursor,
      contiguousZone
    );
  },
  selectProposal(_, proposal) {
    this.composer.setCurrentContent(proposal.text);
    this.composer.stopEdition();
  },
});

function getDistinctCellValuesForZone(
  getters: Getters,
  sheetId: UID,
  token: { type: string; value: string },
  zone: Zone
): { text: string }[] {
  const result = new Set<string>();
  const prefix = token.value.toLocaleLowerCase();
  for (const evaluatedCell of getters.getEvaluatedCellsInZone(sheetId, zone)) {
    if (
      evaluatedCell.type === CellValueType.text &&
      evaluatedCell.formattedValue.toLocaleLowerCase().startsWith(prefix) &&
      evaluatedCell.formattedValue !== token.value
    ) {
      result.add(evaluatedCell.formattedValue);
    }
  }
  return [...result].map((text) => ({ text }));
}
