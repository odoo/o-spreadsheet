import { ChartCoreGetters } from "../../..";
import { DEFAULT_WINDOW_SIZE, MAX_CHAR_LABEL } from "../../../constants";
import { isMultipleElementMatrix, toScalar } from "../../../functions/helper_matrices";
import { _t } from "../../../translation";
import { CellValueType } from "../../../types/cells";
import {
  ChartAxisFormats,
  ChartDefinition,
  ChartRangeDataSource,
  DataSet,
  DataSetStyle,
  DatasetValues,
  ExcelChartDataset,
  ExcelChartTrendConfiguration,
} from "../../../types/chart/chart";
import { LegendPosition } from "../../../types/chart/common_chart";
import { CommandResult } from "../../../types/commands";
import { LocaleFormat } from "../../../types/format";
import { EvaluationGetters } from "../../../types/getters";
import { Locale } from "../../../types/locale";
import {
  Color,
  FunctionResultObject,
  RangeAdapterFunctions,
  UID,
  UnboundedZone,
  Zone,
} from "../../../types/misc";
import { Range } from "../../../types/range";
import { ColorThemeName } from "../../../types/rendering";
import { MAX_XLSX_POLYNOMIAL_DEGREE } from "../../../xlsx/constants";
import { ColorGenerator, relativeLuminance } from "../../color";
import { COLOR_THEMES } from "../../color_themes";
import { formatValue, humanizeNumber } from "../../format/format";
import { isFormula, largeMax } from "../../misc";
import { createRange, createValidRange, duplicateRangeInDuplicatedSheet } from "../../range";
import { rangeReference } from "../../references";
import { isFullRow, toUnboundedZone, zoneToDimension, zoneToXc } from "../../zones";

export const TREND_LINE_XAXIS_ID = "x1";
export const MOVING_AVERAGE_TREND_LINE_XAXIS_ID = "xMovingAverage";
export const SPREADSHEET_TO_EXCEL_TRENDLINE_TYPE_MAPPING = {
  exponential: "exp",
  logarithmic: "log",
  polynomial: "poly",
  trailingMovingAverage: "movingAvg",
} as const;

/**
 * This file contains helpers that are common to different charts (mainly
 * line, bar and pie charts)
 */

/**
 * Duplicate a range. If the range is on the sheetIdFrom, the range will target
 * sheetIdTo.
 */
export function duplicateLabelRangeInDuplicatedSheet(
  sheetIdFrom: UID,
  sheetIdTo: UID,
  range?: Range
): Range | undefined {
  return range ? duplicateRangeInDuplicatedSheet(sheetIdFrom, sheetIdTo, range) : undefined;
}

/**
 * Adapt a single range of a chart
 */
export function adaptChartRange(
  range: Range | undefined,
  { applyChange }: RangeAdapterFunctions
): Range | undefined {
  if (!range) {
    return undefined;
  }
  const change = applyChange(range);
  switch (change.changeType) {
    case "REMOVE":
      return undefined;
    default:
      return change.range;
  }
}

/**
 * Create the dataSet objects from xcs
 */
export function createDataSets(
  getters: ChartCoreGetters,
  sheetId: UID,
  dataSource: ChartRangeDataSource<string>
): DataSet[] {
  const dataSets: DataSet[] = [];
  for (const dataSet of dataSource.dataSets) {
    const dataRange = getters.getRangeFromSheetXC(sheetId, dataSet.dataRange);
    const { unboundedZone: zone, sheetId: dataSetSheetId, invalidSheetName, invalidXc } = dataRange;
    if (invalidSheetName || invalidXc) {
      continue;
    }
    // It's a rectangle. We treat all columns (arbitrary) as different data series.
    if (zone.left !== zone.right && zone.top !== zone.bottom) {
      if (zone.right === undefined) {
        // Should never happens because of the validators of the chart plugin, but just making sure
        continue;
      }
      let dataSetId = dataSet.dataSetId;
      for (let column = zone.left; column <= zone.right; column++) {
        const columnZone = {
          ...zone,
          left: column,
          right: column,
        };
        dataSets.push({
          ...createDataSet(
            getters,
            dataSetSheetId,
            columnZone,
            dataSource.dataSetsHaveTitle
              ? {
                  top: columnZone.top,
                  bottom: columnZone.top,
                  left: columnZone.left,
                  right: columnZone.left,
                }
              : undefined
          ),
          dataSetId,
        });
        dataSetId = `${dataSetId}_${column}`;
      }
    } else {
      /* 1 cell, 1 row or 1 column */
      dataSets.push({
        ...createDataSet(
          getters,
          dataSetSheetId,
          zone,
          dataSource.dataSetsHaveTitle
            ? {
                top: zone.top,
                bottom: zone.top,
                left: zone.left,
                right: zone.left,
              }
            : undefined
        ),
        dataSetId: dataSet.dataSetId,
      });
    }
  }
  return dataSets;
}

