import { _t } from "../translation";
import { CellErrorType, EvaluationError, UnknownFunctionError } from "../types/errors";
import { AddFunctionDescription } from "../types/functions";
import { Arg, FunctionResultObject, LazyArg, Matrix, Maybe, MaybeLazyArg } from "../types/misc";
import { arg } from "./arguments";
import { applyVectorization, getFunctionArgDefinitions } from "./create_compute_function";
import { functionRegistry } from "./function_registry";
import { boolAnd, boolOr } from "./helper_logical";
import { getMatrixArgIndices, isMultipleElementMatrix, toScalar } from "./helper_matrices";
import {
  conditionalVisitBoolean,
  isEvaluationError,
  noValidInputErrorMessage,
  resolveMaybeLazyArg,
  toBoolean,
  valueNotAvailable,
} from "./helpers";

// -----------------------------------------------------------------------------
// AND
// -----------------------------------------------------------------------------
export const AND = {
  description: _t("Logical `and` operator."),
  args: [
    arg(
      "logical_expression (boolean, range<boolean>, repeating)",
      _t(
        "Expression or reference to a cell containing a logical value (TRUE/FALSE) or an expression that can be coerced to a logical value."
      )
    ),
  ],
  compute: function (...logicalExpressions: Arg[]) {
    const { result, foundBoolean } = boolAnd(logicalExpressions);
    if (!foundBoolean) {
      return new EvaluationError(noValidInputErrorMessage);
    }
    return { value: result };
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// FALSE
// -----------------------------------------------------------------------------
export const FALSE: AddFunctionDescription = {
  description: _t("Logical value `false`."),
  args: [],
  compute: function () {
    return { value: false };
  },
  isExported: true,
};

// -----------------------------------------------------------------------------
// IF
// -----------------------------------------------------------------------------
export const IF = {
  description: _t("Returns value depending on logical expression."),
  args: [
    arg(
      "logical_expression (boolean, range<boolean>)",
      _t(
        "An expression or reference to a cell containing an expression that represents some logical value, i.e. TRUE or FALSE."
      )
    ),
    arg(
      "value_if_true (any, range, lazy)",
      _t("The value the function returns if logical_expression is TRUE.")
    ),
    arg(
      "value_if_false (any, range, lazy, default=FALSE)",
      _t("The value the function returns if logical_expression is FALSE.")
    ),
  ],
  computeArray: function (
    logicalExpression: Arg,
    valueIfTrue: MaybeLazyArg,
    valueIfFalse: MaybeLazyArg
  ) {
    if (isMultipleElementMatrix(logicalExpression)) {
      const IF = functionRegistry.get("IF");
      valueIfFalse = resolveMaybeLazyArg(valueIfFalse);
      valueIfTrue = resolveMaybeLazyArg(valueIfTrue);
      return applyVectorization(
        this,
        IF,
        [logicalExpression, valueIfTrue, valueIfFalse],
        getFunctionArgDefinitions(IF, 3),
        getMatrixArgIndices([logicalExpression, valueIfTrue, valueIfFalse])
      );
    }
    const result = toBoolean(toScalar(logicalExpression)) ? valueIfTrue : valueIfFalse;
    return resolveMaybeLazyArg(result) ?? { value: 0 };
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// IFERROR
// -----------------------------------------------------------------------------
export const IFERROR = {
  description: _t("Value if it is not an error, otherwise 2nd argument."),
  args: [
    arg("value (any, range)", _t("The value to return if value itself is not an error.")),
    arg(
      `value_if_error (any, range, default="empty")`,
      _t("The value the function returns if value is an error.")
    ),
  ],
  computeArray: function (value: Arg, valueIfError: Arg) {
    if (isMultipleElementMatrix(value)) {
      const IFERROR = functionRegistry.get("IFERROR");
      return applyVectorization(
        this,
        IFERROR,
        [value, valueIfError],
        getFunctionArgDefinitions(IFERROR, 2),
        getMatrixArgIndices([value, valueIfError])
      );
    }
    const result = isEvaluationError(toScalar(value)?.value) ? valueIfError : value;
    return result ?? { value: 0 };
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// IFNA
// -----------------------------------------------------------------------------
export const IFNA = {
  description: _t("Value if it is not an #N/A error, otherwise 2nd argument."),
  args: [
    arg("value (any, range)", _t("The value to return if value itself is not #N/A an error.")),
    arg(
      `value_if_error (any, range, default="empty")`,
      _t("The value the function returns if value is an #N/A error.")
    ),
  ],
  computeArray: function (value: Arg, valueIfError: Arg) {
    if (isMultipleElementMatrix(value)) {
      const IFNA = functionRegistry.get("IFNA");
      return applyVectorization(
        this,
        IFNA,
        [value, valueIfError],
        getFunctionArgDefinitions(IFNA, 2),
        getMatrixArgIndices([value, valueIfError])
      );
    }
    const result = toScalar(value)?.value === CellErrorType.NotAvailable ? valueIfError : value;
    return result ?? { value: 0 };
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// IFS
// -----------------------------------------------------------------------------
export const IFS = {
  description: _t("Returns a value depending on multiple logical expressions."),
  args: [
    arg(
      "condition (any, range, repeating)",
      _t(
        "The condition to be evaluated. It can be a boolean, a number, an array, or a reference to any of those."
      )
    ),
    arg(
      "value (any, range, repeating)",
      _t("The value to be returned if its corresponding condition is TRUE.")
    ),
  ],
  computeArray: function (...values: Arg[]) {
    if (values.length % 2 !== 0) {
      return new EvaluationError(
        _t("Wrong number of arguments. Expected an even number of arguments.")
      );
    }
    while (values.length > 0) {
      if (isMultipleElementMatrix(values[0])) {
        const IFS = functionRegistry.get("IFS");
        return applyVectorization(
          this,
          IFS,
          values,
          getFunctionArgDefinitions(IFS, values.length),
          getMatrixArgIndices(values)
        );
      }
      const condition = toBoolean(toScalar(values.shift()));
      const valueIfTrue = values.shift();
      if (condition) {
        return valueIfTrue ?? { value: 0 };
      }
    }
    return new EvaluationError(_t("No match."));
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// LET
// -----------------------------------------------------------------------------
export const LET = {
  description: _t("Assigns names to calculation results."),
  args: [
    arg("name (symbol, repeating)", _t("The name to assign.")),
    arg("value (any, lazy, repeating)", _t("The value assigned to the name.")),
    arg("calculation (any, lazy)", _t("A calculation using the assigned names.")),
  ],
  computeArray: function (
    ...args: MaybeLazyArg[]
  ): FunctionResultObject | Matrix<FunctionResultObject> {
    // TODO type this properly
    const symbols: Record<string, Arg> = {};
    for (let i = 0; i < args.length - 1; i += 2) {
      const name = ((args[i] as FunctionResultObject).value as string).toUpperCase();
      if (name in symbols) {
        return new UnknownFunctionError(
          _t("One or more names defined inside function LET were repeated.")
        );
      }
      symbols[name] = (args[i + 1] as LazyArg)(symbols);
    }
    const calculation = args[args.length - 1] as LazyArg;
    return calculation(symbols) ?? { value: null };
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// NOT
// -----------------------------------------------------------------------------
export const NOT = {
  description: _t("Returns opposite of provided logical value."),
  args: [
    arg(
      "logical_expression (boolean)",
      _t(
        "An expression or reference to a cell holding an expression that represents some logical value."
      )
    ),
  ],
  compute: function (logicalExpression: Maybe<FunctionResultObject>) {
    return { value: !toBoolean(logicalExpression) };
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// OR
// -----------------------------------------------------------------------------
export const OR = {
  description: _t("Logical `or` operator."),
  args: [
    arg(
      "logical_expression (boolean, range<boolean>, repeating)",
      _t(
        "Expression or reference to a cell containing a logical value (TRUE/FALSE) or an expression that can be coerced to a logical value."
      )
    ),
  ],
  compute: function (...logicalExpressions: Arg[]) {
    const { result, foundBoolean } = boolOr(logicalExpressions);
    if (!foundBoolean) {
      return new EvaluationError(noValidInputErrorMessage);
    }
    return { value: result };
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// SWITCH
// -----------------------------------------------------------------------------

export const SWITCH = {
  description: _t("Returns a value by comparing cases to an expression."),
  args: [
    arg("expression (number, boolean, string)", _t("The value to be checked.")),
    arg("case (any, repeating)", _t("Case to be checked against expression.")),
    arg(
      "value (any, repeating)",
      _t("Value to be returned if its corresponding case matches expression.")
    ),
    arg(
      `default (any, default="empty")`,
      _t("An optional default value to be returned if none of the cases match expression.")
    ),
  ],
  compute: function (
    expression: Maybe<FunctionResultObject>,
    ...casesAndValues: Maybe<FunctionResultObject>[]
  ): FunctionResultObject {
    const defaultValue =
      casesAndValues.length % 2 === 0 ? valueNotAvailable(expression) : casesAndValues.pop();

    for (let i = 0; i < casesAndValues.length; i += 2) {
      const iCase = casesAndValues[i];

      if (iCase && isEvaluationError(iCase.value)) {
        return iCase;
      }

      if (expression?.value === iCase?.value) {
        return casesAndValues[i + 1] || { value: 0 };
      }
    }

    return defaultValue || { value: 0 };
  },
  isExported: true,
} satisfies AddFunctionDescription;

// -----------------------------------------------------------------------------
// TRUE
// -----------------------------------------------------------------------------
export const TRUE: AddFunctionDescription = {
  description: _t("Logical value `true`."),
  args: [],
  compute: function () {
    return { value: true };
  },
  isExported: true,
};

// -----------------------------------------------------------------------------
// XOR
// -----------------------------------------------------------------------------
export const XOR = {
  description: _t("Logical `xor` operator."),
  args: [
    arg(
      "logical_expression (boolean, range<boolean>, repeating)",
      _t(
        "Expression or reference to a cell containing a logical value (TRUE/FALSE) or an expression that can be coerced to a logical value."
      )
    ),
  ],
  compute: function (...logicalExpressions: Arg[]) {
    let foundBoolean = false;
    let acc = false;
    conditionalVisitBoolean(logicalExpressions, (arg) => {
      foundBoolean = true;
      acc = acc ? !arg : arg;
      return true; // no stop condition
    });
    if (!foundBoolean) {
      return new EvaluationError(noValidInputErrorMessage);
    }
    return { value: acc };
  },
  isExported: true,
} satisfies AddFunctionDescription;
