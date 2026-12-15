import { ChartDefinition, ChartRangeDataSource } from "./chart";

export interface Suggestion<T> {
  description: string;
  /** Defaults to always-applicable. */
  isApplicable?: (ctx: T) => boolean;
  build: (ctx: T) => ChartDefinition;
}

// ---------------------------------------------------------------------------
//  One column
// ---------------------------------------------------------------------------
export interface SingleNumberContext {
  title: string;
  source: ChartRangeDataSource<string>;
  rowCount: number;
  firstCellXC: string;
  lastCellXC: string;
  prevCellXC?: string;
}

export interface SinglePercentageContext {
  title: string;
  source: ChartRangeDataSource<string>;
  rowCount: number;
  firstCellXC: string;
  lastCellXC: string;
  prevCellXC?: string;
  isAboveOne: boolean;
}

export interface SingleDateContext {
  title: string;
  lastCellXC: string;
  rowCount: number;
  source: ChartRangeDataSource<string>;
}

export interface SingleCategoricalContext {
  title: string;
  source: ChartRangeDataSource<string>;
  range: string;
}

export interface SingleLabelContext {
  title: string;
  lastCellXC: string;
  rowCount: number;
}

// ---------------------------------------------------------------------------
//  Two columns
// ---------------------------------------------------------------------------
export interface CategoricalVsNumberContext {
  title: string;
  source: ChartRangeDataSource<string>;
  treemapSource: ChartRangeDataSource<string>;
}

export interface DateVsNumberOrPercentageContext {
  title: string;
  source: ChartRangeDataSource<string>;
  isPercentage: boolean;
}

export interface DateVsLabelContext {
  title: string;
  source: ChartRangeDataSource<string>;
}

export interface NumberVsNumberOrPercentageContext {
  title: string;
  source2: ChartRangeDataSource<string>;
  sourceBoth: ChartRangeDataSource<string>;
  rowCount1: number;
  rowCount2: number;
  lastCellXC: string;
  prevCellXC?: string;
}

export interface CategoricalVsPercentageContext {
  title: string;
  source: ChartRangeDataSource<string>;
  rowCount: number;
}

export interface LabelVsNumberContext {
  title: string;
  source: ChartRangeDataSource<string>;
  rowCount: number;
  lastCellXC: string;
  prevCellXC?: string;
}

// ---------------------------------------------------------------------------
//  Three or more columns
// ---------------------------------------------------------------------------
export interface CategoricalVsMultipleNumbersContext {
  title: string;
  source: ChartRangeDataSource<string>;
  rowCount: number;
}

export interface DateVsMultipleNumbersContext {
  title: string;
  source: ChartRangeDataSource<string>;
}

export interface MultipleCategoricalsVsNumberContext {
  categoryCount: number;
  title: string;
  hierarchySource: ChartRangeDataSource<string>;
  barSource: ChartRangeDataSource<string>;
}

export interface CategoricalDateNumberContext {
  title: string;
  sourceByDate: ChartRangeDataSource<string>;
  sourceByCat: ChartRangeDataSource<string>;
}

export interface LabelVsMultipleNumbersContext {
  title: string;
  source: ChartRangeDataSource<string>;
  rowCount: number;
  numColsCount: number;
  /** Always defined: this rule only fires with >= 2 numeric columns (open-ended shape, min 3 total). */
  scatterSource: ChartRangeDataSource<string>;
  /** Only defined when numColsCount === 3 (Bubble Chart's isApplicable guards its use). */
  bubble?: {
    xRange: string;
    yRanges: string[];
    sizeRange: string;
    labelRange: string;
    headerInZone: boolean;
  };
}

export interface CategoricalTwoNumbersContext {
  title: string;
  sourceBoth: ChartRangeDataSource<string>;
  isPyramid: boolean;
}

export interface ManyNumbersContext {
  title: string;
  source: ChartRangeDataSource<string>;
  colsLength: number;
  rowCount: number;
  lastCellXC: string;
  firstCellXC: string;
  secondCellXC: string;
}
