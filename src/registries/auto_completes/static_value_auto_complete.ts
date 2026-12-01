import { positionToZone } from "../../helpers/zones";
import { Getters } from "../../types/getters";
import { UID, Zone } from "../../types/misc";
import { AutoCompleteProposal, autoCompleteProviders } from "./auto_complete_registry";

autoCompleteProviders.add("static_values", {
  sequence: 1,
  autoSelectFirstProposal: true,
  getProposals(tokenAtCursor): AutoCompleteProposal[] {
    if (!tokenAtCursor || !tokenAtCursor?.value) {
      return [];
    }
    const activeCell = this.getters.getActivePosition();
    const zone = positionToZone(activeCell);
    const contiguousZone = this.getters.getContiguousZone(activeCell.sheetId, zone);
    const thisColumnContiguousZone = {
      top: contiguousZone.top,
      left: zone.left,
      right: zone.right,
      bottom: contiguousZone.bottom,
    };

    const propositions = getDistinctCellValuesForZone(
      this.getters,
      activeCell.sheetId,
      tokenAtCursor,
      thisColumnContiguousZone
    );
    console.log(propositions);
    return propositions;
  },
  selectProposal(tokenAtCursor, proposal) {
    this.composer.setCurrentContent(proposal.text);
  },
});

export function getDistinctCellValuesForZone(
  getters: Getters,
  sheetId: UID,
  token: { type: string; value: string },
  zone: Zone
): { text: string }[] {
  const allEvaluatedCells = getters.getEvaluatedCellsInZone(sheetId, zone);
  return [
    ...new Set(
      allEvaluatedCells.map((x) => x.formattedValue).filter((x) => x.startsWith(token?.value))
    ),
  ].map((x) => {
    return { text: x };
  });
}
