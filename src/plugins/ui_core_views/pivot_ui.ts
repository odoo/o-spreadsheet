import { Token } from "../../formulas";
import { astToFormula } from "../../formulas/formula_formatter";
import { toScalar } from "../../functions/helper_matrices";
import { toBoolean } from "../../functions/helpers";
import { deepCopy, deepEquals, getUniqueText, isDefined } from "../../helpers";
import { PositionMap } from "../../helpers/cells/position_map";
import {
  getNumberOfPivotFunctions,
  getPivotFunctions,
} from "../../helpers/pivot/pivot_composer_helpers";
import { domainToColRowDomain } from "../../helpers/pivot/pivot_domain_helpers";
import withPivotPresentationLayer from "../../helpers/pivot/pivot_presentation";
import { pivotRegistry } from "../../helpers/pivot/pivot_registry";
import { resetMapValueDimensionDate } from "../../helpers/pivot/spreadsheet_pivot/date_spreadsheet_pivot";
import { EMPTY_PIVOT_CELL } from "../../helpers/pivot/table_spreadsheet_pivot";
import { _t } from "../../translation";
import {
  AddPivotCommand,
  CellPosition,
  CellValue,
  Command,
  CoreCommand,
  FunctionResultObject,
  Matrix,
  PivotCoreMeasure,
  PivotTableCell,
  PivotVisibilityOptions,
  RangeCompiledFormula,
  SortDirection,
  UID,
  UpdatePivotCommand,
  invalidateEvaluationCommands,
  isMatrix,
} from "../../types";
import { Pivot } from "../../types/pivot_runtime";
import { CoreViewPlugin, CoreViewPluginConfig } from "../core_view_plugin";
import { UIPluginConfig } from "../ui_plugin";

export const UNDO_REDO_PIVOT_COMMANDS = ["ADD_PIVOT", "UPDATE_PIVOT", "REMOVE_PIVOT"];

function isPivotCommand(cmd: CoreCommand): cmd is AddPivotCommand | UpdatePivotCommand {
  return UNDO_REDO_PIVOT_COMMANDS.includes(cmd.type);
}

interface PivotEvaluatedArgs {
  functionName: string;
  args: (CellValue | Matrix<CellValue> | undefined)[];
}

export class PivotUIPlugin extends CoreViewPlugin {
  static getters = [
    "getPivot",
    "getFirstPivotFunction",
    "getPivotCellSortDirection",
    "getPivotIdFromPosition",
    "getPivotIdsFromPosition",
    "getPivotCellFromPosition",
    "generateNewCalculatedMeasureName",
    "isPivotUnused",
    "isSpillPivotFormula",
  ] as const;

  private pivots: Record<UID, Pivot> = {};
  private unusedPivots?: UID[];
  private custom: UIPluginConfig["custom"];
  private pivotPositionCache: PositionMap<UID[]> = new PositionMap();
  private shouldInvalidateCache: boolean = false;

  constructor(config: CoreViewPluginConfig) {
    super(config);
    this.custom = config.custom;
  }

  beforeHandle(cmd: Command) {
    switch (cmd.type) {
      case "START":
        for (const pivotId of this.getters.getPivotIds()) {
          this.setupPivot(pivotId);
        }
    }
  }

