import { onWillDestroy, signal } from "@odoo/owl";
import { CellClipboardHandler } from "../clipboard_handlers/cell_clipboard";
import { getClipboardDataPositions } from "../helpers/clipboard/clipboard_helpers";
import { deepEquals, range } from "../helpers/misc";
import { usePluginButTheCorrectVersion } from "../helpers/owl3_helpers";
import { zoneToDimension } from "../helpers/zones";
import { _t } from "../translation";
import { CancelledReason, Command, CommandResult } from "../types/commands";
import { HeaderIndex, UID, Zone } from "../types/misc";
import { NotificationPlugin } from "./notification_owl_plugin";
import { OwlPluginWithModel } from "./owl_plugin_with_model";

export class DataCleanupPlugin extends OwlPluginWithModel {
  private notificationPlugin = usePluginButTheCorrectVersion(NotificationPlugin);

  hasHeader = signal(false);
  columns = signal.Object<{ [colIndex: number]: boolean }>({});

  setup() {
    super.setup();
    this.updateColumns();
    this.model().selection.observe(this, {
      handleEvent: this.updateColumns.bind(this),
    });
    onWillDestroy(() => {
      this.model().selection.unobserve(this);
    });
  }

  private updateColumns() {
    const zone = this.model().getters.getSelectedZone();
    const oldColumns = this.columns();
    const newColumns = {};
    for (let i = zone.left; i <= zone.right; i++) {
      newColumns[i] = i in oldColumns ? oldColumns[i] : true;
    }
    this.setColumns(newColumns);
  }

  setHasHeader(hasHeader: boolean) {
    this.hasHeader.set(hasHeader);
  }

  setColumns(columns: { [colIndex: number]: boolean }) {
    this.columns.set(columns);
  }

  toggleAllColumns() {
    const newState = !this.isEveryColumnSelected;
    const newColumns = {};
    for (const index in this.columns()) {
      newColumns[index] = newState;
    }
    this.setColumns(newColumns);
  }

  toggleColumn(colIndex: number) {
    const newColumns = { ...this.columns() };
    newColumns[colIndex] = !this.columns()[colIndex];
    this.setColumns(newColumns);
  }

  private get isEveryColumnSelected(): boolean {
    return Object.values(this.columns()).every((value) => value);
  }

  get removeDuplicateErrors(): CancelledReason[] {
    const reasons: CancelledReason[] = [];
    if (!this.checkSingleRangeSelected()) {
      reasons.push(CommandResult.MoreThanOneRangeSelected);
    } else if (!this.checkNoMergeInZone()) {
      reasons.push(CommandResult.WillRemoveExistingMerge);
    } else if (!this.checkRangeContainsValues()) {
      reasons.push(CommandResult.EmptySelectedRange);
    } else if (!this.checkColumnsIncludedInZone()) {
      reasons.push(CommandResult.ColumnsNotIncludedInZone);
    }

    if (!this.checkNoColumnProvided()) {
      reasons.push(CommandResult.NoColumnsProvided);
    }
    return reasons;
  }

