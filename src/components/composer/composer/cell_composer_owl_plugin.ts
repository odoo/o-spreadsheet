import { computed, signal, useOnChange, usePlugin } from "@odoo/owl";
import { prettify } from "../../../formulas/formula_formatter";
import { isMultipleElementMatrix, toScalar } from "../../../functions/helper_matrices";
import { parseLiteral } from "../../../helpers/cells/cell_evaluation";
import { toXC } from "../../../helpers/coordinates";
import { parseDateTime } from "../../../helpers/dates";
import {
  detectDateFormat,
  formatValue,
  isDateTimeFormat,
  numberToString,
} from "../../../helpers/format/format";
import {
  canonicalizeNumberContent,
  getDateTimeFormat,
  localizeFormula,
} from "../../../helpers/locale";
import {
  deepEquals,
  getMissingHeadersForSpreadResult,
  isFormula,
  markdownLink,
} from "../../../helpers/misc";
import { isNumber } from "../../../helpers/numbers";
import {
  positionToZone,
  updateSelectionOnDeletion,
  updateSelectionOnInsertion,
} from "../../../helpers/zones";
import { TabNavigationPlugin } from "../../../owl_plugins/tab_navigation_plugin";
import { criterionEvaluatorRegistry } from "../../../registries/criterion_registry";
import { _t } from "../../../translation";
import { CellValueType, FormulaCell } from "../../../types/cells";
import {
  AddColumnsRowsCommand,
  Command,
  CommandResult,
  DispatchResult,
  RemoveColumnsRowsCommand,
} from "../../../types/commands";
import { Format } from "../../../types/format";
import { Locale } from "../../../types/locale";
import { CellPosition, Direction } from "../../../types/misc";
import { Rect } from "../../../types/rendering";
import { moveAnchorWithinSelection } from "../../helpers/selection_helpers";
import { AbstractComposerPlugin, ComposerSelection } from "./abstract_composer_owl_plugin";

const CELL_DELETED_MESSAGE = _t("The cell you are trying to edit has been deleted.");

const DEFAULT_EDITED_CELL_RECT: Rect = { x: 0, y: 0, width: 0, height: 0 };

export class CellComposerPlugin extends AbstractComposerPlugin {
  editedCellRect = signal<Rect>(DEFAULT_EDITED_CELL_RECT);
  isEditedCellReferenceVisible = signal(false);
  private tabNavigationPlugin = usePlugin(TabNavigationPlugin);

  setup() {
    super.setup();
    this.trackEditedCellPlacement();
  }

  private trackEditedCellPlacement() {
    const isEditing = computed(() => this.editionMode() !== "inactive");
    const editedCellKey = computed(() => `${this.sheetId()}:${this.col()}:${this.row()}`);
    const activeSheetId = computed(() => this.model().getters.getActiveSheetId());
    const anchorRect = computed(
      () => {
        const sheetId = activeSheetId();
        const zone = positionToZone(this.model().getters.getSelection().anchor.cell);
        return this.viewPlugin.viewports().getVisibleRect(sheetId, zone);
      },
      { equals: deepEquals }
    );
    let lastEditedCellKey: string | undefined;

    useOnChange(
      () => [isEditing(), editedCellKey(), activeSheetId(), anchorRect()],
      () => {
        if (!isEditing()) {
          lastEditedCellKey = undefined;
          this.editedCellRect.set(DEFAULT_EDITED_CELL_RECT);
          this.isEditedCellReferenceVisible.set(false);
          return;
        }
        if (lastEditedCellKey !== editedCellKey()) {
          lastEditedCellKey = editedCellKey();
          const position = this.model().getters.getActivePosition();
          const zone = this.model().getters.expandZone(position.sheetId, positionToZone(position));
          this.editedCellRect.set(
            this.viewPlugin.viewports().getVisibleRect(position.sheetId, zone)
          );
        }
        if (
          !this.isEditedCellReferenceVisible() &&
          (!deepEquals(anchorRect(), this.editedCellRect()) || activeSheetId() !== this.sheetId())
        ) {
          this.isEditedCellReferenceVisible.set(true);
        }
      }
    );
  }

