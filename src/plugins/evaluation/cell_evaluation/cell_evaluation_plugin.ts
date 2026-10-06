import { CompiledFormula } from "../../../formulas/compiler";
import { matrixMap } from "../../../functions/helpers";
import { evaluateLiteral } from "../../../helpers/cells/cell_evaluation";
import { PositionMap } from "../../../helpers/cells/position_map";
import { toXC } from "../../../helpers/coordinates";
import { getItemId } from "../../../helpers/data_normalization";
import { positions } from "../../../helpers/zones";
import {
  CellValue,
  CellValueType,
  EvaluatedCell,
  FormulaCell,
  LiteralCell,
  TextCell,
} from "../../../types/cells";
import {
  CommandResult,
  EvaluateCellsCommand,
  EvaluationCommand,
  SetAutomaticEvaluationCommand,
  UpdateCellCommand,
} from "../../../types/commands";
import { CellErrorType } from "../../../types/errors";
import { Format } from "../../../types/format";
import { PerfProfile } from "../../../types/functions";
import { Locale } from "../../../types/locale";
import {
  CellPosition,
  FunctionResultObject,
  GetSymbolValue,
  isMatrix,
  Matrix,
  UID,
  Zone,
} from "../../../types/misc";
import { Range } from "../../../types/range";
import { ExcelWorkbookData } from "../../../types/workbook_data";
import { SquishedFormula } from "../../core/squisher";
import { EvaluationPlugin, EvaluationPluginConfig } from "../../evaluation_plugin";
import { EMPTY_CELL, Evaluator } from "./evaluator";

const EMPTY_TEXT_CELL: TextCell = {
  value: "",
  type: CellValueType.text,
  formattedValue: "",
  isAutoSummable: false,
  defaultAlign: "left",
};

//#region

// ---------------------------------------------------------------------------
// INTRODUCTION
// ---------------------------------------------------------------------------

// The evaluation plugin is in charge of computing the values of the cells.
// This is a fairly complex task for several reasons:

// Reason n°1: Cells can contain formulas that must be interpreted to know
// the final value of the cell. And these formulas can depend on other cells.
// ex A1:"=SUM(B1:B2)" we have to evaluate B1:B2 first to be able to evaluate A1.
// We say here that we have a 'formula dependency' between A1 and B1:B2.

// Reason n°2: A cell can assign value to other cells that haven't content.
// This concerns cells containing a formula that returns an array of values.
// ex A1:"=SPLIT('Odoo','d')" Evaluating A1 must assign the value "O" to A1 and
// "oo" to B1. We say here that we have a 'spread relation' between A1 and B1.
// B1 have a spread value from A1.

// Note that a cell can contain a formula which depends on other cells which
// themselves can:
// - contain formulas which depends on other cells (and so on).
// - contain a spread value from other formulas which depends on other cells
//   (and so on).

// I - How to build the evaluation ?

//    If we had only formulas dependencies to treat, the evaluation would be
//    simple: the formulas dependencies are directly deduced from the content
//    of the formulas. With the dependencies we are able to calculate which
//    formula must be evaluated before another.

//    Cycles
//    ------
//    We can also easily detect if the cells are included in reference cycles
//    and return an error in this case. ex: A1:"=B1" B1:"=C1" C1:"=A1"
//    The "#CYCLE" error must be returned for
//    all three cells.

//    But there's more! There are formulas referring to other cells but never
//    use them. This is the case for example
//    with the "IF" formula. ex:

//    A1:"=IF(D1,A2,B1)"
//    A2:"=A1"
//    In this case it is obvious that we have a cyclic dependency. But in practice
//    this will only exist if D1 is true.

//    For this reason, we believe that the evaluation should be **partly recursive**:
//    The function computing a formula cell starts by marking them as 'being evaluated'
//    and then call itself on the dependencies of the concerned cell. This allows
//    to evaluate the dependencies before the cell itself and to detect
//    if the cell that is being evaluated isn't part of a cycle.

