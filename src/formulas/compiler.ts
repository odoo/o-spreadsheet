import { argTargeting } from "../functions/arguments";
import { functionRegistry } from "../functions/function_registry";
import { canBeNamedRangeToken } from "../helpers/formulas";
import { concat, unquote } from "../helpers/misc";
import { parseNumber } from "../helpers/numbers";
import { canBeSimplifiedToCell } from "../helpers/range";
import { isZoneValid } from "../helpers/zones";
import { _t } from "../translation";
import { CoreGetters } from "../types/core_getters";
import { BadExpressionError, UnknownFunctionError } from "../types/errors";
import { DEFAULT_LOCALE } from "../types/locale";
import {
  ApplyRangeChange,
  ApplyRenameNamedRange,
  FormulaToExecute,
  LiteralValues,
  NamedRange,
  UID,
} from "../types/misc";
import { Range, RangeStringOptions } from "../types/range";
import { FunctionCode, FunctionCodeBuilder, Scope } from "./code_builder";
import { AST, ASTFuncall, iterateAstNodes, parseTokens } from "./parser";
import { rangeTokenize } from "./range_tokenizer";
import { Token } from "./tokenizer";

const functions = functionRegistry.content;

export const OPERATOR_MAP = {
  // export for test
  "=": "EQ",
  "+": "ADD",
  "-": "MINUS",
  "*": "MULTIPLY",
  "/": "DIVIDE",
  ">=": "GTE",
  "<>": "NE",
  ">": "GT",
  "<=": "LTE",
  "<": "LT",
  "^": "POWER",
  "&": "CONCATENATE",
};

export const UNARY_OPERATOR_MAP = {
  // export for test
  "-": "UMINUS",
  "+": "UPLUS",
  "%": "UNARY.PERCENT",
  "#": "SPILLED.RANGE",
};

interface ICompiledFormula {
  execute: FormulaToExecute;
  tokens: Token[];
  dependencies: string[];
  isBadExpression: boolean;
  normalizedFormula: string;
  literalValues: LiteralValues;
  symbols: string[];
}

const NO_REAL_VALUE = "__NO_REAL_VALUE__";

// this cache contains all compiled function code, grouped by "structure". For
// example, "=2*sum(A1:A4)" and "=2*sum(B1:B4)" are compiled into the same
// structural function.
// It is only exported for testing purposes
export const functionCache: { [key: string]: FormulaToExecute } = {};

const collator = new Intl.Collator("en", { sensitivity: "accent" });

/**
 * A compiled formula is the result of the compilation of a formula string.
 * It contains all the information needed to execute the formula, as well as some metadata
 * about the formula (dependencies, literal values, symbols...) that can be used to rebuild a slightly different formula
 * without recompiling it (for example when the formula is copied to another cell, or when we want to replace literal values but keep the same structure).
 * */
export class CompiledFormula implements Omit<ICompiledFormula, "tokens" | "dependencies"> {
  public readonly rangeDependencies: Range[];
  public hasDependencies: boolean;

  private constructor(
    public readonly sheetId: UID,
    /**
     * The values of the references, numbers and strings in these tokens must be considered STALE until
     * `getTokens` is called: they are either erased (see below) or left over from a previous `getTokens`
     * call, possibly made by another formula as the tokens are shared between copies.
     * Only the types of the tokens and the values of the other tokens (symbols, operators...) can be
     * read directly.
     */
    private readonly tokens: Token[],
    public readonly literalValues: LiteralValues,
    public readonly symbols: string[],
    dependencies: Range[],
    public readonly isBadExpression: boolean,
    public readonly normalizedFormula: string,
    public readonly execute: FormulaToExecute
  ) {
    this.hasDependencies = dependencies?.length > 0;
    this.tokens.forEach((t) => {
      if (["REFERENCE", "NUMBER", "STRING", "INVALID_REFERENCE"].includes(t.type)) {
        t.value = NO_REAL_VALUE;
      }
    });
    this.rangeDependencies = dependencies;
  }