function createDataSet(
  getters: ChartCoreGetters,
  sheetId: UID,
  fullZone: Zone | UnboundedZone,
  titleZone: Zone | UnboundedZone | undefined
): Pick<DataSet, "dataRange" | "labelCell"> {
  if (fullZone.left !== fullZone.right && fullZone.top !== fullZone.bottom) {
    throw new Error(`Zone should be a single column or row: ${zoneToXc(fullZone)}`);
  }
  if (titleZone) {
    const dataXC = zoneToXc(fullZone);
    const labelCellXC = zoneToXc(titleZone);
    return {
      labelCell: getters.getRangeFromSheetXC(sheetId, labelCellXC),
      dataRange: getters.getRangeFromSheetXC(sheetId, dataXC),
    };
  } else {
    return {
      labelCell: undefined,
      dataRange: getters.getRangeFromSheetXC(sheetId, zoneToXc(fullZone)),
    };
  }
}

/**
 * Transform a dataSet to a ExcelDataSet
 */
export function toExcelDataset(
  getters: ChartCoreGetters,
  dataSetStyles: DataSetStyle,
  ds: DataSet
): ExcelChartDataset {
  const labelZone = ds.labelCell?.zone;
  let dataZone = ds.dataRange.zone;
  if (labelZone) {
    const { numberOfRows, numberOfCols } = zoneToDimension(dataZone);
    if (numberOfRows === 1) {
      dataZone = { ...dataZone, left: dataZone.left + 1 };
    } else if (numberOfCols === 1) {
      dataZone = { ...dataZone, top: dataZone.top + 1 };
    }
  }
  const dataSetStyle = dataSetStyles[ds.dataSetId] ?? {};

  const dataRange = createRange({ ...ds.dataRange, zone: dataZone }, getters.getSheetSize);
  let label = {};
  if (dataSetStyle.label) {
    label = {
      text: dataSetStyle.label,
    };
  } else if (ds.labelCell) {
    label = {
      reference: getters.getRangeString(ds.labelCell, "forceSheetReference", {
        useBoundedReference: true,
      }),
    };
  }

  let trend: ExcelChartTrendConfiguration | undefined;
  if (dataSetStyle.trend?.type) {
    trend = {
      type:
        dataSetStyle.trend.type === "polynomial" && dataSetStyle.trend.order === 1
          ? "linear"
          : SPREADSHEET_TO_EXCEL_TRENDLINE_TYPE_MAPPING[dataSetStyle.trend.type],
      color: dataSetStyle.trend.color,
      order: dataSetStyle.trend.order
        ? Math.min(dataSetStyle.trend.order, MAX_XLSX_POLYNOMIAL_DEGREE)
        : undefined,
      window: dataSetStyle.trend.window || DEFAULT_WINDOW_SIZE,
    };
  }
  return {
    label,
    range: getters.getRangeString(dataRange, "forceSheetReference", { useBoundedReference: true }),
    backgroundColor: dataSetStyle.backgroundColor,
    rightYAxis: dataSetStyle.yAxisId === "y1",
    trend,
  };
}

