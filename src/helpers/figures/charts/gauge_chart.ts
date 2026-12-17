import { ColorThemeName, EvaluationGetters } from "../../..";
import {
  DEFAULT_GAUGE_LOWER_COLOR,
  DEFAULT_GAUGE_MIDDLE_COLOR,
  DEFAULT_GAUGE_UPPER_COLOR,
} from "../../../constants";
import { CompiledFormula } from "../../../formulas/compiler";
import { isMultipleElementMatrix, toScalar } from "../../../functions/helper_matrices";
import { tryToNumber } from "../../../functions/helpers";
import { BasePlugin } from "../../../plugins/base_plugin";
import { ChartTypeBuilder } from "../../../registries/chart_registry";
import {
  GaugeChartDefinition,
  GaugeChartRuntime,
  GaugeInflectionValue,
  SectionRule,
  SectionThreshold,
} from "../../../types/chart/gauge_chart";
import { CommandResult } from "../../../types/commands";
import { CellErrorType } from "../../../types/errors";
import { Format } from "../../../types/format";
import { Color, UID, Validation } from "../../../types/misc";
import { Range } from "../../../types/range";
import { formatOrHumanizeValue, formatValue, humanizeNumber } from "../../format/format";
import { clip, isFormula } from "../../misc";
import { AbstractChart } from "./abstract_chart";
import { getFormulaRangeXc, getSingleValueFormulaData } from "./chart_common";

type RangeLimitsValidation = (rangeLimit: string, rangeLimitName: string) => CommandResult;
type InflectionPointValueValidation = (
  inflectionPointValue: string,
  inflectionPointName: string
) => CommandResult;

function checkRangeLimits(
  check: RangeLimitsValidation,
  batchValidations: BasePlugin["batchValidations"]
): Validation<GaugeChartDefinition> {
  return batchValidations(
    (definition) => {
      if (definition.sectionRule) {
        return check(definition.sectionRule.rangeMin, "rangeMin");
      }
      return CommandResult.Success;
    },
    (definition) => {
      if (definition.sectionRule) {
        return check(definition.sectionRule.rangeMax, "rangeMax");
      }
      return CommandResult.Success;
    }
  );
}

function checkInflectionPointsValue(
  check: InflectionPointValueValidation,
  batchValidations: BasePlugin["batchValidations"]
): Validation<GaugeChartDefinition> {
  return batchValidations(
    (definition) => {
      if (definition.sectionRule) {
        return check(
          definition.sectionRule.lowerInflectionPoint.value,
          "lowerInflectionPointValue"
        );
      }
      return CommandResult.Success;
    },
    (definition) => {
      if (definition.sectionRule) {
        return check(
          definition.sectionRule.upperInflectionPoint.value,
          "upperInflectionPointValue"
        );
      }
      return CommandResult.Success;
    }
  );
}

function checkEmpty(value: string, valueName: string) {
  if (value === "") {
    switch (valueName) {
      case "rangeMin":
        return CommandResult.EmptyGaugeRangeMin;
      case "rangeMax":
        return CommandResult.EmptyGaugeRangeMax;
    }
  }
  return CommandResult.Success;
}

function checkValueIsNumberOrFormula(value: string, valueName: string) {
  if (value.startsWith("=")) {
    return CommandResult.Success;
  }
  if (isNaN(value as any)) {
    switch (valueName) {
      case "rangeMin":
        return CommandResult.GaugeRangeMinNaN;
      case "rangeMax":
        return CommandResult.GaugeRangeMaxNaN;
      case "lowerInflectionPointValue":
        return CommandResult.GaugeLowerInflectionPointNaN;
      case "upperInflectionPointValue":
        return CommandResult.GaugeUpperInflectionPointNaN;
    }
  }
  return CommandResult.Success;
}