  /**
   * Return the tokens with the current references, numbers and strings.
   *
   * FIXME: this looks like a getter but it writes the values in `this.tokens`, which are shared with the
   * copies of this formula. What can be read in `this.tokens` then depends on what was called before.
   * Is it legitimate? It avoids allocating tokens at each call, but the written values are never reused
   * (they are all recomputed at each call). We could return new tokens and not store any value for the
   * references, numbers and strings, such that it's impossible to read a stale value.
   */
  private getTokens(getters: CoreGetters, referenceOption?: RangeStringOptions): readonly Token[] {
    let referenceIndex = 0;
    let numberIndex = 0;
    let stringIndex = 0;
    if (this.isBadExpression) {
      return this.tokens;
    }
    this.tokens.forEach((token: Token) => {
      switch (token.type) {
        case "REFERENCE":
        case "INVALID_REFERENCE":
          token.value = getters.getRangeString(
            this.rangeDependencies[referenceIndex++],
            this.sheetId,
            referenceOption
          );
          break;
        case "NUMBER":
          token.value = this.literalValues.numbers[numberIndex++].value.toString();
          break;
        case "STRING":
          token.value = `"${this.literalValues.strings[stringIndex++].value}"`;
          break;
      }
    });
    return this.tokens;
  }

  getAst(getters: CoreGetters): AST {
    return parseTokens(this.getTokens(getters));
  }

  /**
   * Return the string representation of the formula, with the current dependencies and literal values.
   * This is a heavy operation as it converts the rangeDependencies to string on each call.
   * */
  toFormulaString(getters: CoreGetters, referenceOption?: RangeStringOptions): string {
    if (this.isBadExpression) {
      return this.normalizedFormula;
    }

    return concat(
      this.getTokens(getters, referenceOption)
        .filter((token) => token.type !== "SPACE")
        .map((t) => t.value)
    );
  }

  getNamedRangesInFormula(getters: CoreGetters): NamedRange[] {
    const namedRanges: NamedRange[] = [];
    for (let i = 0; i < this.tokens.length; i++) {
      if (canBeNamedRangeToken(this.tokens, i)) {
        const namedRange = getters.getNamedRange(this.tokens[i].value);
        if (namedRange) {
          namedRanges.push(namedRange);
        }
      }
    }
    return namedRanges;
  }

  usesSymbol(symbol: string) {
    return this.symbols.some((s) => collator.compare(s, symbol) === 0);
  }

  areAllFunctionsExportableToExcel(): boolean {
    if (this.isBadExpression) {
      return false;
    }
    const nonExportableFunctions = iterateAstNodes(parseTokens(this.tokens)).some(
      (ast) => ast.type === "FUNCALL" && !functions[ast.value.toUpperCase()]?.isExported
    );
    return !nonExportableFunctions;
  }

  getFunctionsFromTokens(functionNames: string[], getters: CoreGetters) {
    if (this.isBadExpression) {
      return [];
    }
    // Parsing is an expensive operation, so we first check if the
    // formula contains one of the function names
    if (!functionNames.some((functionName) => this.usesSymbol(functionName))) {
      return [];
    }
    const ast: AST = this.getAst(getters);
    return iterateAstNodes(ast)
      .filter((node) => node.type === "FUNCALL" && functionNames.includes(node.value.toUpperCase()))
      .map((node: ASTFuncall) => ({
        functionName: node.value.toUpperCase(),
        args: node.args,
      }));
  }

  isFirstNonWhitespaceSymbol(tokenValue: string): boolean {
    const firstNonSpaceToken = this.tokens.find((token, i) => i > 0 && token.type !== "SPACE");
    return (
      firstNonSpaceToken?.type === "SYMBOL" && firstNonSpaceToken.value.toUpperCase() === tokenValue
    );
  }