export function toExcelLabelRange(
  getters: ChartCoreGetters,
  labelRange: Range | undefined,
  shouldRemoveFirstLabel?: boolean
) {
  if (!labelRange) {
    return undefined;
  }
  const zone = {
    ...labelRange.zone,
  };
  if (shouldRemoveFirstLabel && labelRange.zone.bottom > labelRange.zone.top) {
    zone.top = zone.top + 1;
  }
  const range = createRange({ ...labelRange, zone: zone }, getters.getSheetSize);
  return getters.getRangeString(range, "forceSheetReference", { useBoundedReference: true });
}

/**
 * Choose a font color based on a background color.
 * The font is white with a dark background.
 */
export function chartFontColor(backgroundColor: Color | undefined): Color {
  if (!backgroundColor) {
    return "#000000";
  }
  return relativeLuminance(backgroundColor) < 0.3 ? "#FFFFFF" : "#000000";
}

export function chartMutedFontColor(backgroundColor: Color | undefined): Color {
  if (!backgroundColor) {
    return "#666666";
  }
  return relativeLuminance(backgroundColor) < 0.3 ? "#C8C8C8" : "#666666";
}

export interface ColorGridLegendCorner {
  horizontal: "left" | "right";
  vertical: "top" | "bottom";
}

export function getColorGridLegendCorner(
  legendPosition: LegendPosition | undefined
): ColorGridLegendCorner | undefined {
  const position = legendPosition ?? "left";
  if (position === "none") {
    return undefined;
  }
  return {
    horizontal: position === "top" || position === "left" ? "left" : "right",
    vertical: position === "top" || position === "right" ? "top" : "bottom",
  };
}

export function checkDataset(dataSource: ChartRangeDataSource<string>): CommandResult {
  const invalidRanges =
    dataSource.dataSets.find((range) => !rangeReference.test(range.dataRange)) !== undefined;
  if (invalidRanges) {
    return CommandResult.InvalidDataSet;
  }
  const zones = dataSource.dataSets.map((ds) => toUnboundedZone(ds.dataRange));
  if (zones.some((zone) => zone.top !== zone.bottom && isFullRow(zone))) {
    return CommandResult.InvalidDataSet;
  }
  return CommandResult.Success;
}

export function checkLabelRange(dataSource: ChartRangeDataSource<string>): CommandResult {
  if (dataSource.labelRange) {
    const invalidLabels = !rangeReference.test(dataSource.labelRange || "");
    if (invalidLabels) {
      return CommandResult.InvalidLabelRange;
    }
  }
  return CommandResult.Success;
}

export function shouldRemoveFirstLabel(
  numberOfLabels: number,
  numberOfDataPoints: number | undefined,
  dataSetsHaveTitle: boolean
) {
  return dataSetsHaveTitle && !!numberOfDataPoints && numberOfLabels >= numberOfDataPoints;
}

export function getDefinedAxis(definition: Partial<ChartDefinition<string | Range>>): {
  useLeftAxis: boolean;
  useRightAxis: boolean;
} {
  let useLeftAxis = false,
    useRightAxis = false;
  if ("horizontal" in definition && definition.horizontal) {
    return { useLeftAxis: true, useRightAxis: false };
  }
  const dataSetStyles = "dataSetStyles" in definition ? definition.dataSetStyles ?? {} : {};
  for (const design of Object.values(dataSetStyles)) {
    if (design?.yAxisId === "y1") {
      useRightAxis = true;
    } else {
      useLeftAxis = true;
    }
  }
  useLeftAxis ||= !useRightAxis;
  return { useLeftAxis, useRightAxis };
}

export function formatChartDatasetValue(
  axisFormats: ChartAxisFormats,
  locale: Locale,
  humanizeNumbers: boolean = false
) {
  return (value: any, axisId: string) => {
    const format = axisFormats?.[axisId];
    return formatTickValue({ format, locale }, humanizeNumbers)(value);
  };
}