export const GaugeChart: ChartTypeBuilder<"gauge"> = {
  sequence: 50,
  allowedDefinitionKeys: [...AbstractChart.commonKeys, "metric", "sectionRule"],

  fromStrDefinition: (definition) => definition,

  toStrDefinition: (definition) => definition,

  validateDefinition(validator, definition) {
    return validator.checkValidations(
      definition,
      validator.chainValidations(
        checkRangeLimits(checkEmpty, validator.batchValidations),
        checkRangeLimits(checkValueIsNumberOrFormula, validator.batchValidations)
      ),
      validator.chainValidations(
        checkInflectionPointsValue(checkValueIsNumberOrFormula, validator.batchValidations)
      )
    );
  },

  transformDefinition(definition, chartSheetId, { adaptFormulaString }) {
    const adaptFormula = (formula: string) => adaptFormulaString(chartSheetId, formula);
    const sectionRule = adaptSectionRuleFormulas(definition.sectionRule, adaptFormula);
    return {
      ...definition,
      metric: definition.metric ? adaptFormula(definition.metric) : definition.metric,
      sectionRule,
    };
  },

  getDefinitionFromContextCreation(context, dataSourceBuilder) {
    const dataRange =
      context.dataSource?.type === "range"
        ? context.dataSource?.dataSets?.[0]?.dataRange
        : undefined;
    // We should update the metric if one of these conditions is true:
    // 1. The metric formula is undefined (i.e. the chart was created from another chart)
    // 2. The metric formula is a bare reference (e.g. "=A1" or "=A1:B2")
    const shouldUpdateMetric =
      context.gaugeMetricFormula === undefined || getFormulaRangeXc(context.gaugeMetricFormula);
    const metric = shouldUpdateMetric && dataRange ? `=${dataRange}` : context.gaugeMetricFormula;
    return {
      background: context.background,
      title: context.title || { text: "" },
      type: "gauge",
      metric,
      sectionRule: context.sectionRule ?? {
        colors: {
          lowerColor: DEFAULT_GAUGE_LOWER_COLOR,
          middleColor: DEFAULT_GAUGE_MIDDLE_COLOR,
          upperColor: DEFAULT_GAUGE_UPPER_COLOR,
        },
        rangeMin: "0",
        rangeMax: "100",
        lowerInflectionPoint: {
          type: "percentage",
          value: "15",
          operator: "<=",
        },
        upperInflectionPoint: {
          type: "percentage",
          value: "40",
          operator: "<=",
        },
      },
      humanize: context.humanize,
      annotationText: context.annotationText,
      annotationLink: context.annotationLink,
    };
  },

  duplicateInDuplicatedSheet(definition, sheetIdFrom, sheetIdTo, coreGetters) {
    const adaptFormula = (formula: string) =>
      coreGetters.copyFormulaStringForSheet(sheetIdFrom, sheetIdTo, formula, "moveReference");
    const sectionRule = adaptSectionRuleFormulas(definition.sectionRule, adaptFormula);
    return {
      ...definition,
      metric: definition.metric ? adaptFormula(definition.metric) : definition.metric,
      sectionRule,
    };
  },

  copyInSheetId(definition, sheetIdFrom, sheetIdTo, coreGetters) {
    const adaptFormula = (formula: string) =>
      coreGetters.copyFormulaStringForSheet(sheetIdFrom, sheetIdTo, formula, "keepSameReference");

    const sectionRule = adaptSectionRuleFormulas(definition.sectionRule, adaptFormula);
    return {
      ...definition,
      metric: definition.metric ? adaptFormula(definition.metric) : definition.metric,
      sectionRule,
    };
  },

  getDefinitionForExcel: () => undefined,

  getContextCreation(definition) {
    const metricXc = getFormulaRangeXc(definition.metric);
    return {
      ...definition,
      dataSource: {
        type: "range",
        dataSets: metricXc ? [{ dataRange: metricXc, dataSetId: "1" }] : [],
      },
      gaugeMetricFormula: definition.metric,
    };
  },

  updateRanges(definition, adapterFunctions, sheetId) {
    const adaptFormula = (formula: string) => adapterFunctions.adaptFormulaString(sheetId, formula);
    const metric = definition.metric ? adaptFormula(definition.metric) : definition.metric;
    const sectionRule = adaptSectionRuleFormulas(definition.sectionRule, adaptFormula);
    return { ...definition, metric, sectionRule };
  },

  getFormulas(getters, sheetId, definition): CompiledFormula[] {
    const formulas = [
      definition.sectionRule.rangeMin,
      definition.sectionRule.rangeMax,
      definition.sectionRule.lowerInflectionPoint.value,
      definition.sectionRule.upperInflectionPoint.value,
    ];
    if (definition.metric) {
      formulas.push(definition.metric);
    }
    return formulas
      .filter((value) => value.startsWith("="))
      .map((formula) => CompiledFormula.Compile(formula, sheetId, getters));
  },

  getRuntime(
    getters,
    definition,
    dataSource,
    sheetId,
    eventHandlers,
    colorThemeName: ColorThemeName
  ): GaugeChartRuntime {
    const locale = getters.getLocale();
    const chartColors = definition.sectionRule.colors;

    let gaugeValue: number | undefined = undefined;
    let format: Format | undefined = undefined;

    const { scalar: metric, range: metricRange } = getSingleValueFormulaData(
      definition.metric,
      getters,
      sheetId
    );
    // A literal (non-formula) metric is a plain string, e.g. "42"
    const metricValue =
      definition.metric && !isFormula(definition.metric)
        ? tryToNumber(metric?.value, locale)
        : metric?.value;
    if (typeof metricValue === "number") {
      gaugeValue = metricValue;
      format = metric?.format;
    }

    let minValue = getFormulaNumberValue(sheetId, definition.sectionRule.rangeMin, getters);
    let maxValue = getFormulaNumberValue(sheetId, definition.sectionRule.rangeMax, getters);
    if (minValue === undefined || maxValue === undefined) {
      return getInvalidGaugeRuntime(definition, metricRange, getters, colorThemeName);
    }
    if (maxValue < minValue) {
      [minValue, maxValue] = [maxValue, minValue];
    }

    const lowerPoint = definition.sectionRule.lowerInflectionPoint;
    const upperPoint = definition.sectionRule.upperInflectionPoint;
    const lowerPointValue = getSectionThresholdValue(
      sheetId,
      definition.sectionRule.lowerInflectionPoint,
      minValue,
      maxValue,
      getters
    );
    const upperPointValue = getSectionThresholdValue(
      sheetId,
      definition.sectionRule.upperInflectionPoint,
      minValue,
      maxValue,
      getters
    );

    const inflectionValues: GaugeInflectionValue[] = [];
    const colors: Color[] = [];
    const humanize = definition.humanize;
    const title = definition.title;

    if (lowerPointValue !== undefined) {
      inflectionValues.push({
        value: lowerPointValue,
        label: formatOrHumanizeValue(lowerPointValue, format, locale, humanize),
        operator: lowerPoint.operator,
      });
      colors.push(chartColors.lowerColor);
    }

    if (upperPointValue !== undefined && upperPointValue !== lowerPointValue) {
      inflectionValues.push({
        value: upperPointValue,
        label: formatOrHumanizeValue(upperPointValue, format, locale, humanize),
        operator: upperPoint.operator,
      });
      colors.push(chartColors.middleColor);
    }

    if (
      upperPointValue !== undefined &&
      lowerPointValue !== undefined &&
      lowerPointValue > upperPointValue
    ) {
      inflectionValues.reverse();
      colors.reverse();
    }

    colors.push(chartColors.upperColor);

    return {
      background: getters.getStyleOfSingleCellChart(
        definition.background,
        metricRange,
        colorThemeName
      ).background,
      title: {
        ...title,
        text: title.text ? getters.dynamicTranslate(title.text) : "",
      },
      minValue: {
        value: minValue,
        label: formatOrHumanizeValue(minValue, format, locale, humanize),
      },
      maxValue: {
        value: maxValue,
        label: formatOrHumanizeValue(maxValue, format, locale, humanize),
      },
      gaugeValue:
        gaugeValue !== undefined
          ? {
              value: gaugeValue,
              label: humanize
                ? humanizeNumber({ value: gaugeValue, format }, locale)
                : formatValue(gaugeValue, { format, locale }),
            }
          : undefined,
      inflectionValues,
      colors,
    };
  },
};