  /**
   * Adapt the dependencies and the named ranges of the formula.
   *
   * The compiled function and the normalized formula only depend on the structure of the formula. They are
   * kept if the references are only moved or resized. The formula is compiled again if its structure changes:
   * a range becomes a single cell or an invalid reference, or a named range is renamed.
   */
  adaptCompiledFormula(
    applyChange: ApplyRangeChange,
    applyUpdateNamedRange: ApplyRenameNamedRange,
    getters: CoreGetters
  ): CompiledFormula {
    if (this.isBadExpression) {
      // the formula is kept as written by the user: it cannot be rebuilt from its tokens
      return this;
    }
    const newDependencies: Range[] = [];
    let hasChanges = false;
    let hasStructureChanged = false;
    for (const range of this.rangeDependencies) {
      const change = applyChange(range);
      if (change.changeType === "NONE") {
        newDependencies.push(change.range);
        continue;
      }
      const newRange = simplifyRangeToCell(change.range);
      newDependencies.push(newRange);
      hasChanges = true;
      if (isMultiCellReference(range) !== isMultiCellReference(newRange)) {
        hasStructureChanged = true;
      }
    }

    const tokenChanges = this.renameNamedRangeTokens(applyUpdateNamedRange);

    if (!hasChanges && !tokenChanges) {
      return this;
    }
    const adaptedFormula = new CompiledFormula(
      this.sheetId,
      tokenChanges?.newTokens || this.tokens,
      this.literalValues,
      tokenChanges?.newSymbols || this.symbols,
      newDependencies,
      this.isBadExpression,
      this.normalizedFormula,
      this.execute
    );
    return hasStructureChanged || tokenChanges ? adaptedFormula.recompile(getters) : adaptedFormula;
  }

  /** Compile the formula again, based on its current dependencies and symbols. */
  private recompile(getters: CoreGetters): CompiledFormula {
    const { isBadExpression, normalizedFormula, execute } = compileTokens([
      ...this.getTokens(getters),
    ]);
    return new CompiledFormula(
      this.sheetId,
      this.tokens,
      this.literalValues,
      this.symbols,
      this.rangeDependencies,
      isBadExpression,
      normalizedFormula,
      execute
    );
  }

  /** Change the symbols and tokens on a named range change. Return undefined if nothing has changed. */
  private renameNamedRangeTokens(
    applyUpdateNamedRange: ApplyRenameNamedRange
  ): { newSymbols: string[]; newTokens: Token[] } | undefined {
    let hasChanged = false;
    const newTokens: Token[] = [];
    const newSymbols: string[] = [];
    for (let i = 0; i < this.tokens.length; i++) {
      let newToken = this.tokens[i];

      if (canBeNamedRangeToken(this.tokens, i)) {
        const newName = applyUpdateNamedRange(this.tokens[i].value);
        if (newName !== this.tokens[i].value) {
          hasChanged = true;
          newToken = { ...this.tokens[i], value: newName };
        }
      }

      newTokens.push(newToken);
      if (newToken.type === "SYMBOL") {
        newSymbols.push(newToken.value);
      }
    }

    return hasChanged ? { newSymbols, newTokens } : undefined;
  }

  static IsBadExpression(formula: string): boolean {
    const tokens = rangeTokenize(formula);
    const compiledFormula = compileTokens(tokens);
    return compiledFormula.isBadExpression;
  }

  /**
   * Recreates a CompiledFormula based on `base` with adapted dependencies.
   * */
  static CopyWithDependencies(
    base: CompiledFormula,
    sheetId: UID,
    dependencies: Range[]
  ): CompiledFormula {
    return new CompiledFormula(
      sheetId,
      base.tokens,
      base.literalValues,
      base.symbols,
      dependencies,
      base.isBadExpression,
      base.normalizedFormula,
      base.execute
    );
  }

  /**
   * Recreates a CompiledFormula based on `base` with adapted dependencies and/or different literal values.
   * */
  static CopyWithDependenciesAndLiteral(
    base: CompiledFormula,
    sheetId: UID,
    dependencies: Range[],
    literalNumbers: { value: number }[],
    literalStrings: { value: string }[]
  ): CompiledFormula {
    return new CompiledFormula(
      sheetId,
      base.tokens,
      { numbers: literalNumbers, strings: literalStrings },
      base.symbols,
      dependencies,
      base.isBadExpression,
      base.normalizedFormula,
      base.execute
    );
  }

  /**
   * When copy/pasting a formula across sheets, the formula is serialized (all it's serializable properties are kept) and deserialized on the new sheet.
   * This function allows to recompile the formula based on the serializable properties.
   * */
  static CompileForSerializedFormula(
    sheetId: UID,
    base: SerializedCompiledFormula
  ): CompiledFormula {
    const compiledFormula = compileTokens(base.tokens);
    return new CompiledFormula(
      sheetId,
      base.tokens,
      base.literalValues,
      base.symbols,
      base.rangeDependencies,
      base.isBadExpression,
      base.normalizedFormula,
      compiledFormula.execute
    );
  }

