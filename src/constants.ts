import { ExtendedColumnType } from "./helpers/data_statistics/data_analysis";
import { filterUnusableFonts } from "./helpers/font";
import { ChartColorScale, ChartStyle } from "./types/chart/chart";
import { Currency } from "./types/currency";
import { BorderDescr, Color, Font, FontDescriptor, Style } from "./types/misc";

export const CANVAS_SHIFT = 0.5;

// Colors
export const HIGHLIGHT_COLOR = "#017E84";
export const HIGHLIGHT_IN_SELECTION_COLOR = "#FFEB3B9A";
export const SELECTION_BORDER_COLOR = "#3266ca";
export const DEFAULT_COLOR_SCALE_MIDPOINT_COLOR = 0xb6d7a8;
export const LINK_COLOR = HIGHLIGHT_COLOR;
export const FILTERS_COLOR = "#188038";
export const FROZEN_PANE_HEADER_BORDER_COLOR = "#BCBCBC";
export const FROZEN_PANE_BORDER_COLOR = "#DADFE8";
export const COMPOSER_ASSISTANT_COLOR = "light-dark(#9B359B, #B972A6)";
export const COLOR_TRANSPARENT = "#00000000";
export const TABLE_HOVER_BACKGROUND_COLOR = "#017E8414";

export const DEFAULT_CHART_BACKGROUND_COLOR = "#FFFFFF";
export const CHART_WATERFALL_POSITIVE_COLOR = "#4EA7F2";
export const CHART_WATERFALL_NEGATIVE_COLOR = "#EA6175";
export const CHART_WATERFALL_SUBTOTAL_COLOR = "#AAAAAA";

export const MIN_BUBBLE_RADIUS = 10;
export const DEFAULT_BUBBLE_RADIUS = 2;
export const MAX_BUBBLE_RADIUS = 30;

export const GRAY_900 = "#111827";
export const GRAY_400 = "#ced4da";
export const GRAY_300 = "#D8DADD";
export const GRAY_200 = "#E7E9ED";
export const TEXT_BODY = "#374151";
export const TEXT_BODY_MUTED = TEXT_BODY + "C2";
export const ACTION_COLOR = HIGHLIGHT_COLOR;

export const CHART_PADDING = 20;
export const CHART_PADDING_BOTTOM = 10;
export const CHART_PADDING_TOP = 15;
export const CHART_TITLE_FONT_SIZE = 16;
export const CHART_AXIS_TITLE_FONT_SIZE = 12;
export const MASTER_CHART_HEIGHT = 60;
export const CHART_COLORSCALE_WIDTH = 70;

export const DEFAULT_CHART_COLOR_SCALE: ChartColorScale = {
  minColor: "#FFF5EB",
  midColor: "#FD8D3C",
  maxColor: "#7F2704",
};

export const SCORECARD_CHART_TITLE_FONT_SIZE = 14;

export const PIVOT_TOKEN_COLOR = "#F28C28";

// Color picker defaults as upper case HEX to match `toHex`helper
export const COLOR_PICKER_DEFAULTS: Color[] = [
  "#000000",
  "#434343",
  "#666666",
  "#999999",
  "#B7B7B7",
  "#CCCCCC",
  "#D9D9D9",
  "#EFEFEF",
  "#F3F3F3",
  "#FFFFFF",
  "#980000",
  "#FF0000",
  "#FF9900",
  "#FFFF00",
  "#00FF00",
  "#00FFFF",
  "#4A86E8",
  "#0000FF",
  "#9900FF",
  "#FF00FF",
  "#E6B8AF",
  "#F4CCCC",
  "#FCE5CD",
  "#FFF2CC",
  "#D9EAD3",
  "#D0E0E3",
  "#C9DAF8",
  "#CFE2F3",
  "#D9D2E9",
  "#EAD1DC",
  "#DD7E6B",
  "#EA9999",
  "#F9CB9C",
  "#FFE599",
  "#B6D7A8",
  "#A2C4C9",
  "#A4C2F4",
  "#9FC5E8",
  "#B4A7D6",
  "#D5A6BD",
  "#CC4125",
  "#E06666",
  "#F6B26B",
  "#FFD966",
  "#93C47D",
  "#76A5AF",
  "#6D9EEB",
  "#6FA8DC",
  "#8E7CC3",
  "#C27BA0",
  "#A61C00",
  "#CC0000",
  "#E69138",
  "#F1C232",
  "#6AA84F",
  "#45818E",
  "#3C78D8",
  "#3D85C6",
  "#674EA7",
  "#A64D79",
  "#85200C",
  "#990000",
  "#B45F06",
  "#BF9000",
  "#38761D",
  "#134F5C",
  "#1155CC",
  "#0B5394",
  "#351C75",
  "#741B47",
  "#5B0F00",
  "#660000",
  "#783F04",
  "#7F6000",
  "#274E13",
  "#0C343D",
  "#1C4587",
  "#073763",
  "#20124D",
  "#4C1130",
];