  handle(cmd: Command) {
    switch (cmd.type) {
      case "REMOVE_DUPLICATES":
        this.removeDuplicates();
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  private removeDuplicates() {
    const sheetId = this.model().getters.getActiveSheetId();
    const zone = this.model().getters.getSelectedZone();
    if (this.hasHeader()) {
      zone.top += 1;
    }
    const columnsToAnalyze = this.getColsToAnalyze();

    const uniqueRowsIndexes = this.getUniqueRowsIndexes(
      sheetId,
      zone.top,
      zone.bottom,
      columnsToAnalyze
    );
    const numberOfUniqueRows = uniqueRowsIndexes.length;

    if (numberOfUniqueRows === zoneToDimension(zone).numberOfRows) {
      this.notifyRowsRemovedAndRemaining(0, numberOfUniqueRows);
      return;
    }

    const rowsToKeep: Zone[] = uniqueRowsIndexes.map((rowIndex) => ({
      left: zone.left,
      top: rowIndex,
      right: zone.right,
      bottom: rowIndex,
    }));

    const clipboardPositions = getClipboardDataPositions(sheetId, rowsToKeep);
    const handler = new CellClipboardHandler(this.model().getters, this.model().dispatch);
    const compactData = handler.copy(clipboardPositions, false);
    if (!compactData) {
      return;
    }
    const data = handler.expand(compactData);

    this.model().dispatch("CLEAR_CELLS", { target: [zone], sheetId });

    const zonePasted: Zone = {
      left: zone.left,
      top: zone.top,
      right: zone.left,
      bottom: zone.top,
    };

    handler.paste(
      { zones: [zonePasted], sheetId },
      data,
      { isCutOperation: false },
      {
        sheetId: sheetId,
        zones: rowsToKeep,
        rowsIndexes: clipboardPositions.rowsIndexes,
        columnsIndexes: clipboardPositions.columnsIndexes,
      }
    );

    const remainingZone = {
      left: zone.left,
      top: zone.top - (this.hasHeader() ? 1 : 0),
      right: zone.right,
      bottom: zone.top + numberOfUniqueRows - 1,
    };

    this.model().selection.selectZone({
      cell: { col: remainingZone.left, row: remainingZone.top },
      zone: remainingZone,
    });

    const removedRows = zone.bottom - zone.top + 1 - numberOfUniqueRows;
    this.notifyRowsRemovedAndRemaining(removedRows, numberOfUniqueRows);
  }

  private getUniqueRowsIndexes(
    sheetId: UID,
    top: HeaderIndex,
    bottom: HeaderIndex,
    columns: HeaderIndex[]
  ): number[] {
    const uniqueRows = new Map<number, string>();

    for (const row of range(top, bottom + 1)) {
      const cellsValuesInRow = columns.map((col) => {
        return this.model().getters.getEvaluatedCell({
          sheetId,
          col,
          row,
        }).value;
      });
      const isRowUnique = !Object.values(uniqueRows).some((uniqueRow) =>
        deepEquals(uniqueRow, cellsValuesInRow)
      );

      if (isRowUnique) {
        uniqueRows[row] = cellsValuesInRow;
      }
    }
    // transform key object in number
    return Object.keys(uniqueRows).map((key) => parseInt(key));
  }

  private notifyRowsRemovedAndRemaining(removedRows: number, remainingRows: number) {
    this.notificationPlugin.notifyUser({
      type: "info",
      text: _t(
        "%s duplicate rows found and removed.\n%s unique rows remain.",
        removedRows.toString(),
        remainingRows.toString()
      ),
      sticky: false,
    });
  }

  private checkSingleRangeSelected(): boolean {
    const zones = this.model().getters.getSelectedZones();
    if (zones.length !== 1) {
      return false;
    }
    return true;
  }

  private checkNoMergeInZone(): boolean {
    const sheetId = this.model().getters.getActiveSheetId();
    const zone = this.model().getters.getSelectedZone();
    const mergesInZone = this.model().getters.getMergesInZone(sheetId, zone);
    if (mergesInZone.length > 0) {
      return false;
    }
    return true;
  }

  private checkRangeContainsValues(): boolean {
    const sheetId = this.model().getters.getActiveSheetId();
    const zone = this.model().getters.getSelectedZone();
    if (this.hasHeader()) {
      zone.top += 1;
    }
    const evaluatedCells = this.model().getters.getEvaluatedCellsInZone(sheetId, zone);
    if (evaluatedCells.every((evaluatedCel) => evaluatedCel.type === "empty")) {
      return false;
    }
    return true;
  }

  private checkNoColumnProvided(): boolean {
    const columnsToAnalyze = this.getColsToAnalyze();
    if (columnsToAnalyze.length === 0) {
      return false;
    }
    return true;
  }

  private checkColumnsIncludedInZone(): boolean {
    const zone = this.model().getters.getSelectedZone();
    const columnsToAnalyze = this.getColsToAnalyze();
    if (columnsToAnalyze.some((colIndex) => colIndex < zone.left || colIndex > zone.right)) {
      return false;
    }
    return true;
  }

  private getColsToAnalyze(): HeaderIndex[] {
    return Object.keys(this.columns())
      .filter((colIndex) => this.columns()[colIndex])
      .map((colIndex) => parseInt(colIndex));
  }
}
