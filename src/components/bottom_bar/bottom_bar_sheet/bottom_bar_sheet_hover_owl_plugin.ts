import { signal, types, useConfig, usePlugin } from "@odoo/owl";
import { OwlPluginWithModel } from "../../../owl_plugins/owl_plugin_with_model";
import { UID } from "../../../types/misc";
import { DraggedFigurePlugin } from "../../figures/figure_dnd_container/figure_dnd_owl_plugin";

type HoverSheetCallback = (sheetId: UID) => void;

export class BottomBarSheetHoverPlugin extends OwlPluginWithModel {
  hoveredSheetId = signal<UID | undefined>(undefined);

  sheetHoverAnimationEndCallback = signal<HoverSheetCallback | undefined>(undefined);
  draggedFigurePlugin = usePlugin(DraggedFigurePlugin);
  animateLockedSheet = useConfig<() => Promise<Animation | undefined> | undefined>(
    "animateLockedSheet",
    types.function()
  );

  hoverSheet(sheetId: UID) {
    this.hoveredSheetId.set(sheetId);
  }

  stopHoverSheet(sheetId: UID) {
    if (this.hoveredSheetId() === sheetId) {
      this.hoveredSheetId.set(undefined);
    }
  }

  isDraggingFigure() {
    return this.draggedFigurePlugin.dnd.draggedFigure !== undefined;
  }

  shouldRunAnimationOnSheetHover(sheetId: UID) {
    return (
      this.modelPlugin.model().getters.getActiveSheetId() !== sheetId &&
      this.isDraggingFigure() &&
      this.hoveredSheetId() === sheetId
    );
  }

  onSheetHoverAnimationEnd(sheetId: UID) {
    if (this.shouldRunAnimationOnSheetHover(sheetId)) {
      if (this.model().getters.isSheetLocked(sheetId)) {
        void this.animateLockedSheet();
        return;
      }
      this.model().dispatch("ACTIVATE_SHEET", {
        sheetIdFrom: this.modelPlugin.model().getters.getActiveSheetId(),
        sheetIdTo: sheetId,
      });
    }
  }
}