export function formatTickValue(localeFormat: LocaleFormat, humanizeNumbers: boolean = false) {
  return (value: any) => {
    value = Number(value);
    if (isNaN(value)) {
      return value;
    }
    const { locale, format } = localeFormat;
    const formattedValue = humanizeNumbers
      ? humanizeNumber({ value, format }, locale)
      : formatValue(value, {
          locale,
          format: !format && Math.abs(value) >= 1000 ? "#,##" : format,
        });
    return truncateLabel(formattedValue);
  };
}

export const CHART_AXIS_CHOICES = [
  { value: "left", label: _t("Left") },
  { value: "right", label: _t("Right") },
];

export function getPieColors(colors: ColorGenerator, dataSetsValues: DatasetValues[]): Color[] {
  const pieColors: Color[] = [];
  const maxLength = largeMax(dataSetsValues.map((ds) => ds.data.length));
  for (let i = 0; i <= maxLength; i++) {
    pieColors.push(colors.next());
  }

  return pieColors;
}

export function truncateLabel(label: string | undefined, maxLen: number = MAX_CHAR_LABEL): string {
  if (!label) {
    return "";
  }
  if (label.length > maxLen) {
    return label.substring(0, maxLen) + "…";
  }
  return label;
}

export function isTrendLineAxis(axisID: string) {
  return axisID === TREND_LINE_XAXIS_ID || axisID === MOVING_AVERAGE_TREND_LINE_XAXIS_ID;
}

export function getChartBackgroundColor(
  { background }: { background?: Color },
  colorThemeName: ColorThemeName
): Color {
  if (!background) {
    return COLOR_THEMES[colorThemeName].chartBackgroundColor;
  }
  return background;
}

// Only used to derive a Range when the formula is nothing but a bare reference (e.g. "=A1" or "=A1:B2")
export function getFormulaRangeXc(formula: string | undefined): string | undefined {
  if (!formula || !isFormula(formula)) {
    return undefined;
  }
  const content = formula.slice(1);
  return rangeReference.test(content) ? content : undefined;
}

/**
 * Evaluate a single-value chart formula (scorecard key value, gauge metric...).
 * If the formula is a bare reference, also return the referenced range.
 */
export function getSingleValueFormulaData(
  value: string | undefined,
  getters: EvaluationGetters,
  sheetId: UID
): { scalar: FunctionResultObject | undefined; range: Range | undefined } {
  if (!value) {
    return { scalar: undefined, range: undefined };
  }
  if (!isFormula(value)) {
    return { scalar: { value }, range: undefined };
  }
  const result = getters.evaluateFormulaResult(sheetId, value);
  let scalar = isMultipleElementMatrix(result) ? result[0][0] : toScalar(result);
  let range: Range | undefined = undefined;
  const xc = getFormulaRangeXc(value);
  if (xc) {
    range = createValidRange(getters, sheetId, xc);
    if (range) {
      const cell = getters.getEvaluatedCell({
        sheetId: range.sheetId,
        col: range.zone.left,
        row: range.zone.top,
      });
      if (cell.type === CellValueType.empty) {
        scalar = undefined;
      }
    }
  }
  return { scalar, range };
}

export function sumFinite(values: number[]): number {
  return values.reduce((sum, value) => (Number.isFinite(value) ? sum + value : sum), 0);
}

export function toPercentages(values: number[], total = sumFinite(values)): number[] | undefined {
  if (!total || !Number.isFinite(total)) {
    return undefined;
  }
  return values.map((value) => (value / total) * 100);
}

export function formatValueWithPercentage(
  formattedValue: string | undefined,
  percentage: number | undefined,
  locale: Locale,
  parentheses?: boolean
): string | undefined {
  let formattedPercentage =
    percentage !== undefined && !isNaN(percentage)
      ? formatValue(percentage / 100, { format: "0.00%", locale })
      : undefined;
  if ((parentheses || formattedValue) && formattedPercentage) {
    formattedPercentage = `(${formattedPercentage})`;
  }
  if (formattedValue && formattedPercentage) {
    return `${formattedValue} ${formattedPercentage}`;
  }
  return formattedValue || formattedPercentage;
}