  handle(cmd: Command) {
    if (invalidateEvaluationCommands.has(cmd.type)) {
      this.shouldInvalidateCache = true;
      for (const pivotId of this.getters.getPivotIds()) {
        this.setupPivot(pivotId, { recreate: true });
      }
    }
    if (cmd.type === "UPDATE_CELL") {
      this.shouldInvalidateCache = true;
    }
    switch (cmd.type) {
      case "REFRESH_PIVOT":
        this.refreshPivot(cmd.id);
        break;
      case "ADD_PIVOT": {
        this.unusedPivots?.push(cmd.pivotId);
        this.setupPivot(cmd.pivotId);
        break;
      }
      case "DUPLICATE_PIVOT": {
        this.unusedPivots?.push(cmd.newPivotId);
        this.setupPivot(cmd.newPivotId);
        break;
      }
      case "UPDATE_PIVOT": {
        this.setupPivot(cmd.pivotId, { recreate: true });
        break;
      }
      case "DELETE_SHEET":
      case "UPDATE_CELL": {
        this.unusedPivots = undefined;
        break;
      }
      case "UNDO":
      case "REDO": {
        this.unusedPivots = undefined;

        const pivotCommands = cmd.commands.filter(isPivotCommand);

        for (const cmd of pivotCommands) {
          const pivotId = cmd.pivotId;
          if (!this.getters.isExistingPivot(pivotId)) {
            continue;
          }
          this.setupPivot(pivotId, { recreate: true });
        }
        break;
      }
      case "UPDATE_LOCALE":
        /**
         * Reset the cache of the date/datetime pivot values, as it depends on
         * the locale. (e.g. the first day of the week)
         */
        resetMapValueDimensionDate();
        break;
    }
  }

  finalize() {
    if (this.shouldInvalidateCache) {
      this.pivotPositionCache = new PositionMap();
      this.shouldInvalidateCache = false;
    }
  }

  // ---------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------

  /**
   * Get the id of the first pivot in the formula at the given position. Returns undefined if there
   * is no pivot at this position
   */
  getPivotIdFromPosition(position: CellPosition): UID | undefined {
    return this.getPivotIdsFromPosition(position)[0];
  }

  /**
   * Get all of the ids of the pivot present in the formula at the given position.
   */
  getPivotIdsFromPosition(position: CellPosition): UID[] {
    if (!this.pivotPositionCache.has(position)) {
      const cell = this.getters.getCorrespondingFormulaCell(position);
      if (cell && cell.isFormula) {
        const pivotIds = this.getPivotIdsFromFormula(position.sheetId, cell.compiledFormula);
        this.pivotPositionCache.set(position, pivotIds);
      }
    }
    return this.pivotPositionCache.get(position) || [];
  }

  private getPivotIdsFromFormula(sheetId: UID, formula: RangeCompiledFormula): UID[] {
    return this.getPivotFunctions(sheetId, formula.tokens)
      .map((pivotFunction) => {
        const pivotId = pivotFunction.args[0]?.toString();
        return pivotId && this.getters.getPivotId(pivotId);
      })
      .filter(isDefined);
  }

  isSpillPivotFormula(position: CellPosition) {
    const cell = this.getters.getCorrespondingFormulaCell(position);
    if (cell && cell.isFormula) {
      const pivotFunction = this.getFirstPivotFunction(
        position.sheetId,
        cell.compiledFormula.tokens
      );
      return pivotFunction?.functionName === "PIVOT";
    }
    return false;
  }

  private getPivotFunctions(sheetId: UID, tokens: Token[]): PivotEvaluatedArgs[] {
    const pivotFunctions = getPivotFunctions(tokens);
    if (!pivotFunctions.length) {
      return [];
    }
    const evaluatedPivotFunctions: PivotEvaluatedArgs[] = [];
    for (const pivotFunction of pivotFunctions) {
      const { functionName, args } = pivotFunction;
      const evaluatedArgs = args.map((argAst) => {
        if (argAst.type === "EMPTY") {
          return undefined;
        } else if (
          argAst.type === "STRING" ||
          argAst.type === "BOOLEAN" ||
          argAst.type === "NUMBER"
        ) {
          return argAst.value;
        }
        const argsString = astToFormula(argAst);
        return this.getters.evaluateFormula(sheetId, argsString);
      });
      evaluatedPivotFunctions.push({ functionName, args: evaluatedArgs });
    }
    return evaluatedPivotFunctions;
  }

  getFirstPivotFunction(sheetId: UID, tokens: Token[]): PivotEvaluatedArgs | undefined {
    return this.getPivotFunctions(sheetId, tokens)[0];
  }

