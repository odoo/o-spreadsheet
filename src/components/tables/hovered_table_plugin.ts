import { onWillDestroy, usePlugin } from "@odoo/owl";
import { range } from "../../helpers/misc";
import { CellHoverOverlayPlugin } from "../../owl_plugins/cell_hover_overlay_owl_plugin";
import { OwlPluginWithModel } from "../../owl_plugins/owl_plugin_with_model";
import { CellPosition } from "../../types/misc";

export class HoveredTablePlugin extends OwlPluginWithModel {
  private hoveredCellOverlayPlugin = usePlugin(CellHoverOverlayPlugin);

  setup() {
    super.setup();
    this.hoveredCellOverlayPlugin.register(this);
    onWillDestroy(() => this.hoveredCellOverlayPlugin.unRegister(this));
  }

  getHighlightedPositions(hoveredPosition: CellPosition): CellPosition[] {
    const highlightedPositions: CellPosition[] = [];
    const { sheetId, row } = hoveredPosition;
    const table = this.model().getters.getTable(hoveredPosition);
    if (!table) {
      return highlightedPositions;
    }
    const { left, right, top } = table.range.zone;
    const isTableHeader = row < top + table.config.numberOfHeaders;
    const doesTableRowHaveContent = range(left, right + 1).some((col) => {
      return (
        !this.model().getters.isColHidden(sheetId, col) &&
        this.model().getters.getEvaluatedCell({ sheetId, col, row }).formattedValue
      );
    });

    if (!isTableHeader && doesTableRowHaveContent) {
      for (let col = left; col <= right; col++) {
        highlightedPositions.push({ sheetId, col, row });
      }
    }

    return highlightedPositions;
  }
}