// Dimensions
export const MIN_ROW_HEIGHT = 10;
export const MIN_COL_WIDTH = 5;
export const MAX_HEADER_SIZE = 2000;
export const HEADER_HEIGHT = 26;
export const HEADER_WIDTH = 48;
export const DESKTOP_TOPBAR_TOOLBAR_HEIGHT = 34;
export const DESKTOP_BOTTOMBAR_HEIGHT = 36;
export const DEFAULT_CELL_WIDTH = 96;
export const DEFAULT_CELL_HEIGHT = 23;
export const SCROLLBAR_WIDTH = 15;
export const AUTOFILL_EDGE_LENGTH = 8;
export const ICON_EDGE_LENGTH = 18;
export const MIN_CF_ICON_MARGIN = 4;
export const MIN_CELL_TEXT_MARGIN = 4;
export const PADDING_AUTORESIZE_VERTICAL = 3;
export const PADDING_AUTORESIZE_HORIZONTAL = MIN_CELL_TEXT_MARGIN;
export const GROUP_LAYER_WIDTH = 21;
export const GRID_ICON_MARGIN = 2;
export const GRID_ICON_EDGE_LENGTH = 17;
export const GRID_ICON_BORDER_RADIUS = 2;
export const FOOTER_HEIGHT = 2 * DEFAULT_CELL_HEIGHT;
export const DATA_VALIDATION_CHIP_MARGIN = 5;

// 768px is a common breakpoint for small screens
// Typically inside Odoo, it is the threshold for switching to mobile view
export const MOBILE_WIDTH_BREAKPOINT = 768;

// A wheel gesture ends after this idle time or a pointer move. Long enough to cover the
// ~200-300ms pause between two wheel rolls, short enough for the hover to follow quickly.
export const WHEEL_GESTURE_TIMEOUT = 350; // in milliseconds
export const WHEEL_GESTURE_MOVE_THRESHOLD = 10; // in pixels

// Menus
export const MENU_WIDTH = 250;
export const MENU_VERTICAL_PADDING = 6;
export const DESKTOP_MENU_ITEM_HEIGHT = 26;
export const MENU_SEPARATOR_BORDER_WIDTH = 1;
export const MENU_SEPARATOR_PADDING = 5;
export const MENU_SEPARATOR_HEIGHT = MENU_SEPARATOR_BORDER_WIDTH + 2 * MENU_SEPARATOR_PADDING;

// Zoom
export const ZOOM_VALUES = [50, 75, 100, 125, 150, 200];
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;
export const DEFAULT_ZOOM = 1;

// Style
export const DEFAULT_STYLE = {
  align: "default",
  verticalAlign: "bottom",
  wrapping: "overflow",
  bold: false,
  italic: false,
  strikethrough: false,
  underline: false,
  fontSize: 10,
  fillColor: "",
  textColor: "",
  rotation: 0,
  hideGridLines: false,
  font: "",
} satisfies Required<Style>;

export const ROTATION_EPSILON = 0.001;
export const DEFAULT_NUMBER_STYLE = { ...DEFAULT_STYLE, align: "right" } satisfies Required<Style>;

export const DEFAULT_VERTICAL_ALIGN = DEFAULT_STYLE.verticalAlign;
export const DEFAULT_WRAPPING_MODE = DEFAULT_STYLE.wrapping;

export const DEFAULT_TEXT_HIGHLIGHT_PERCENT = 0.25;

// Fonts
export const DEFAULT_FONT_WEIGHT = 400;
export const DEFAULT_FONT_SIZE = DEFAULT_STYLE.fontSize;
export const HEADER_FONT_SIZE = 11;
export const POSSIBLE_FONTS = [
  { name: "Roboto", description: "sans-serif" },
  { name: "Arial", description: "sans-serif" },
  { name: "Liberation Sans", description: "sans-serif" },
  { name: "Verdana", description: "sans-serif" },
  { name: "Tahoma", description: "sans-serif" },
  { name: "Helvetica", description: "sans-serif" },
  { name: "Trebuchet MS", description: "sans-serif" },
  { name: "Courier New", description: "monospace" },
] as const;

export const USABLE_FONTS: FontDescriptor[] = filterUnusableFonts(POSSIBLE_FONTS);
export const DEFAULT_FONT: Font =
  USABLE_FONTS.length && USABLE_FONTS[0] ? USABLE_FONTS[0].name : "Roboto";

// Borders
export const DEFAULT_BORDER_DESC: BorderDescr = { style: "thin", color: "#000000" };
export const DEFAULT_FILTER_BORDER_DESC: BorderDescr = { style: "thin", color: FILTERS_COLOR };

// Max Number of history steps kept in memory
export const MAX_HISTORY_STEPS = 99;

// Id of the first revision
export const DEFAULT_REVISION_ID = "START_REVISION";