  /**
   * Returns the domain args of a pivot formula from a position.
   * For all those formulas:
   *
   * =PIVOT.VALUE(1,"expected_revenue","stage_id",2,"city","Brussels")
   * =PIVOT.HEADER(1,"stage_id",2,"city","Brussels")
   * =PIVOT.HEADER(1,"stage_id",2,"city","Brussels","measure","expected_revenue")
   *
   * the result is the same: ["stage_id", 2, "city", "Brussels"]
   *
   * If the cell is the result of PIVOT, the result is the domain of the cell
   * as if it was the individual pivot formula
   */
  getPivotCellFromPosition(position: CellPosition): PivotTableCell {
    const cell = this.getters.getCorrespondingFormulaCell(position);
    if (!cell || !cell.isFormula || getNumberOfPivotFunctions(cell.compiledFormula.tokens) === 0) {
      return EMPTY_PIVOT_CELL;
    }
    const mainPosition = this.getters.getCellPosition(cell.id);
    const result = this.getters.getFirstPivotFunction(
      position.sheetId,
      cell.compiledFormula.tokens
    );
    if (!result) {
      return EMPTY_PIVOT_CELL;
    }
    let { functionName, args } = result;
    const formulaId = args[0];
    if (!formulaId) {
      return EMPTY_PIVOT_CELL;
    }
    const pivotId = this.getters.getPivotId(formulaId.toString());
    if (!pivotId) {
      return EMPTY_PIVOT_CELL;
    }
    const pivot = this.getPivot(pivotId);
    if (!pivot.isValid()) {
      return EMPTY_PIVOT_CELL;
    }
    if (
      functionName === "PIVOT" &&
      !cell.content.replaceAll(" ", "").toUpperCase().startsWith("=PIVOT")
    ) {
      return EMPTY_PIVOT_CELL;
    }
    try {
      if (functionName === "PIVOT") {
        const includeTotal = toScalar(args[2]);
        const shouldIncludeTotal = includeTotal === undefined ? true : toBoolean(includeTotal);
        const includeColumnHeaders = toScalar(args[3]);
        const includeMeasures = toScalar(args[5]);
        const shouldIncludeMeasures =
          includeMeasures === undefined ? true : toBoolean(includeMeasures);
        const shouldIncludeColumnHeaders =
          includeColumnHeaders === undefined ? true : toBoolean(includeColumnHeaders);
        const visibilityOptions: PivotVisibilityOptions = {
          displayColumnHeaders: shouldIncludeColumnHeaders,
          displayTotals: shouldIncludeTotal,
          displayMeasuresRow: shouldIncludeMeasures,
        };
        const pivotCells = pivot.getCollapsedTableStructure().getPivotCells(visibilityOptions);
        const pivotCol = position.col - mainPosition.col;
        const pivotRow = position.row - mainPosition.row;
        // The position is out of the table if the pivot data changed since the last evaluation
        return pivotCells[pivotCol][pivotRow] ?? EMPTY_PIVOT_CELL;
      }
      const offsetRow = position.row - mainPosition.row;
      const offsetCol = position.col - mainPosition.col;
      args = args.map((arg) => (isMatrix(arg) ? arg[offsetCol][offsetRow] : arg));
      if (functionName === "PIVOT.HEADER" && args.at(-2) === "measure") {
        const domain = pivot.parseArgsToPivotDomain(
          args.slice(1, -2).map((value) => ({ value } as FunctionResultObject))
        );
        return {
          type: "MEASURE_HEADER",
          domain,
          measure: args.at(-1)?.toString() || "",
        };
      } else if (functionName === "PIVOT.HEADER") {
        const domain = pivot.parseArgsToPivotDomain(
          args.slice(1).map((value) => ({ value } as FunctionResultObject))
        );
        const colRowDomain = domainToColRowDomain(pivot, domain);
        return {
          type: "HEADER",
          domain,
          dimension: colRowDomain.colDomain.length ? "COL" : "ROW",
        };
      }
      const [measure, ...domainArgs] = args.slice(1);
      const domain = pivot.parseArgsToPivotDomain(
        domainArgs.map((value) => ({ value } as FunctionResultObject))
      );
      return {
        type: "VALUE",
        domain,
        measure: measure?.toString() || "",
      };
    } catch (_) {
      return EMPTY_PIVOT_CELL;
    }
  }

