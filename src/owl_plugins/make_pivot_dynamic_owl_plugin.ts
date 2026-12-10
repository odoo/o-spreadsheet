import { signal, usePlugin } from "@odoo/owl";
import { cellPositions } from "../helpers/zones";
import { Command } from "../types/commands";
import { UID, Zone } from "../types/misc";
import { OwlPluginWithModel } from "./owl_plugin_with_model";
import { ViewportsPlugin } from "./viewports_owl_plugin";

export class MakePivotDynamicOwlPlugin extends OwlPluginWithModel {
  staticPivotZone = signal<{ zone: Zone; sheetId: UID } | undefined>({
    sheetId: "pivot",
    zone: { left: 0, right: 2, top: 25, bottom: 34 },
  }); // ADRM TODO go back to undefined
  viewPlugin = usePlugin(ViewportsPlugin);

  protected handle(cmd: Command) {
    switch (cmd.type) {
      case "MAKE_PIVOT_DYNAMIC":
        this._makePivotDynamic(cmd.sheetId, cmd.zone, cmd.pivotId);
        break;
      default:
        this.clearPivotZone();
        break;
    }
  }

  registerPivotZone(sheetId: UID, zone: Zone) {
    this.staticPivotZone.set({ zone, sheetId });
  }

  clearPivotZone() {
    this.staticPivotZone.set(undefined);
  }

  makePivotDynamic() {
    const sheetIdAndZone = this.staticPivotZone();
    if (!sheetIdAndZone) {
      return;
    }
    const { zone, sheetId } = sheetIdAndZone;

    const pivotId = this.getPivotIdInZone(sheetId, zone);
    if (!pivotId) {
      this.clearPivotZone();
      return;
    }
    this.model().dispatch("MAKE_PIVOT_DYNAMIC", { sheetId, zone, pivotId });
    this.clearPivotZone();
  }

  _makePivotDynamic(sheetId: UID, zone: Zone, pivotId: UID) {
    const pivot = this.model().getters.getPivot(pivotId);

    this.model().dispatch("DELETE_CONTENT", { sheetId, target: [zone] });
    this.model().dispatch("INSERT_PIVOT_WITH_TABLE", {
      sheetId,
      pivotId,
      col: zone.left,
      row: zone.top,
      pivotMode: "dynamic",
      table: pivot.getCollapsedTableStructure().export(),
    });
  }

  private getPivotIdInZone(sheetId: UID, zone: Zone): UID | undefined {
    for (const position of cellPositions(sheetId, zone)) {
      const pivotId = this.model().getters.getPivotIdFromPosition(position);
      if (pivotId) {
        return pivotId;
      }
    }
    return undefined;
  }
}