  /**
   * Make a new instance of CompiledFormula by compiling the formula string as input by the user.
   * */
  static Compile(formula: string, sheetId: UID, getters: CoreGetters): CompiledFormula {
    const tokens = rangeTokenize(formula);
    const params = compileTokens(tokens);

    return new CompiledFormula(
      sheetId,
      params.tokens,
      params.literalValues,
      params.symbols,
      params.dependencies.map((xc: string) => getters.getRangeFromSheetXC(sheetId, xc)),
      params.isBadExpression,
      params.normalizedFormula,
      params.execute
    );
  }

  /*
   * If you create a formula with a range as parameter, then delete all the dimensions of this range except one by removing columns and rows,
   * it is possible that the formula AST and normalized formula says this range is a |R| kind of parameter while it is actually a |C| kind of parameter.
   * This is useful because when squishing formulas, the kind of parameter must be correct according to the actual shape of the range to be compacted
   * */
  areRangeShapesInLineWithNormalizedFormula() {
    const matches = Array.from(this.normalizedFormula.matchAll(/\|C\||\|R\|/g));
    return matches.every((value, index) => {
      return (
        (this.rangeDependencies[index].parts.length === 1 && value[0] === "|C|") ||
        (this.rangeDependencies[index].parts.length === 2 && value[0] === "|R|") ||
        this.rangeDependencies[index].invalidXc ||
        this.rangeDependencies[index].invalidSheetName
      );
    });
  }
}

/** Whether the reference is written as a range (`A1:A2`), and not as a single cell or an invalid reference */
function isMultiCellReference(range: Range): boolean {
  return range.parts.length === 2 && !range.invalidXc && isZoneValid(range.zone);
}

/** A range reduced to a single cell (A1:A1) is written as a cell (A1) */
function simplifyRangeToCell(range: Range): Range {
  const isUnbounded =
    range.unboundedZone.bottom === undefined || range.unboundedZone.right === undefined;
  return range.parts.length === 2 && !isUnbounded && canBeSimplifiedToCell(range)
    ? { ...range, parts: [range.parts[0]] }
    : range;
}

/**
 * A compiled formula serialized
 * */
export type SerializedCompiledFormula = {
  sheetId: UID;
  tokens: Token[];
  literalValues: LiteralValues;
  symbols: string[];
  rangeDependencies: Range[];
  isBadExpression: boolean;
  normalizedFormula: string;
};

// -----------------------------------------------------------------------------
// COMPILER
// -----------------------------------------------------------------------------

function compileTokens(tokens: Token[]): ICompiledFormula {
  try {
    return compileTokensOrThrow(tokens);
  } catch (error) {
    return {
      tokens,
      literalValues: { numbers: [], strings: [] },
      symbols: [],
      dependencies: [],
      execute: function () {
        return error;
      },
      isBadExpression: true,
      normalizedFormula: tokens.map((t) => t.value).join(""),
    };
  }
}

