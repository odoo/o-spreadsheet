import { onWillDestroy, usePlugin } from "@odoo/owl";
import { findCellInNewZone, isEqual } from "../helpers/zones";
import { OwlPluginWithModel } from "../owl_plugins/owl_plugin_with_model";
import { ViewportsPlugin } from "../owl_plugins/viewports_owl_plugin";
import { Command } from "../types/commands";
import { SelectionEvent } from "../types/event_stream/selection_events";
import { UID } from "../types/misc";

/**
 * The goal of this plugin is to make its attached viewport plugin follow the active sheet
 */
export class MainViewportPlugin extends OwlPluginWithModel {
  private viewPlugin = usePlugin(ViewportsPlugin);

  private sheetIdAtFinalize: UID | undefined = undefined;

  setup() {
    super.setup();
    this.model().selection.observe(this, {
      handleEvent: this.handleEvent.bind(this),
    });
    onWillDestroy(() => {
      this.model().selection.unobserve(this);
    });
  }

  private handleEvent(event: SelectionEvent) {
    const eventSheetId = this.model().getters.getActiveSheetId();
    if (event.options.scrollIntoView) {
      const oldZone = event.previousAnchor.zone;
      const newZone = event.anchor.zone;
      const isUpdateAnchorEvent = event.mode === "updateAnchor";
      const sameZone = isEqual(oldZone, newZone);
      let { col, row } =
        isUpdateAnchorEvent && sameZone ? event.anchor.cell : findCellInNewZone(oldZone, newZone);
      if (isUpdateAnchorEvent && !sameZone) {
        // altering a zone should not move the viewport in a dimension that wasn't changed
        const { top, bottom, left, right } = this.viewPlugin
          .viewports()
          .getMainInternalViewport(eventSheetId);
        if (oldZone.left === newZone.left && oldZone.right === newZone.right) {
          col = left > col || col > right ? left : col;
        }
        if (oldZone.top === newZone.top && oldZone.bottom === newZone.bottom) {
          row = top > row || row > bottom ? top : row;
        }
      }
      col = Math.min(col, this.model().getters.getNumberCols(eventSheetId) - 1);
      row = Math.min(row, this.model().getters.getNumberRows(eventSheetId) - 1);
      this.viewPlugin.scrollToCell(eventSheetId, col, row);
    }
  }

  protected handle(cmd: Command): void {
    switch (cmd.type) {
      case "UNDO":
      case "REDO":
      case "DELETE_SHEET":
        if (!this.model().getters.tryGetSheet(this.viewPlugin.displayedSheetId())) {
          this.sheetIdAtFinalize = this.model().getters.getActiveSheetId();
        }
        break;
      case "ACTIVATE_SHEET":
        this.viewPlugin.setDisplayedSheetId(cmd.sheetIdTo);
        break;
    }
  }

  protected finalize(): void {
    if (this.sheetIdAtFinalize) {
      this.viewPlugin.setDisplayedSheetId(this.sheetIdAtFinalize);
      this.sheetIdAtFinalize = undefined;
    }
  }
}