function getSectionThresholdValue(
  sheetId: UID,
  threshold: SectionThreshold,
  minValue: number,
  maxValue: number,
  getters: EvaluationGetters
): number | undefined {
  const numberValue = getFormulaNumberValue(sheetId, threshold.value, getters);
  if (numberValue === undefined) {
    return undefined;
  }
  const value =
    threshold.type === "number"
      ? numberValue
      : minValue + ((maxValue - minValue) * numberValue) / 100;
  return clip(value, minValue, maxValue);
}

function getFormulaNumberValue(sheetId: UID, formula: string, getters: EvaluationGetters) {
  const value = getters.evaluateFormula(sheetId, formula);
  return isMultipleElementMatrix(value)
    ? undefined
    : tryToNumber(toScalar(value), getters.getLocale());
}

function getInvalidGaugeRuntime(
  definition: GaugeChartDefinition,
  metricRange: Range | undefined,
  getters: EvaluationGetters,
  colorThemeName: ColorThemeName
): GaugeChartRuntime {
  return {
    background: getters.getStyleOfSingleCellChart(
      definition.background,
      metricRange,
      colorThemeName
    ).background,
    title: definition.title ?? { text: "" },
    minValue: { value: 0, label: "" },
    maxValue: { value: 100, label: "" },
    gaugeValue: { value: 0, label: CellErrorType.GenericError },
    inflectionValues: [],
    colors: [],
  };
}

function adaptSectionRuleFormulas(
  sectionRule: SectionRule,
  adaptCallback: (formula: string) => string
) {
  return {
    ...sectionRule,
    rangeMin: adaptCallback(sectionRule.rangeMin),
    rangeMax: adaptCallback(sectionRule.rangeMax),
    lowerInflectionPoint: {
      ...sectionRule.lowerInflectionPoint,
      value: adaptCallback(sectionRule.lowerInflectionPoint.value),
    },
    upperInflectionPoint: {
      ...sectionRule.upperInflectionPoint,
      value: adaptCallback(sectionRule.upperInflectionPoint.value),
    },
  };
}