function compileTokensOrThrow(tokens: Token[]): ICompiledFormula {
  const { dependencies, literalValues, symbols } = formulaArguments(tokens);
  const cacheKey = compilationCacheKey(tokens);
  if (!functionCache[cacheKey]) {
    const ast = parseTokens([...tokens]);
    const scope = new Scope();

    let stringCount = 0;
    let numberCount = 0;
    let dependencyCount = 0;

    if (ast.type === "BIN_OPERATION" && ast.value === ":") {
      throw new BadExpressionError(_t("Invalid formula"));
    }
    if (ast.type === "EMPTY") {
      throw new BadExpressionError(_t("Invalid formula"));
    }
    const compiledAST = compileAST(ast);
    const code = new FunctionCodeBuilder();
    code.append(compiledAST);
    code.append(`return ${compiledAST.returnExpression};`);
    const baseFunction = new Function(
      "deps", // the dependencies in the current formula
      "ref", // a function to access a certain dependency at a given index
      "range", // same as above, but guarantee that the result is in the form of a range
      "getSymbolValue",
      "ctx",
      code.toString()
    );

    // @ts-ignore
    functionCache[cacheKey] = baseFunction;

    /**
     * This function compile the function arguments. It is mostly straightforward,
     * except that there is a non trivial transformation in one situation:
     *
     * If a function argument is asking for a range, and get a cell, we transform
     * the cell value into a range. This allow the grid model to differentiate
     * between a cell value and a non cell value.
     */
    function compileFunctionArgs(ast: ASTFuncall): FunctionCode[] {
      const { args } = ast;
      const functionName = ast.value.toUpperCase();
      const functionDefinition = functions[functionName];

      if (!functionDefinition) {
        throw new UnknownFunctionError(_t('Unknown function: "%s"', ast.value));
      }

      assertEnoughArgs(ast);

      const compiledArgs: FunctionCode[] = [];

      const argToFocus = argTargeting(functionDefinition, args.length);

      for (let i = 0; i < args.length; i++) {
        const argDefinition = functionDefinition.args[argToFocus[i].index];
        const currentArg = args[i];
        const argTypes = argDefinition.type || [];

        const hasRange = argTypes.some((t) => isRangeType(t));

        compiledArgs.push(compileAST(currentArg, hasRange));
      }

      return compiledArgs;
    }

    /**
     * This function compiles all the information extracted by the parser into an
     * executable code for the evaluation of the cells content. It uses a cache to
     * not reevaluate identical code structures.
     */
    function compileAST(ast: AST, hasRange = false): FunctionCode {
      const code = new FunctionCodeBuilder(scope);
      if (ast.debug) {
        code.append("debugger;");
        code.append(`ctx["debug"] = true;`);
      }
      switch (ast.type) {
        case "BOOLEAN":
          return code.return(`{ value: ${ast.value} }`);
        case "NUMBER":
          return code.return(`this.literalValues.numbers[${numberCount++}]`);
        case "STRING":
          return code.return(`this.literalValues.strings[${stringCount++}]`);
        case "REFERENCE":
          return code.return(
            `${ast.value.includes(":") || hasRange ? `range` : `ref`}(deps[${dependencyCount++}])`
          );
        case "FUNCALL":
          const args = compileFunctionArgs(ast).map((arg) => arg.assignResultToVariable());
          code.append(...args);
          const fnName = ast.value.toUpperCase();
          return code.return(`ctx['${fnName}'](${args.map((arg) => arg.returnExpression)})`);
        case "ARRAY": {
          // a literal array is compiled into function calls
          const arrayFunctionCall: ASTFuncall = {
            type: "FUNCALL",
            value: "ARRAY.LITERAL",
            args: ast.value.map((row) => ({
              type: "FUNCALL",
              value: "ARRAY.ROW",
              args: row,
              tokenStartIndex: 0,
              tokenEndIndex: 0,
            })),
            tokenStartIndex: 0,
            tokenEndIndex: 0,
          };
          return compileAST(arrayFunctionCall);
        }
        case "UNARY_OPERATION": {
          const fnName = UNARY_OPERATOR_MAP[ast.value];
          const operand = compileAST(ast.operand, ast.value === "#").assignResultToVariable(); // hasRange is true to avoid vectorization of SPILLED.RANGE
          code.append(operand);
          return code.return(`ctx['${fnName}'](${operand.returnExpression})`);
        }
        case "BIN_OPERATION": {
          const fnName = OPERATOR_MAP[ast.value];
          const left = compileAST(ast.left, false).assignResultToVariable();
          const right = compileAST(ast.right, false).assignResultToVariable();
          code.append(left);
          code.append(right);
          return code.return(
            `ctx['${fnName}'](${left.returnExpression}, ${right.returnExpression})`
          );
        }
        case "SYMBOL":
          const symbolIndex = symbols.indexOf(ast.value);
          return code.return(`getSymbolValue(this.symbols[${symbolIndex}], ${hasRange})`);
        case "EMPTY":
          return code.return("undefined");
      }
    }
  }
  const compiledFormula: ICompiledFormula = {
    execute: functionCache[cacheKey],
    dependencies,
    literalValues,
    symbols,
    tokens,
    isBadExpression: false,
    normalizedFormula: cacheKey,
  };
  return compiledFormula;
}

/**
 * Compute a cache key for the formula.
 * References, numbers and strings are replaced with placeholders because
 * the compiled formula does not depend on their actual value.
 * Both `=A1+1+"2"` and `=A2+2+"3"` are compiled to the exact same function.
 * Spaces are also ignored to compute the cache key.
 *
 * A formula `=A1+A2+SUM(2, 2, "2")` have the cache key `=|C|+|C|+SUM(|N|,|N|,|S|)`
 */