// II - The spread relation anticipation problem

//    The biggest difficulty to solve with the evaluation lies in the fact that
//    we cannot anticipate the spread relations: cells impacted by the result array
//    of a formula are only determined after the array formula has been
//    evaluated. In the case where the impacted cells are used in other formulas,
//    this will require to re-evaluation other formulas (and so on...). ex:
//    A1:"=B2"
//    A2:"=SPLIT('Odoo','d')"

//    in the example above, A2 spreads on B2, but we will know it only after
//    the evaluation of A2. To be able to evaluate A1 correctly, we must therefore
//    reevaluate A1 after the evaluation of A2.

//    We could evaluate which formula spreads first. Except that the array formulas
//    can themselves depend on the spreads of other formulas. ex:

//    A1:"=SPLIT(B3,'d')"
//    A2:="odoo odoo"
//    A3:"=SPLIT(A2,' ')"

//    In the example above, A3 must be evaluated before A1 because A1 needs B3 which
//    can be modified by A3.

//    Therefore, there would be a spatial evaluation order to be respected between
//    the array formulas. We could imagine that, when an array formula depends
//    on a cell, then we evaluate the first formula that spreads located in the upper
//    left corner of this cell.
//    Although this possibility has been explored, it remains complicated to spatially
//    predict which formula should be evaluated before another, especially when
//    the array formulas are located in different sheets or when the array formulas
//    depends on the spreads of each other. ex:
//
//    A1:"=ARRAY_FORMULA_ALPHA(B2)"
//    A2:"=ARRAY_FORMULA_BETA(B1)"

//    In the example above, ARRAY_FORMULA_ALPHA and ARRAY_FORMULA_BETA are some
//    formulas that could spread depending on the value of B2 and B1. This could be a
//    cyclic dependency that we cannot anticipate.
//    And as with the "IF" formula, array formulas may not use their dependency.
//    It then becomes very difficult to manage...

//    Also, if we have a cycle, that doesn't mean it's bad. The cycle can converge to
//    a stable state at the scale of the sheets. Functionally, we don't want to forbid
//    convergent cycles. It is an interesting feature but which requires to re-evaluate
//    the cycle as many times as convergence is not reached.

// Thus, in order to respect the relations between the cells (formula dependencies and
// spread relations), the evaluation of the cells must:
// - respect a precise order (cells values used by another must be evaluated first) : As
//   we cannot anticipate which dependencies are really used by the formulas, we must
//   evaluate the cells in a recursive way;
// - be done as many times as necessary to ensure that all the cells have been correctly
//   evaluated in the correct order (in case of, for example, spreading relation cycles).

// The chosen solution is to reevaluate the formulas impacted by spreads as many times
// as necessary in several iterations, where evaluated cells can trigger the evaluation
// of other cells depending on it, at the next iteration.

//#endregion

interface LiteralEvaluation {
  cell: LiteralCell;
  format: Format | undefined;
  locale: Locale;
  evaluatedCell: EvaluatedCell;
}
export class CellEvaluationPlugin extends EvaluationPlugin {
  static getters = [
    "evaluateFormula",
    "evaluateFormulaResult",
    "evaluateCompiledFormula",
    "getCorrespondingFormulaCell",
    "getVisibleRangeValues",
    "getEvaluatedCell",
    "getEvaluatedCells",
    "getEvaluatedCellsInZone",
    "getEvaluatedCellsPositions",
    "getSpreadZone",
    "getArrayFormulaSpreadingOn",
    "isArrayFormulaSpillBlocked",
    "isEmpty",
    "getPerfProfile",
    "isAutomaticEvaluationEnabled",
    "getSheetEvaluatedZone",
    "getSheetOptimalEvaluatedZone",
    "isEvaluationActive",
  ] as const;

  private shouldRebuildDependenciesGraph = true;
  private forceEvaluation = false;
  private automaticEvaluation: boolean;
  private literalEvaluations = new PositionMap<LiteralEvaluation>();