  private canStopEdition(): boolean {
    if (this.editionMode() === "inactive") {
      return true;
    }
    return this.checkDataValidation();
  }

  stopEdition(direction?: Direction) {
    const canStopEdition = this.canStopEdition();
    if (canStopEdition) {
      const editedCell = this.currentEditedCell;
      this._stopEdition();
      if (
        direction &&
        this.model().getters.isSingleCellOrMerge(
          this.sheetId(),
          this.model().getters.getSelectedZone()
        )
      ) {
        this.tabNavigationPlugin.moveAnchorCell(editedCell, direction);
        return;
      }
      this.tabNavigationPlugin.resetTabSequence();
      if (direction) {
        moveAnchorWithinSelection(this.model().getters, this.model().selection, direction);
      }
      return;
    }
    const editedCell = this.currentEditedCell;
    const cellXc = toXC(editedCell.col, editedCell.row);

    const rule = this.model().getters.getValidationRuleForCell(editedCell);
    if (!rule) {
      return;
    }

    const evaluator = criterionEvaluatorRegistry.get(rule.criterion.type);
    const errorStr = evaluator.getErrorString(
      rule.criterion,
      this.model().getters,
      editedCell.sheetId
    );
    this.notificationPlugin.raiseError(
      _t(
        "The data you entered in %s violates the data validation rule set on the cell:\n%s",
        cellXc,
        errorStr
      )
    );
    this.cancelEdition();
  }

