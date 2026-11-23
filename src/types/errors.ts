import { _t } from "../translation";
import { CellPosition } from "./misc";

export const CellErrorType = {
  NotAvailable: "#N/A",
  InvalidReference: "#REF",
  BadExpression: "#BAD_EXPR",
  CircularDependency: "#CYCLE",
  UnknownFunction: "#NAME?",
  DivisionByZero: "#DIV/0!",
  InvalidNumber: "#NUM!",
  SpilledBlocked: "#SPILL!",
  GenericError: "#ERROR",
  NullError: "#NULL!",
} as const;

export type ErrorValue = (typeof CellErrorType)[keyof typeof CellErrorType];

export const errorTypes: Set<string> = new Set(Object.values(CellErrorType));

export class EvaluationError {
  constructor(
    readonly message: string = _t("Error"),
    readonly value: string = CellErrorType.GenericError
  ) {
    this.message = message.toString();
  }
}

export class BadExpressionError extends EvaluationError {
  constructor(message = _t("Invalid expression")) {
    super(message, CellErrorType.BadExpression);
  }
}
export class CircularDependencyError extends EvaluationError {
  constructor(message = _t("Circular reference")) {
    super(message, CellErrorType.CircularDependency);
  }
}

export class InvalidReferenceError extends EvaluationError {
  constructor(message = _t("Invalid reference")) {
    super(message, CellErrorType.InvalidReference);
  }
}

export class NotAvailableError extends EvaluationError {
  constructor(message = _t("Data not available")) {
    super(message, CellErrorType.NotAvailable);
  }
}

export class UnknownFunctionError extends EvaluationError {
  constructor(message = _t("Unknown function")) {
    super(message, CellErrorType.UnknownFunction);
  }
}

export class SplillBlockedError extends EvaluationError {
  constructor(
    message = _t("Spill range is not empty"),
    readonly errorOriginPosition?: CellPosition
  ) {
    super(message, CellErrorType.SpilledBlocked);
  }
}

export class DivisionByZeroError extends EvaluationError {
  constructor(message = _t("Division by zero")) {
    super(message, CellErrorType.DivisionByZero);
  }
}
<<<<<<< bdc985cc0140fcab5ab7285d9df473fa5919436f

export class NumberTooLargeError extends EvaluationError {
  constructor(message = _t("Number too large")) {
    super(message, CellErrorType.InvalidNumber);
  }
}
||||||| dbcc94471a69a2a8d10e99aebc640e24be36e75f
=======

export class ModelCreationError extends Error {}

export class DataMigrationError extends ModelCreationError {}

export class XLSXImportError extends ModelCreationError {}
>>>>>>> 6a295d4c7196c99db92ac291f02c75c5658463d4