  private evaluator: Evaluator;
  private positionsToUpdate: CellPosition[] = [];

  validators = {
    SET_AUTOMATIC_EVALUATION: this.checkAutomaticEvaluationChanges,
    EVALUATE_CELLS: this.checkEvaluateCells,
  };

  preHandlers = {
    "*allCommands": this.resetForceEvaluation,
    "*invalidateEvaluationCommands": this.flagRebuildDependenciesGraph,
    "*invalidateDependenciesCommands": this.flagRebuildDependenciesGraph,
  };

  handlers = {
    UPDATE_CELL: this.onUpdateCell,
    EVALUATE_CELLS: this.onEvaluateCells,
    SET_AUTOMATIC_EVALUATION: this.onSetAutomaticEvaluation,
  };

  constructor(config: EvaluationPluginConfig) {
    super(config);
    this.automaticEvaluation = config.automaticEvaluation;
    this.evaluator = new Evaluator(config.custom, this.getters, (position) =>
      this.isEvaluationActive() ? undefined : this.getEvaluatedCell(position)
    );
  }

  // ---------------------------------------------------------------------------
  // Command Handling
  // ---------------------------------------------------------------------------

  private checkAutomaticEvaluationChanges(cmd: SetAutomaticEvaluationCommand) {
    return cmd.enabled === this.automaticEvaluation
      ? CommandResult.NoChangeInAutomaticEvaluation
      : CommandResult.Success;
  }

  private checkEvaluateCells(cmd: EvaluateCellsCommand) {
    return cmd.cellIds && cmd.cellIds.length === 0
      ? CommandResult.NoChanges
      : CommandResult.Success;
  }

  private onUpdateCell(cmd: UpdateCellCommand) {
    if (!("content" in cmd || "format" in cmd)) {
      return;
    }
    const position = { sheetId: cmd.sheetId, row: cmd.row, col: cmd.col };
    if (!this.automaticEvaluation) {
      // only forget the value of the modified cell: its dependents keep theirs
      if ("content" in cmd || !this.getters.getCell(position)?.isFormula) {
        this.evaluator.deleteEvaluatedCell(position);
      }
      return;
    }
    if (this.shouldRebuildDependenciesGraph) {
      return;
    }
    this.positionsToUpdate.push(position);

    if ("content" in cmd) {
      this.evaluator.updateDependencies(position);
    }
  }

  private onSetAutomaticEvaluation(cmd: SetAutomaticEvaluationCommand) {
    this.automaticEvaluation = cmd.enabled;
    if (cmd.enabled) {
      this.shouldRebuildDependenciesGraph = true;
    }
  }

  private onEvaluateCells(cmd: EvaluateCellsCommand) {
    this.forceEvaluation = true;
    if (!this.automaticEvaluation) {
      // When automatic evaluation is disabled, EVALUATE_CELLS should rebuild dependencies
      // and evaluate all cells to ensure consistency
      this.shouldRebuildDependenciesGraph = true;
    } else if (cmd.cellIds) {
      for (let i = 0; i < cmd.cellIds.length; i++) {
        this.positionsToUpdate.push(this.getters.getCellPosition(cmd.cellIds[i]));
      }
    } else {
      this.evaluator.evaluateAllCells(cmd.profiling);
    }
  }

  private resetForceEvaluation(cmd: EvaluationCommand) {
    this.forceEvaluation = false;
  }

  private flagRebuildDependenciesGraph(cmd: EvaluationCommand) {
    this.shouldRebuildDependenciesGraph = true;
    if (!this.automaticEvaluation) {
      // the evaluated cells may no longer match their positions
      this.evaluator.discardEvaluatedCells();
    }
  }