  generateNewCalculatedMeasureName(measures: PivotCoreMeasure[]) {
    const existingMeasures = measures.map((m) => m.fieldName);
    return getUniqueText(_t("Calculated measure 1"), existingMeasures, {
      compute: (name, i) => _t("Calculated measure %s", i),
    });
  }

  getPivot(pivotId: UID) {
    if (!this.getters.isExistingPivot(pivotId)) {
      throw new Error(`pivot ${pivotId} not found`);
    }
    return this.pivots[pivotId];
  }

  isPivotUnused(pivotId: UID) {
    return this._getUnusedPivots().includes(pivotId);
  }

  getPivotCellSortDirection(position: CellPosition): SortDirection | "none" | undefined {
    const pivotId = this.getters.getPivotIdFromPosition(position);
    const pivotCell = this.getters.getPivotCellFromPosition(position);
    if (pivotCell.type === "EMPTY" || pivotCell.type === "HEADER" || !pivotId) {
      return undefined;
    }
    const pivot = this.getters.getPivot(pivotId);
    const colDomain = domainToColRowDomain(pivot, pivotCell.domain).colDomain;
    const sortedColumn = pivot.definition.sortedColumn;
    if (sortedColumn?.measure === pivotCell.measure && deepEquals(sortedColumn.domain, colDomain)) {
      return sortedColumn.order;
    }
    return "none";
  }
  // ---------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------

  /**
   * Refresh the cache of a pivot
   */
  private refreshPivot(pivotId: UID) {
    const pivot = this.getters.getPivot(pivotId);
    pivot.init({ reload: true });
  }

  setupPivot(pivotId: UID, { recreate } = { recreate: false }) {
    const definition = deepCopy(this.getters.getPivotCoreDefinition(pivotId));
    if (!(pivotId in this.pivots)) {
      const Pivot = withPivotPresentationLayer(pivotRegistry.get(definition.type).ui);
      this.pivots[pivotId] = new Pivot(pivotId, this.custom, { definition, getters: this.getters });
    } else if (recreate) {
      this.pivots[pivotId].onDefinitionChange(definition);
    }
  }

  private _getUnusedPivots() {
    if (this.unusedPivots !== undefined) {
      return this.unusedPivots;
    }
    const unusedPivots = new Set(this.getters.getPivotIds());
    for (const sheetId of this.getters.getSheetIds()) {
      for (const cellId in this.getters.getCells(sheetId)) {
        const position = this.getters.getCellPosition(cellId);
        const pivotIds = this.getPivotIdsFromPosition(position);
        for (const pivotId of pivotIds) {
          unusedPivots.delete(pivotId);
          if (!unusedPivots.size) {
            this.unusedPivots = [];
            return [];
          }
        }
      }
    }

    for (const pivotId of this.getters.getPivotIds()) {
      const pivot = this.getters.getPivotCoreDefinition(pivotId);
      for (const measure of pivot.measures) {
        if (measure.computedBy) {
          const { sheetId } = measure.computedBy;
          const formula = this.getters.getMeasureCompiledFormula(pivotId, measure);
          const relatedPivotIds = this.getPivotIdsFromFormula(sheetId, formula);
          for (const relatedPivotId of relatedPivotIds) {
            unusedPivots.delete(relatedPivotId);
            if (!unusedPivots.size) {
              this.unusedPivots = [];
              return [];
            }
          }
        }
      }
    }

    this.unusedPivots = [...unusedPivots];
    return this.unusedPivots;
  }
}