// Figure
export const DEFAULT_FIGURE_HEIGHT = 335;
export const DEFAULT_FIGURE_WIDTH = 536;
export const DEFAULT_SCORECARD_HEIGHT = 101;
export const DEFAULT_SCORECARD_WIDTH = 213;
export const FIGURE_BORDER_WIDTH = 1;
export const ACTIVE_BORDER_WIDTH = 2;

// Chart
export const MAX_CHAR_LABEL = 20;
export const FIGURE_ID_SPLITTER = "??";

export const DEFAULT_GAUGE_LOWER_COLOR = "#EA6175";
export const DEFAULT_GAUGE_MIDDLE_COLOR = "#FFD86D";
export const DEFAULT_GAUGE_UPPER_COLOR = "#43C5B1";

export const DEFAULT_SCORECARD_BASELINE_MODE = "difference";
export const DEFAULT_SCORECARD_BASELINE_COLOR_UP = "#43C5B1";
export const DEFAULT_SCORECARD_BASELINE_COLOR_DOWN = "#EA6175";
export const DEFAULT_SCORECARD_KEY_VALUE_FONT_SIZE = 32;
export const DEFAULT_SCORECARD_BASELINE_FONT_SIZE = 16;

export const LINE_FILL_TRANSPARENCY = 0.4;
export const LINE_DATA_POINT_RADIUS = 3;
export const DEFAULT_WINDOW_SIZE = 2;

// Maximum number of data points rendered by Chart.js in lightweight previews (drag preview,
// chart suggestions), sampled down from the full dataset for performance.
export const MAX_CHART_PREVIEW_DATA_POINTS = 20;

// session
export const MESSAGE_VERSION = 1;

// Sheets
export const FORBIDDEN_SHEETNAME_CHARS = ["'", "*", "?", "/", "\\", "[", "]"] as const;
export const FORBIDDEN_SHEETNAME_CHARS_IN_EXCEL_REGEX = /'|\*|\?|\/|\\|\[|\]/;

// Cells
export const FORMULA_REF_IDENTIFIER = "|";
export const LOADING = "Loading...";

let DEFAULT_SHEETVIEW_SIZE = 0;

/**
 * The viewport dimensions are usually set by one of the components
 * (i.e. when grid component is mounted) to properly reflect its state in the DOM.
 * In the absence of a component (standalone model), is it mandatory to set reasonable default values
 * to ensure the correct operation.
 */
export function getDefaultSheetViewSize() {
  return DEFAULT_SHEETVIEW_SIZE;
}

export function setDefaultSheetViewSize(size: number) {
  DEFAULT_SHEETVIEW_SIZE = size;
}

export const MAXIMAL_FREEZABLE_RATIO = 0.85;

export const NEWLINE = "\n";
export const FONT_SIZES: number[] = [6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 36];

// Pivot
export const PIVOT_STATIC_TABLE_CONFIG = {
  hasFilters: false,
  totalRow: false,
  firstColumn: true,
  lastColumn: false,
  numberOfHeaders: 1,
  bandedRows: true,
  bandedColumns: false,
  styleId: "TableStyleMedium5",
  automaticAutofill: false,
};
export const PIVOT_INSERT_TABLE_STYLE_ID = "PivotTableStyleMedium12";
export const PIVOT_INDENT = 15;
export const PIVOT_COLLAPSE_ICON_SIZE = 12;
export const PIVOT_MAX_NUMBER_OF_CELLS = 5e5;

export const DEFAULT_CURRENCY: Currency = {
  symbol: "$",
  position: "before",
  decimalPlaces: 2,
  code: "",
  name: "Dollar",
};

export const DEFAULT_CAROUSEL_TITLE_STYLE = {
  fontSize: 18,
  color: TEXT_BODY,
} satisfies ChartStyle;

export const CAROUSEL_LAYOUT = {
  paddingX: 24,
  paddingY: 8,
  headerPaddingTop: 4,
  separatorWidth: 1,
  headerLineHeight: 1.5,
  minHeaderHeight: 25,
} as const;

export const DEFAULT_TOKEN_COLOR: Color = "light-dark(#000000, #ffffff)";
const functionColor = DEFAULT_TOKEN_COLOR;
const operatorColor = "#3da4ab";

export const tokenColors = {
  OPERATOR: operatorColor,
  NUMBER: "#02c39a",
  STRING: "#00a82d",
  FUNCTION: functionColor,
  DEBUGGER: operatorColor,
  LEFT_PAREN: functionColor,
  RIGHT_PAREN: functionColor,
  ARG_SEPARATOR: functionColor,
  ORPHAN_RIGHT_PAREN: "#ff0000",
} as const;

export const DRAG_THRESHOLD = 5; // in pixels, to avoid unwanted drag when clicking

export const PRINT_DPR = 3;

// Data analysis
export const NUMBER_OR_PERCENTAGE: readonly ExtendedColumnType[] = ["number", "percentage"];
export const CATEGORICAL_OR_BOOLEAN: readonly ExtendedColumnType[] = ["categorical", "boolean"];