  handle(cmd: Command) {
    super.handle(cmd);
    switch (cmd.type) {
      case "SET_FORMATTING":
        this.cancelEdition();
        break;
      case "ADD_COLUMNS_ROWS":
        this.onAddElements(cmd);
        break;
      case "REMOVE_COLUMNS_ROWS":
        if (cmd.dimension === "COL") {
          this.onColumnsRemoved(cmd);
        } else {
          this.onRowsRemoved(cmd);
        }
        break;
      case "ACTIVATE_SHEET":
        if (!isFormula(this._currentContent())) {
          this._cancelEdition();
          this.resetContent();
        }
        if (this.model().selection.isListening(this) && cmd.sheetIdFrom !== cmd.sheetIdTo) {
          const activePosition = this.model().getters.getActivePosition();
          const { col, row } = this.model().getters.getNextVisibleCellPosition({
            sheetId: cmd.sheetIdTo,
            col: activePosition.col,
            row: activePosition.row,
          });
          const zone = this.model().getters.expandZone(cmd.sheetIdTo, positionToZone({ col, row }));
          this.model().selection.resetAnchor(this, { cell: { col, row }, zone });
        }
        break;
      case "DELETE_SHEET":
      case "UNDO":
      case "REDO":
        const sheetIdExists = !!this.model().getters.tryGetSheet(this.sheetId());
        if (!sheetIdExists && this.editionMode() !== "inactive") {
          this.sheetId.set(this.model().getters.getActiveSheetId());
          this.resetContent();
          this.cancelEditionAndActivateSheet();
          this.notificationPlugin.raiseError(CELL_DELETED_MESSAGE);
        }
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  get placeholder(): string | undefined {
    const position = this.model().getters.getActivePosition();
    const spreader = this.model().getters.getArrayFormulaSpreadingOn(position);
    if (!spreader) {
      return undefined;
    }
    return this.model().getters.getCellText(spreader, { showFormula: true });
  }

  get currentEditedCell(): CellPosition {
    return {
      sheetId: this.sheetId(),
      col: this.col(),
      row: this.row(),
    };
  }

  private onColumnsRemoved(cmd: RemoveColumnsRowsCommand) {
    if (cmd.elements.includes(this.col()) && this.editionMode() !== "inactive") {
      this.cancelEdition();
      this.notificationPlugin.raiseError(CELL_DELETED_MESSAGE);
      return;
    }
    const { top, left } = updateSelectionOnDeletion(
      { left: this.col(), right: this.col(), top: this.row(), bottom: this.row() },
      "left",
      [...cmd.elements]
    );
    this.col.set(left);
    this.row.set(top);
  }

  private onRowsRemoved(cmd: RemoveColumnsRowsCommand) {
    if (cmd.elements.includes(this.row()) && this.editionMode() !== "inactive") {
      this.cancelEdition();
      this.notificationPlugin.raiseError(CELL_DELETED_MESSAGE);
      return;
    }
    const { top, left } = updateSelectionOnDeletion(
      { left: this.col(), right: this.col(), top: this.row(), bottom: this.row() },
      "top",
      [...cmd.elements]
    );
    this.col.set(left);
    this.row.set(top);
  }

  private onAddElements(cmd: AddColumnsRowsCommand) {
    const { top, left } = updateSelectionOnInsertion(
      { left: this.col(), right: this.col(), top: this.row(), bottom: this.row() },
      cmd.dimension === "COL" ? "left" : "top",
      cmd.base,
      cmd.position,
      cmd.quantity
    );
    this.col.set(left);
    this.row.set(top);
  }

  protected confirmEdition(content: string) {
    let result: DispatchResult;
    if (content) {
      const sheetId = this.model().getters.getActiveSheetId();
      const position = { sheetId, col: this.col(), row: this.row() };
      const cell = this.model().getters.getEvaluatedCell(position);
      if (cell.link && !isFormula(content)) {
        content = markdownLink(content, cell.link.url);
      }
      const currentFormat = this.model().getters.getCell(position)?.format;
      const isCurrentFormatDate = currentFormat && isDateTimeFormat(currentFormat);
      const contentDateFormat = detectDateFormat(content, this.model().getters.getLocale());
      let afterFormat: Format | undefined;
      if (currentFormat !== "@") {
        if (contentDateFormat && !isCurrentFormatDate) {
          afterFormat = contentDateFormat;
        } else if (isCurrentFormatDate && isNumber(content, this.model().getters.getLocale())) {
          afterFormat = "";
        }
      }

      this.addHeadersForSpreadingFormula(content);
      result = this.model().dispatch("UPDATE_CELL", {
        ...this.currentEditedCell,
        content,
        format: afterFormat,
      });
    } else {
      result = this.model().dispatch("UPDATE_CELL", {
        ...this.currentEditedCell,
        content: "",
      });
    }
    if (result.isSuccessful) {
      this.model().dispatch("AUTOFILL_TABLE_COLUMN", { ...this.currentEditedCell });
    }
    this.setContent("");
  }

  protected getComposerContent(
    position: CellPosition,
    selection?: ComposerSelection
  ): { text: string; adjustedSelection?: ComposerSelection } {
    const locale = this.model().getters.getLocale();
    const cell = this.model().getters.getCell(position);
    if (cell?.isFormula) {
      const prettifiedContent = this.getPrettifiedFormula(cell);
      // when a formula is prettified (multi lines, indented), adapt the cursor position
      // to take into account line breaks and tabs
      function adjustCursorIndex(targetIndex: number): number {
        let adjustedIndex = 0;
        let originalIndex = 0;
        while (originalIndex < targetIndex) {
          adjustedIndex++;
          const char = prettifiedContent[adjustedIndex];
          if (char !== "\n" && char !== "\t") {
            originalIndex++;
          }
        }
        return adjustedIndex;
      }
      let adjustedSelection = selection;
      if (selection) {
        adjustedSelection = {
          start: adjustCursorIndex(selection.start),
          end: adjustCursorIndex(selection.end),
        };
      }
      return {
        text: localizeFormula(prettifiedContent, locale),
        adjustedSelection,
      };
    }
    const spreader = this.model().getters.getArrayFormulaSpreadingOn(position);
    if (spreader) {
      return { text: "" };
    }
    if (cell?.content.startsWith("'")) {
      return { text: cell.content };
    }
    const { format, value, type, formattedValue } = this.model().getters.getEvaluatedCell(position);
    switch (type) {
      case CellValueType.empty:
        return { text: "" };
      case CellValueType.text:
      case CellValueType.error:
        return { text: value };
      case CellValueType.boolean:
        return { text: formattedValue };
      case CellValueType.number:
        if (format && isDateTimeFormat(format)) {
          if (parseDateTime(formattedValue, locale) !== null) {
            // formatted string can be parsed again
            return { text: formattedValue };
          }
          // display a simplified and parsable string otherwise
          const timeFormat = Number.isInteger(value)
            ? locale.dateFormat
            : getDateTimeFormat(locale);
          return { text: formatValue(value, { locale, format: timeFormat }) };
        }
        return { text: this.numberComposerContent(value, format, locale) };
    }
  }

  private getPrettifiedFormula(cell: FormulaCell): string {
    if (cell.compiledFormula.isBadExpression) {
      return cell.compiledFormula.toFormulaString(this.model().getters);
    }
    const width =
      this.editionMode() === "inactive"
        ? Infinity // one liner
        : 80;
    const ast = cell.compiledFormula.getAst(this.model().getters);
    return prettify(ast, width);
  }

  private numberComposerContent(value: number, format: Format | undefined, locale: Locale): string {
    if (format?.includes("%")) {
      return `${numberToString(value * 100, locale.decimalSeparator)}%`;
    }
    return numberToString(value, locale.decimalSeparator);
  }

  /** Add headers at the end of the sheet so the formula in the composer has enough space to spread */
  private addHeadersForSpreadingFormula(content: string) {
    const missingHeaders = getMissingHeadersForSpreadResult(
      this.model().getters,
      this.currentEditedCell,
      content
    );
    if (!missingHeaders) {
      return;
    }

    if (missingHeaders.missingCols > 0) {
      this.model().dispatch("ADD_COLUMNS_ROWS", {
        sheetId: this.sheetId(),
        sheetName: this.model().getters.getSheetName(this.sheetId()),
        dimension: "COL",
        base: this.model().getters.getNumberCols(this.sheetId()) - 1,
        position: "after",
        quantity: missingHeaders.missingCols + 20,
      });
    }
    if (missingHeaders.missingRows > 0) {
      this.model().dispatch("ADD_COLUMNS_ROWS", {
        sheetId: this.sheetId(),
        sheetName: this.model().getters.getSheetName(this.sheetId()),
        dimension: "ROW",
        base: this.model().getters.getNumberRows(this.sheetId()) - 1,
        position: "after",
        quantity: missingHeaders.missingRows + 50,
      });
    }
  }

  private checkDataValidation(): boolean {
    const cellPosition = { sheetId: this.sheetId(), col: this.col(), row: this.row() };
    const content = this.getCurrentCanonicalContent();
    const cellValue = isFormula(content)
      ? this.model().getters.evaluateFormula(this.sheetId(), content)
      : parseLiteral(content, this.model().getters.getLocale());

    if (isMultipleElementMatrix(cellValue)) {
      return true;
    }

    const validationResult = this.model().getters.getValidationResultForCellValue(
      toScalar(cellValue),
      cellPosition
    );
    if (!validationResult.isValid && validationResult.rule.isBlocking) {
      return false;
    }
    return true;
  }

  startEdition(text?: string, selection?: ComposerSelection) {
    if (this.model().getters.isCurrentSheetLocked()) {
      this.model().trigger("command-rejected", {
        result: new DispatchResult(CommandResult.SheetLocked),
        command: { sheetId: this.model().getters.getActiveSheetId() },
      });
      return "NoStateChange";
    }
    return super.startEdition(text, selection);
  }

  protected evaluateCanonicalFormula(canonicalFormula: string) {
    return this.model().getters.evaluateFormulaResult(this.sheetId(), canonicalFormula, {
      sheetId: this.sheetId(),
      col: this.col(),
      row: this.row(),
    });
  }

  protected getCurrentCanonicalContent(): string {
    return canonicalizeNumberContent(this._currentContent(), this.model().getters.getLocale());
  }
}
