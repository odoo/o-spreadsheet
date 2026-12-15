import type { Model } from "../../model";
import { CellValueType } from "../../types/cells";
import { DispatchResult } from "../../types/commands";
import { Format } from "../../types/format";
import { CellPosition, SetDecimalStep, UID, Zone } from "../../types/misc";
import { PivotTableCell, PivotValueCell } from "../../types/pivot";
import { recomputeZones } from "../recompute_zones";
import { positionToZone } from "../zones";
import { changeDecimalPlaces, createDefaultFormat, isDateTimeFormat } from "./format";

interface FormattingWithPivotArgs {
  sheetId: UID;
  target: Zone[];
  format: Format;
}

interface SetDecimalArgs {
  sheetId: UID;
  target: Zone[];
  step: SetDecimalStep;
}

/**
 * Set the format of the target zones, in a single history step. The format of the
 * cells of a spilled pivot (=PIVOT formula) is set on the pivot measure instead.
 */
export function setFormattingWithPivot(model: Model, args: FormattingWithPivotArgs) {
  return model.dispatchScope({
    execute: (model, { sheetId, target, format }) => {
      const result = model.canDispatch("SET_FORMATTING", { sheetId, target, format });
      if (!result.isSuccessful) {
        return result;
      }
      setContextualFormat(model, sheetId, target, format);
      return DispatchResult.Success;
    },
    initialArgs: args,
  });
}

/**
 * Add or remove one decimal place to the format of every number cell of the target,
 * in a single history step. Each cell keeps its own format, with one more or one less
 * decimal place.
 */
export function setDecimal(model: Model, args: SetDecimalArgs) {
  return model.dispatchScope({
    execute: (model, { sheetId, target, step }) => {
      const result = model.canDispatch("SET_FORMATTING", { sheetId, target, format: "" });
      if (!result.isSuccessful) {
        return result;
      }
      const positionsByNewFormat = groupNumberPositionsByNewFormat(model, sheetId, target, step);
      for (const newFormat in positionsByNewFormat) {
        const zones = recomputeZones(positionsByNewFormat[newFormat].map(positionToZone));
        setContextualFormat(model, sheetId, zones, newFormat);
      }
      return DispatchResult.Success;
    },
    initialArgs: args,
    updateArgs: (model, args) => ({
      ...args,
      sheetId: model.getters.getActiveSheetId(),
      target: model.getters.getSelectedZones(),
    }),
  });
}

function groupNumberPositionsByNewFormat(
  model: Model,
  sheetId: UID,
  target: Zone[],
  step: SetDecimalStep
): Record<Format, CellPosition[]> {
  const positionsByNewFormat: Record<Format, CellPosition[]> = {};
  for (const zone of recomputeZones(target)) {
    for (let col = zone.left; col <= zone.right; col++) {
      for (let row = zone.top; row <= zone.bottom; row++) {
        const position = { sheetId, col, row };
        const numberFormat = getCellNumberFormat(model, position);
        if (numberFormat === undefined) {
          continue;
        }
        const newFormat = changeDecimalPlaces(numberFormat, step);
        positionsByNewFormat[newFormat] ??= [];
        positionsByNewFormat[newFormat].push(position);
      }
    }
  }
  return positionsByNewFormat;
}

function setContextualFormat(model: Model, sheetId: UID, zones: Zone[], format: Format) {
  const getters = model.getters;
  const measurePositions: CellPosition[] = [];
  const measuresByPivotId: Record<string, Set<string>> = {};
  for (const zone of recomputeZones(zones)) {
    for (let col = zone.left; col <= zone.right; col++) {
      for (let row = zone.top; row <= zone.bottom; row++) {
        const position = { sheetId, col, row };
        const pivotCell = getters.getPivotCellFromPosition(position);
        if (isSpilledPivotValueFormula(model, position, pivotCell)) {
          measurePositions.push(position);
          const pivotId = getters.getPivotIdFromPosition(position) || "";
          measuresByPivotId[pivotId] ??= new Set();
          measuresByPivotId[pivotId].add(pivotCell.measure);
        }
      }
    }
  }
  const measureZones = recomputeZones(measurePositions.map(positionToZone));
  for (const pivotId in measuresByPivotId) {
    const measures = measuresByPivotId[pivotId];
    const pivotDefinition = getters.getPivotCoreDefinition(pivotId);
    model.dispatch("UPDATE_PIVOT", {
      pivotId,
      pivot: {
        ...pivotDefinition,
        measures: pivotDefinition.measures.map((measure) => {
          if (measures.has(measure.id)) {
            return { ...measure, format };
          }
          return measure;
        }),
      },
    });
  }
  model.dispatch("SET_FORMATTING", {
    sheetId,
    target: measureZones,
    format: "",
  });
  model.dispatch("SET_FORMATTING", {
    sheetId,
    target: recomputeZones(zones, measureZones),
    format,
  });
}

function isSpilledPivotValueFormula(
  model: Model,
  position: CellPosition,
  pivotCell: PivotTableCell
): pivotCell is PivotValueCell {
  const cell = model.getters.getCell(position);
  return pivotCell.type === "VALUE" && !cell?.isFormula;
}

/** Dates are numbers too, but changing their decimal places makes no sense. */
function getCellNumberFormat(model: Model, position: CellPosition): Format | undefined {
  const cell = model.getters.getEvaluatedCell(position);
  const isDate = !!cell.format && isDateTimeFormat(cell.format);
  if (cell.type !== CellValueType.number || isDate) {
    return undefined;
  }
  return cell.format || createDefaultFormat(cell.value);
}