  finalize() {
    if (!this.shouldPerformEvaluation()) {
      this.positionsToUpdate = [];
      return;
    }

    if (this.shouldRebuildDependenciesGraph) {
      this.shouldRebuildDependenciesGraph = false;
      this.evaluator.buildDependencyGraph();
      this.evaluator.evaluateAllCells();
    } else if (this.positionsToUpdate.length) {
      this.evaluator.evaluateCells(this.positionsToUpdate);
    }
    this.positionsToUpdate = [];
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  /**
   * Returns whether automatic evaluation is enabled.
   * When disabled, cells are only re-evaluated on explicit EVALUATE_CELLS commands (F9).
   */
  isAutomaticEvaluationEnabled(): boolean {
    return this.automaticEvaluation;
  }

  /** returns whether an evaluation has been triggered */
  isEvaluationActive(): boolean {
    return this.automaticEvaluation || this.forceEvaluation;
  }

  evaluateFormula(
    sheetId: UID,
    formulaString: string,
    cellPosition?: CellPosition
  ): CellValue | Matrix<CellValue> {
    const result = this.evaluateFormulaResult(sheetId, formulaString, cellPosition);
    if (isMatrix(result)) {
      return matrixMap(result, (cell) => cell.value);
    }
    return result.value;
  }

  evaluateFormulaResult(
    sheetId: UID,
    formulaString: string,
    cellPosition?: CellPosition
  ): Matrix<FunctionResultObject> | FunctionResultObject {
    return this.evaluator.evaluateFormulaResult(sheetId, formulaString, cellPosition);
  }

  evaluateCompiledFormula(
    sheetId: UID,
    compiledFormula: CompiledFormula,
    getSymbolValue?: GetSymbolValue
  ): FunctionResultObject | Matrix<FunctionResultObject> {
    return this.evaluator.evaluateCompiledFormula(sheetId, compiledFormula, getSymbolValue);
  }

  /**
   * Return the value of each cell in the range.
   */
  getVisibleRangeValues(range: Range): EvaluatedCell[] {
    const sheet = this.getters.tryGetSheet(range.sheetId);
    if (sheet === undefined) {
      return [];
    }
    return this.mapVisiblePositions(range, (p) => this.getters.getEvaluatedCell(p));
  }

  /**
   * When the automatic evaluation is disabled, a cell keeps the value of its
   * last evaluation. A cell that was never evaluated, or that was modified
   * since, is either its literal or empty.
   */
  getEvaluatedCell(position: CellPosition): EvaluatedCell {
    if (this.automaticEvaluation) {
      return this.evaluator.getEvaluatedCell(position);
    }
    const evaluatedCell = this.evaluator.tryGetEvaluatedCell(position);
    if (evaluatedCell) {
      return evaluatedCell;
    }
    const cell = this.getters.getCell(position);
    if (!cell) {
      return EMPTY_CELL;
    }
    return cell.isFormula ? EMPTY_TEXT_CELL : this.evaluateLiteral(position, cell);
  }

  private evaluateLiteral(position: CellPosition, cell: LiteralCell): EvaluatedCell {
    const format = this.getters.getCellFormat(position);
    const locale = this.getters.getLocale();
    const cached = this.literalEvaluations.get(position);
    if (cached?.cell === cell && cached.format === format && cached.locale === locale) {
      return cached.evaluatedCell;
    }
    const evaluatedCell = evaluateLiteral(cell, { format, locale }, position);
    this.literalEvaluations.set(position, { cell, format, locale, evaluatedCell });
    return evaluatedCell;
  }

  getEvaluatedCells(sheetId: UID): Iterable<EvaluatedCell> {
    return this.getEvaluatedCellsPositions(sheetId).map((position) =>
      this.getEvaluatedCell(position)
    );
  }

  *getEvaluatedCellsPositions(sheetId: UID): Generator<CellPosition> {
    yield* this.evaluator.getEvaluatedPositionsInSheet(sheetId);
    if (this.automaticEvaluation) {
      return;
    }
    for (const cell of this.getters.getCells(sheetId)) {
      if (cell.isFormula) {
        continue;
      }
      const position = this.getters.getCellPosition(cell.id);
      if (this.evaluator.tryGetEvaluatedCell(position)) {
        continue;
      }
      const evaluatedCell = this.evaluateLiteral(position, cell);
      // same as the positions kept by the evaluator
      if (evaluatedCell.value !== null || evaluatedCell.format !== undefined) {
        yield position;
      }
    }
  }

  getEvaluatedCellsInZone(sheetId: UID, zone: Zone): EvaluatedCell[] {
    return positions(zone).map(({ col, row }) =>
      this.getters.getEvaluatedCell({ sheetId, col, row })
    );
  }

  /**
   * Return the spread zone the position is part of, if any
   */
  getSpreadZone(position: CellPosition, options = { ignoreSpillError: false }): Zone | undefined {
    return this.evaluator.getSpreadZone(position, options);
  }

  getArrayFormulaSpreadingOn(position: CellPosition): CellPosition | undefined {
    return this.evaluator.getArrayFormulaSpreadingOn(position);
  }

  isArrayFormulaSpillBlocked(position: CellPosition): boolean {
    return this.evaluator.isArrayFormulaSpillBlocked(position);
  }

  getSheetEvaluatedZone(sheetId: UID): Zone | undefined {
    return this.evaluator.getSheetUsedZone(sheetId);
  }

  isRowEmpty(sheetId: UID, row: number, colStart: number, colEnd: number) {
    const pos = { sheetId, row, col: colStart };
    while (pos.col <= colEnd) {
      if (this.evaluator.getEvaluatedCell(pos).value !== null) {
        return false;
      }
      pos.col++;
    }
    return true;
  }

  isColEmpty(sheetId: UID, col: number, rowStart: number, rowEnd: number) {
    const pos = { sheetId, col, row: rowStart };
    while (pos.row <= rowEnd) {
      if (this.evaluator.getEvaluatedCell(pos).value !== null) {
        return false;
      }
      pos.row++;
    }
    return true;
  }

  getSheetOptimalEvaluatedZone(sheetId: UID): Zone | undefined {
    const approximate = this.evaluator.getSheetUsedZone(sheetId);
    if (!approximate) {
      return undefined;
    }
    let { top, left, right, bottom } = approximate;
    while (top <= bottom && this.isRowEmpty(sheetId, top, left, right)) {
      top++;
    }
    while (top <= bottom && this.isRowEmpty(sheetId, bottom, left, right)) {
      bottom--;
    }
    if (bottom < top) {
      this.evaluator.setSheetUsedZone(sheetId, undefined);
      return undefined;
    }
    while (left <= right && this.isColEmpty(sheetId, left, top, bottom)) {
      left++;
    }
    while (left <= right && this.isColEmpty(sheetId, right, top, bottom)) {
      right--;
    }
    if (right < left) {
      this.evaluator.setSheetUsedZone(sheetId, undefined);
      return undefined;
    }
    const optimalZone = { top, left, right, bottom };
    this.evaluator.setSheetUsedZone(sheetId, optimalZone);
    return optimalZone;
  }

  /**
   * Check if a zone only contains empty cells
   */
  isEmpty(sheetId: UID, zone: Zone): boolean {
    return positions(zone)
      .map(({ col, row }) => this.getEvaluatedCell({ sheetId, col, row }))
      .every((cell) => cell.type === CellValueType.empty);
  }

  getPerfProfile(): PerfProfile | undefined {
    return this.evaluator.getPerfProfile();
  }

  shouldPerformEvaluation(): boolean {
    return this.forceEvaluation || this.isAutomaticEvaluationEnabled();
  }

  /**
   * Maps the visible positions of a range  according to a provided callback
   * @param range - the range we filter out
   * @param evaluationCallback - the callback applied to the filtered positions
   * @returns the values filtered (ie we keep only the not hidden values)
   */
  private mapVisiblePositions<T>(range: Range, evaluationCallback: (p: CellPosition) => T): T[] {
    const { sheetId, zone } = range;
    const xcPositions = positions(zone);
    return xcPositions.reduce((acc, position) => {
      const { col, row } = position;
      if (!this.getters.isColHidden(sheetId, col) && !this.getters.isRowHidden(sheetId, row)) {
        acc.push(evaluationCallback({ sheetId, ...position }));
      }
      return acc;
    }, [] as T[]);
  }

  // ---------------------------------------------------------------------------
  // Export
  // ---------------------------------------------------------------------------

  exportForExcel(data: ExcelWorkbookData) {
    for (const sheet of data.sheets) {
      sheet.cellValues = {};
      sheet.formulaSpillRanges = {};
    }
    for (const position of this.evaluator.getEvaluatedPositions()) {
      const evaluatedCell = this.evaluator.getEvaluatedCell(position);

      const xc = toXC(position.col, position.row);
      const value = evaluatedCell.value;
      let isFormula = false;
      let newContent: string | undefined = undefined;
      let isExported: boolean = true;

      const exportedSheetData = data.sheets.find((sheet) => sheet.id === position.sheetId)!;

      const formulaCell = this.getCorrespondingFormulaCell(position);
      if (formulaCell) {
        const cell = this.getters.getCell(position);
        isExported = formulaCell.compiledFormula.areAllFunctionsExportableToExcel();
        isFormula =
          isExported &&
          (!cell?.isFormula
            ? cell?.content
            : cell.compiledFormula.toFormulaString(this.getters)) ===
            formulaCell.compiledFormula.toFormulaString(this.getters);

        // If the cell contains a non-exported formula and that is evaluated to
        // nothing* ,we don't export it.
        // * non-falsy value are relevant and so are 0 and FALSE, which only leaves
        // the empty string and the null value (for EMPTY_CELL)
        if (!isExported && value !== "" && value !== null) {
          newContent = (value ?? "").toString();
          const newFormat = evaluatedCell.format;
          if (newFormat) {
            const newFormatId = getItemId<Format>(newFormat, data.formats);
            exportedSheetData.formats[xc] = newFormatId;
          }
        }
      }

      const exportedCellData = exportedSheetData.cells[xc];

      let content: string | SquishedFormula | undefined;
      if (isExported && isFormula && formulaCell?.isFormula) {
        content = formulaCell.compiledFormula.toFormulaString(this.getters, {
          useBoundedReference: true,
        });
      } else {
        content = !isExported ? newContent : exportedCellData;
      }
      exportedSheetData.cells[xc] = content;
      // Don't export #BAD_EXPR as a formula because it's not a valid formula.
      // Export it as a string instead, which is also what Excel will do when
      // it encounters a formula with a syntax error.
      exportedSheetData.cellValues[xc] = value === CellErrorType.BadExpression ? undefined : value;
      const spillZone = this.getSpreadZone(position);
      if (spillZone) {
        exportedSheetData.formulaSpillRanges[xc] = this.getters.getRangeString(
          this.getters.getRangeFromZone(position.sheetId, spillZone),
          position.sheetId
        );
      }
    }
  }

  /**
   * Returns the corresponding formula cell of a given cell
   * It could be the formula present in the cell itself or the
   * formula of the array formula that spreads to the cell
   */
  getCorrespondingFormulaCell(position: CellPosition): FormulaCell | undefined {
    const cell = this.getters.getCell(position);

    if (cell && cell.isFormula) {
      return cell.compiledFormula.isBadExpression ? undefined : cell;
    } else if (cell && cell.content) {
      return undefined;
    }

    const spreadingFormulaPosition = this.getArrayFormulaSpreadingOn(position);

    if (spreadingFormulaPosition === undefined) {
      return undefined;
    }

    const spreadingFormulaCell = this.getters.getCell(spreadingFormulaPosition);

    if (spreadingFormulaCell?.isFormula) {
      return spreadingFormulaCell;
    }
    return undefined;
  }
}
