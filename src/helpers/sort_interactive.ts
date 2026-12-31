import { PluginInstance } from "@odoo/owl";
import type { Model } from "../model";
import { NotificationPlugin } from "../owl_plugins/notification_owl_plugin";
import { _t } from "../translation";
import { CommandResult } from "../types/commands";
import { Position, SortDirection, SortOptions, UID, Zone } from "../types/misc";
import { SpreadsheetActionEnv } from "../types/spreadsheet_env";
import { isEqual } from "./zones";

export function interactiveSortSelection(
  env: SpreadsheetActionEnv,
  sheetId: UID,
  anchor: Position,
  zone: Zone,
  sortDirection: SortDirection
) {
  //several columns => bypass the contiguity check
  let multiColumns: boolean = zone.right > zone.left;
  const model = env.model();
  const notificationPlugin = env.getPlugin(NotificationPlugin);
  if (env.model().getters.doesIntersectMerge(sheetId, zone)) {
    multiColumns = false;
    let table: UID[];
    for (let row = zone.top; row <= zone.bottom; row++) {
      table = [];
      for (let col = zone.left; col <= zone.right; col++) {
        const merge = env.model().getters.getMerge({ sheetId, col, row });
        if (merge && !table.includes(merge.id.toString())) {
          table.push(merge.id.toString());
        }
      }
      if (table.length >= 2) {
        multiColumns = true;
        break;
      }
    }
  }

  if (multiColumns) {
    interactiveSort(model, notificationPlugin, sheetId, anchor, zone, sortDirection);
    return;
  }

  const contiguousZone = model.getters.getContiguousZone(sheetId, zone);
  if (isEqual(contiguousZone, zone)) {
    interactiveSort(model, notificationPlugin, sheetId, anchor, zone, sortDirection);
  } else {
    env.getPlugin(NotificationPlugin).askConfirmation(
      _t(
        "We found data next to your selection. Since this data was not selected, it will not be sorted. Do you want to extend your selection?"
      ),
      () =>
        interactiveSort(model, notificationPlugin, sheetId, anchor, contiguousZone, sortDirection),
      () => interactiveSort(model, notificationPlugin, sheetId, anchor, zone, sortDirection)
    );
  }
}

export function interactiveSort(
  model: Model,
  notificationPlugin: PluginInstance<typeof NotificationPlugin>,
  sheetId: UID,
  anchor: Position,
  zone: Zone,
  sortDirection: SortDirection,
  sortOptions?: SortOptions
) {
  const result = model.dispatch("SORT_CELLS", {
    sheetId,
    col: anchor.col,
    row: anchor.row,
    zone,
    sortDirection,
    sortOptions,
  });
  if (result.isCancelledBecause(CommandResult.InvalidSortZone)) {
    const { col, row } = anchor;
    model.selection.selectZone({ cell: { col, row }, zone });
    notificationPlugin.raiseError(
      _t("Cannot sort. To sort, select only cells or only merges that have the same size.")
    );
  }
  if (result.isCancelledBecause(CommandResult.SortZoneWithArrayFormulas)) {
    const { col, row } = anchor;
    model.selection.selectZone({ cell: { col, row }, zone });
    notificationPlugin.raiseError(_t("Cannot sort a zone with array formulas."));
  }
}