function compilationCacheKey(tokens: Token[]): string {
  let cacheKey = "";
  let previousNonSpaceToken: Token | undefined = undefined;
  for (const token of tokens) {
    if (token.type === "SPACE") {
      continue;
    }
    // "=SU M(A1)" is invalid and should not share the key of "=SUM(A1)"
    // Same goes for  "= 1 >  =1" which should not share the key with "=1>=1"
    if (previousNonSpaceToken?.type === token.type && ["SYMBOL", "OPERATOR"].includes(token.type)) {
      cacheKey += " ";
    }
    previousNonSpaceToken = token;
    switch (token.type) {
      case "STRING":
        cacheKey += "|S|";
        break;
      case "NUMBER":
        cacheKey += "|N|";
        break;
      case "REFERENCE":
      case "INVALID_REFERENCE":
        if (token.value.includes(":")) {
          cacheKey += "|R|";
        } else {
          cacheKey += "|C|";
        }
        break;
      case "UNKNOWN":
        // unknown can represent any token, like "|" which can be mistaken for normalized placeholders
        cacheKey += "|UNKNOWN|";
        break;
      default:
        cacheKey += token.value;
        break;
    }
  }
  return cacheKey;
}

/**
 * Return formula arguments which are references, strings and numbers.
 */
function formulaArguments(tokens: Token[]) {
  const literalValues: LiteralValues = {
    numbers: [],
    strings: [],
  };
  const dependencies: string[] = [];
  const symbols: string[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case "INVALID_REFERENCE":
      case "REFERENCE":
        dependencies.push(token.value);
        break;
      case "STRING":
        const value = unquote(token.value);
        literalValues.strings.push({ value });
        break;
      case "NUMBER": {
        const value = parseNumber(token.value, DEFAULT_LOCALE);
        literalValues.numbers.push({ value });
        break;
      }
      case "SYMBOL": {
        // function name symbols are also included here
        symbols.push(unquote(token.value, "'"));
      }
    }
  }
  return {
    dependencies,
    literalValues,
    symbols,
  };
}

/**
 * Check if arguments are supplied in the correct quantities
 */
function assertEnoughArgs(ast: ASTFuncall) {
  const nbrArgSupplied = ast.args.length;
  const functionName = ast.value.toUpperCase();
  const functionDefinition = functions[functionName];
  const { nbrArgRepeating, minArgRequired } = functionDefinition;

  if (nbrArgSupplied < minArgRequired) {
    throw new BadExpressionError(
      _t(
        "Invalid number of arguments for the %(functionName)s function. Expected %(minArgRequired)s minimum, but got %(nbrArgSupplied)s instead.",
        {
          functionName,
          minArgRequired,
          nbrArgSupplied,
        }
      )
    );
  }

  if (nbrArgSupplied > functionDefinition.maxArgPossible) {
    throw new BadExpressionError(
      _t(
        "Invalid number of arguments for the %(functionName)s function. Expected %(maxArgPossible)s maximum, but got %(nbrArgSupplied)s instead.",
        {
          functionName,
          maxArgPossible: functionDefinition.maxArgPossible,
          nbrArgSupplied,
        }
      )
    );
  }

  if (nbrArgRepeating > 1) {
    const nbrValueRepeating =
      nbrArgRepeating * Math.floor((nbrArgSupplied - minArgRequired) / nbrArgRepeating);
    const nbrValueRemaining =
      nbrArgSupplied -
      minArgRequired -
      nbrValueRepeating -
      functionDefinition.nbrOptionalNonRepeatingArgs;

    if (nbrValueRemaining > 0) {
      throw new BadExpressionError(
        _t(
          "Invalid number of arguments for the %(functionName)s function. Repeatable arguments should be supplied in groups of %(nbrArgRepeating)s, with up to %(nbrArgOptional)s optional. Got %(nbrValueRemaining)s too many.",
          {
            functionName,
            nbrArgRepeating,
            nbrArgOptional: functionDefinition.nbrOptionalNonRepeatingArgs,
            nbrValueRemaining,
          }
        )
      );
    }
  }
}

function isRangeType(type: string) {
  return type.startsWith("RANGE");
}
