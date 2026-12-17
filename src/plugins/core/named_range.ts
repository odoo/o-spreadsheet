import { deepEquals } from "../../helpers/misc";
import { isNumber } from "../../helpers/numbers";
import { rangeReference } from "../../helpers/references";
import {
  CommandResult,
  CreateNamedRangeCommand,
  DeleteNamedRangeCommand,
  UpdateNamedRangeCommand,
} from "../../types/commands";
import { DEFAULT_LOCALE } from "../../types/locale";
import { NamedRange, RangeAdapterFunctions, UID, Zone } from "../../types/misc";
import { ExcelWorkbookData, WorkbookData } from "../../types/workbook_data";
import { CorePlugin } from "../core_plugin";
import { SheetPlugin } from "./sheet";

interface NamedRangeState {
  readonly namedRanges: Array<NamedRange>;
}

/**
  - \p{L} is for any letter (from any language)
  - \p{N} is for any number
  - the u flag at the end is for unicode, which enables the `\p{...}` syntax
 */
export const validNamedRangeNameRegex = /^[\p{L}\p{N}_.]+$/u;

export class NamedRangesPlugin
  extends CorePlugin<typeof NamedRangesPlugin, NamedRangeState>
  implements NamedRangeState
{
  static readonly dependencies = [SheetPlugin] as const;
  static getters = ["getNamedRange", "getNamedRangeFromZone", "getNamedRanges"] as const;
  static commands = ["CREATE_NAMED_RANGE", "UPDATE_NAMED_RANGE", "DELETE_NAMED_RANGE"] as const;

  readonly namedRanges: Array<NamedRange> = [];

  validators = {
    CREATE_NAMED_RANGE: this.checkCreateNamedRange,
    UPDATE_NAMED_RANGE: this.checkUpdateNamedRange,
    DELETE_NAMED_RANGE: this.checkDeleteNamedRange,
    "*NamedRangesPluginCommands": this.getters.isSheetCommandValid,
  };

  handlers = {
    CREATE_NAMED_RANGE: this.onCreateNamedRange,
    UPDATE_NAMED_RANGE: this.onUpdateNamedRange,
    DELETE_NAMED_RANGE: this.onDeleteNamedRange,
  };

  private onDeleteNamedRange(cmd: DeleteNamedRangeCommand) {
    const index = this.getNamedRangeIndex(cmd.name);
    if (index !== -1) {
      const newNamedRanges = [...this.namedRanges];
      newNamedRanges.splice(index, 1);
      this.history.update("namedRanges", newNamedRanges);
    }
  }

  private onUpdateNamedRange(cmd: UpdateNamedRangeCommand) {
    const index = this.getNamedRangeIndex(cmd.oldRangeName);
    if (index !== -1) {
      const range = this.getters.getRangeFromRangeData(cmd.ranges[0]);
      this.history.update("namedRanges", index, { name: cmd.newRangeName, range });
    }
  }

  private onCreateNamedRange(cmd: CreateNamedRangeCommand) {
    const range = this.getters.getRangeFromRangeData(cmd.ranges[0]);
    const newNamedRanges = [...this.namedRanges, { name: cmd.name, range }];
    this.history.update("namedRanges", newNamedRanges);
  }

  adaptRanges({ applyChange }: RangeAdapterFunctions) {
    const newNamedRanges: Array<NamedRange> = [];
    let hasChanges = false;
    for (const namedRange of this.namedRanges) {
      const change = applyChange(namedRange.range);
      switch (change.changeType) {
        case "REMOVE":
          hasChanges = true;
          break;
        case "RESIZE":
        case "MOVE":
        case "CHANGE":
          hasChanges = true;
          newNamedRanges.push({ ...namedRange, range: change.range });
          break;
        case "NONE":
          newNamedRanges.push(namedRange);
      }
    }
    if (hasChanges) {
      this.history.update("namedRanges", newNamedRanges);
    }
  }

  private checkCreateNamedRange(cmd: CreateNamedRangeCommand) {
    return this.checkValidNewNamedRangeName(cmd.name);
  }

  private checkUpdateNamedRange(cmd: UpdateNamedRangeCommand) {
    return this.checkValidations(
      cmd,
      () => this.checkNamedRangeExists(cmd.oldRangeName),
      () =>
        cmd.newRangeName !== cmd.oldRangeName
          ? this.checkValidNewNamedRangeName(cmd.newRangeName)
          : CommandResult.Success
    );
  }

  private checkDeleteNamedRange(cmd: DeleteNamedRangeCommand) {
    return this.checkNamedRangeExists(cmd.name);
  }

  getNamedRange(name: UID): NamedRange | undefined {
    return this.namedRanges[this.getNamedRangeIndex(name)];
  }

  getNamedRangeFromZone(sheetId: UID, zone: Zone): NamedRange | undefined {
    for (const namedRange of this.namedRanges) {
      const range = namedRange.range;
      if (range.sheetId === sheetId && deepEquals(range.zone, zone)) {
        return namedRange;
      }
    }
    return undefined;
  }

  getNamedRanges(): NamedRange[] {
    return this.namedRanges;
  }

  private getNamedRangeIndex(name: UID): number {
    return this.namedRanges.findIndex((r) => r && r.name.toLowerCase() === name.toLowerCase());
  }

  import(data: WorkbookData) {
    for (const name in data.namedRanges || {}) {
      this.namedRanges.push({
        name: name,
        range: this.getters.getRangeFromSheetXC(undefined, data.namedRanges[name]),
      });
    }
  }

  export(data: WorkbookData) {
    data.namedRanges = {};
    for (const namedRange of this.namedRanges) {
      const xc = this.getters.getRangeString(namedRange.range);
      data.namedRanges[namedRange.name] = xc;
    }
  }

  exportForExcel(data: ExcelWorkbookData) {
    this.export(data);
  }

  private checkValidNewNamedRangeName(name: string): CommandResult {
    if (this.getNamedRange(name)) {
      return CommandResult.NamedRangeNameAlreadyExists;
    }

    if (
      !validNamedRangeNameRegex.test(name) ||
      isNumber(name, DEFAULT_LOCALE) ||
      ["TRUE", "FALSE"].includes(name.toUpperCase())
    ) {
      return CommandResult.NamedRangeInvalidName;
    }

    if (rangeReference.test(name)) {
      return CommandResult.NamedRangeNameLooksLikeCellReference;
    }

    return CommandResult.Success;
  }

  private checkNamedRangeExists(name: string): CommandResult {
    if (!this.getNamedRange(name)) {
      return CommandResult.NamedRangeNotFound;
    }
    return CommandResult.Success;
  }
}
