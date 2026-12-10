import { signal, usePlugin } from "@odoo/owl";
import { UID, Zone } from "../types/misc";
import { OwlPluginWithModel } from "./owl_plugin_with_model";
import { ViewportsPlugin } from "./viewports_owl_plugin";

export class MakePivotDynamicOwlPlugin extends OwlPluginWithModel {
  pivotZone = signal<{ zone: Zone; sheetId: UID } | undefined>(undefined);
  viewPlugin = usePlugin(ViewportsPlugin);

  handle() {
    // Clear on any model change
    this.pivotZone.set(undefined);
  }

  registerPivotZone(sheetId: UID, zone: Zone) {
    this.pivotZone.set({ zone, sheetId });
  }

  makePivotDynamic() {
    const sheetIdAndZone = this.pivotZone();
    if (!sheetIdAndZone) {
      return;
    }
    const { zone, sheetId } = sheetIdAndZone;

    const topLeft = { sheetId, col: zone.left, row: zone.top };
    const pivotId = this.model().getters.getPivotIdFromPosition(topLeft);
    if (!pivotId) {
      return;
    }
    const pivot = this.model().getters.getPivot(pivotId);

    this.model().dispatch("DELETE_CONTENT", { sheetId, target: [zone] });
    this.model().dispatch("INSERT_PIVOT_WITH_TABLE", {
      sheetId,
      pivotId,
      col: topLeft.col,
      row: topLeft.row,
      pivotMode: "dynamic",
      table: pivot.getCollapsedTableStructure().export(),
    });
  }
}
