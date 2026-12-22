import "./dom_mock"; // for node.js environment

import { createAction, createActions } from "./actions/action";
import { transformRangeData } from "./collaborative/ot/ot_helpers";
import { ComposerFocusStore } from "./components/composer/composer_focus_store";
import { ChartJsComponent } from "./components/figures/chart/chartJs/chartjs";
import { ScorecardChart } from "./components/figures/chart/scorecard/chart_scorecard";
import { FigureComponent } from "./components/figures/figure/figure";
import { ChartFigure } from "./components/figures/figure_chart/figure_chart";
import { Grid } from "./components/grid/grid";
import { GridOverlay } from "./components/grid_overlay/grid_overlay";
import { useDragAndDropListItems } from "./components/helpers/drag_and_drop_dom_items_hook";
import { useHighlights, useHighlightsOnHover } from "./components/helpers/highlight_hook";
import { MenuPopover } from "./components/menu_popover/menu_popover";
import { Popover } from "./components/popover/popover";
import { SelectionInput } from "./components/selection_input/selection_input";
import { SelectionInputPlugin } from "./components/selection_input/selection_input_plugin";
import { BarConfigPanel } from "./components/side_panel/chart/bar_chart/bar_chart_config_panel";
import { ChartTitle } from "./components/side_panel/chart/building_blocks/chart_title/chart_title";
import { ChartDataSeries } from "./components/side_panel/chart/building_blocks/data_series/data_series";
import { ChartErrorSection } from "./components/side_panel/chart/building_blocks/error_section/error_section";
import { GenericChartConfigPanel } from "./components/side_panel/chart/building_blocks/generic_side_panel/config_panel";
import { ChartLabelRange } from "./components/side_panel/chart/building_blocks/label_range/label_range";
import { chartSidePanelComponentRegistry } from "./components/side_panel/chart/chart_side_panel_registry";
import { ChartTypePicker } from "./components/side_panel/chart/chart_type_picker/chart_type_picker";
import { ChartWithAxisDesignPanel } from "./components/side_panel/chart/chart_with_axis/design_panel";
import { GaugeChartConfigPanel } from "./components/side_panel/chart/gauge_chart_panel/gauge_chart_config_panel";
import { GaugeChartDesignPanel } from "./components/side_panel/chart/gauge_chart_panel/gauge_chart_design_panel";
import { LineConfigPanel } from "./components/side_panel/chart/line_chart/line_chart_config_panel";
import { ChartPanel } from "./components/side_panel/chart/main_chart_panel/main_chart_panel";
import { PieChartDesignPanel } from "./components/side_panel/chart/pie_chart/pie_chart_design_panel";
import { ScorecardChartConfigPanel } from "./components/side_panel/chart/scorecard_chart_panel/scorecard_chart_config_panel";
import { ScorecardChartDesignPanel } from "./components/side_panel/chart/scorecard_chart_panel/scorecard_chart_design_panel";
import { Checkbox } from "./components/side_panel/components/checkbox/checkbox";
import { CogWheelMenu } from "./components/side_panel/components/cog_wheel_menu/cog_wheel_menu";
import { RoundColorPicker } from "./components/side_panel/components/round_color_picker/round_color_picker";
import { Section } from "./components/side_panel/components/section/section";
import { FindAndReplacePlugin } from "./components/side_panel/find_and_replace/find_and_replace_plugin";
import { PivotDeferUpdate } from "./components/side_panel/pivot/pivot_defer_update/pivot_defer_update";
import { AddDimensionButton } from "./components/side_panel/pivot/pivot_layout_configurator/add_dimension_button/add_dimension_button";
import { PivotDimension } from "./components/side_panel/pivot/pivot_layout_configurator/pivot_dimension/pivot_dimension";
import { PivotDimensionGranularity } from "./components/side_panel/pivot/pivot_layout_configurator/pivot_dimension_granularity/pivot_dimension_granularity";
import { PivotDimensionOrder } from "./components/side_panel/pivot/pivot_layout_configurator/pivot_dimension_order/pivot_dimension_order";
import { PivotLayoutConfigurator } from "./components/side_panel/pivot/pivot_layout_configurator/pivot_layout_configurator";
import { PivotSidePanelStore } from "./components/side_panel/pivot/pivot_side_panel/pivot_side_panel_store";
import { PivotTitleSection } from "./components/side_panel/pivot/pivot_title_section/pivot_title_section";
import { SidePanelStore } from "./components/side_panel/side_panel/side_panel_store";
import { ValidationMessages } from "./components/validation_messages/validation_messages";
import {
  DEFAULT_CELL_HEIGHT,
  DEFAULT_CELL_WIDTH,
  DESKTOP_BOTTOMBAR_HEIGHT,
  FIGURE_ID_SPLITTER,
  GRID_ICON_EDGE_LENGTH,
  GRID_ICON_MARGIN,
  HEADER_HEIGHT,
  HEADER_WIDTH,
  HIGHLIGHT_COLOR,
  MIN_COL_WIDTH,
  MIN_ROW_HEIGHT,
  PIVOT_INSERT_TABLE_STYLE_ID,
  PIVOT_MAX_NUMBER_OF_CELLS,
  PIVOT_STATIC_TABLE_CONFIG,
  SCROLLBAR_WIDTH,
} from "./constants";
import { isEvaluationError, toBoolean, toJsDate, toNumber, toString } from "./functions/helpers";
import { ColorGenerator, colorToRGBA, DARK_MODE_FILTER_STRING, rgbaToHex } from "./helpers/color";
import { lettersToNumber, numberToLetters, toCartesian, toXC } from "./helpers/coordinates";
import { DateTime, isDateTime, jsDateToNumber, numberToJsDate } from "./helpers/dates";
import { createCurrencyFormat, formatValue, isDateTimeFormat } from "./helpers/format/format";
import { openLink, urlRegistry, urlRepresentation } from "./helpers/links";
import {
  deepCopy,
  deepEquals,
  doesCellContainFunction,
  getCanonicalSymbolName,
  getUniqueText,
  isDefined,
  isFormula,
  isMarkdownLink,
  lazy,
  markdownLink,
  parseMarkdownLink,
  sanitizeSheetName,
  unquote,
} from "./helpers/misc";
import { isNumber } from "./helpers/numbers";
import {
  insertTokenAfterArgSeparator,
  insertTokenAfterLeftParenthesis,
  makeFieldProposal,
} from "./helpers/pivot/pivot_composer_helpers";
import { supportedPivotPositionalFormulaRegistry } from "./helpers/pivot/pivot_positional_formula_registry";
import { isSingleCellReference, splitReference } from "./helpers/references";
import { computeCachedTextDimension, computeTextWidth } from "./helpers/text_helper";
import { UuidGenerator } from "./helpers/uuid";
import {
  expandZoneOnInsertion,
  isInside,
  mergeContiguousZones,
  overlap,
  positionToZone,
  reduceZoneOnDeletion,
  toUnboundedZone,
  toZone,
  union,
} from "./helpers/zones";
import { App, Component, EnvPlugin } from "./owl3_compatibility_layer";

import { CellComposerStore } from "./components/composer/composer/cell_composer_store";
import { ClickableCellSortIcon } from "./components/dashboard/clickable_cell_sort_icon/clickable_cell_sort_icon";
import { ZoomableChartJsComponent } from "./components/figures/chart/chartJs/zoomable_chart/zoomable_chartjs";
import { ChartMenu } from "./components/figures/chart/chart_menu/chart_menu";
import { GaugeChartComponent } from "./components/figures/chart/gauge/gauge_chart_component";
import { FullScreenFigure } from "./components/full_screen_figure/full_screen_figure";
import { NumberInput } from "./components/number_input/number_input";
import { PivotHTMLRenderer } from "./components/pivot_html_renderer/pivot_html_renderer";
import { ComboChartDesignPanel } from "./components/side_panel/chart/combo_chart/combo_chart_design_panel";
import { FunnelChartDesignPanel } from "./components/side_panel/chart/funnel_chart_panel/funnel_chart_design_panel";
import { GeoChartDesignPanel } from "./components/side_panel/chart/geo_chart_panel/geo_chart_design_panel";
import { GeoChartRegionSelectSection } from "./components/side_panel/chart/geo_chart_panel/geo_chart_region_select_section";
import { LineChartDesignPanel } from "./components/side_panel/chart/line_chart/line_chart_design_panel";
import { RadarChartDesignPanel } from "./components/side_panel/chart/radar_chart/radar_chart_design_panel";
import { SunburstChartDesignPanel } from "./components/side_panel/chart/sunburst_chart/sunburst_chart_design_panel";
import { TreeMapChartDesignPanel } from "./components/side_panel/chart/treemap_chart/treemap_chart_design_panel";
import { WaterfallChartDesignPanel } from "./components/side_panel/chart/waterfall_chart/waterfall_chart_design_panel";
import { GenericZoomableChartDesignPanel } from "./components/side_panel/chart/zoomable_chart/design_panel";
import { SidePanelCollapsible } from "./components/side_panel/components/collapsible/side_panel_collapsible";
import { RadioSelection } from "./components/side_panel/components/radio_selection/radio_selection";
import { PivotMeasureDisplayPanelPlugin } from "./components/side_panel/pivot/pivot_measure_display_panel/pivot_measure_display_panel_plugin";
import { HoveredTableStore } from "./components/tables/hovered_table_store";
import { TextInput } from "./components/text_input/text_input";
import { ChartTerms, getPivotTooBigErrorMessage } from "./components/translations_terms";
import { arg } from "./functions/arguments";
import { functionRegistry, NonSquishableFunctionRegistry } from "./functions/function_registry";
import { chartJsExtensionRegistry } from "./helpers/figures/charts/chart_js_extension";
import * as CHART_HELPERS from "./helpers/figures/charts/helpers_index";
import * as CHART_RUNTIME_HELPERS from "./helpers/figures/charts/runtime/helpers_index";

import {
  areDomainArgsFieldsValid,
  collapseHierarchicalDisplayName,
  createCustomFields,
  createPivotFormula,
  getMaxObjectId,
  isDateOrDatetimeField,
  parseDimension,
  pivotNormalizationValueRegistry,
  pivotToFunctionValueRegistry,
  toFunctionPivotValue,
  toNormalizedPivotValue,
} from "./helpers/pivot/pivot_helpers";
import { getPivotHighlights } from "./helpers/pivot/pivot_highlight";
import { pivotRegistry } from "./helpers/pivot/pivot_registry";
import { pivotSidePanelRegistry } from "./helpers/pivot/pivot_side_panel_registry";
import {
  periodYearToComparable,
  pivotTimeAdapter,
  pivotTimeAdapterRegistry,
} from "./helpers/pivot/pivot_time_adapter";
import {
  createEmptyExcelSheet,
  createEmptySheet,
  createEmptyWorkbookData,
} from "./migrations/data";
import { migrationStepRegistry } from "./migrations/migration_steps";

import { inverseCommandRegistry } from "./command_registry";
import { HighlightPlugin } from "./owl_plugins/highlight_plugin";
import { ViewportsPlugin } from "./owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "./owl_plugins/zoom_plugin";
import { UNDO_REDO_PIVOT_COMMANDS } from "./plugins/evaluation/pivot_ui";
import {
  corePluginRegistry,
  evaluationPluginRegistry,
  featurePluginRegistry,
  statefulUIPluginRegistry,
} from "./plugins/plugin_registries";
import { autoCompleteProviders } from "./registries/auto_completes/auto_complete_registry";
import { autofillModifiersRegistry } from "./registries/autofill_modifiers";
import { autofillRulesRegistry } from "./registries/autofill_rules";
import { clickableCellRegistry } from "./registries/cell_clickable_registry";
import { cellPopoverRegistry } from "./registries/cell_popovers_registry";
import { chartComponentRegistry } from "./registries/chart_component_registry";
import { chartTypeRegistry } from "./registries/chart_registry";
import { figureRegistry } from "./registries/figures_registry";
import { iconsOnCellRegistry } from "./registries/icons_on_cell_registry";
import { cellMenuRegistry } from "./registries/menus/cell_menu_registry";
import { colMenuRegistry } from "./registries/menus/col_menu_registry";
import { numberFormatMenuRegistry } from "./registries/menus/number_format_menu_registry";
import { rowMenuRegistry } from "./registries/menus/row_menu_registry";
import { topbarMenuRegistry } from "./registries/menus/topbar_menu_registry";
import { otRegistry } from "./registries/ot_registry";
import { genericRepeat } from "./registries/repeat_commands_registry";
import {
  repeatCommandTransformRegistry,
  repeatLocalCommandTransformRegistry,
} from "./registries/repeat_transform_registry";
import { sidePanelRegistry } from "./registries/side_panel_registry";
import "./registries/side_panel_registry_definition";
import { topbarComponentRegistry } from "./registries/topbar_component_registry";
import { DependencyContainer } from "./store_engine/dependency_container";
import {
  proxifyStoreMutation,
  useLocalStore,
  useStore,
  useStoreProvider,
} from "./store_engine/store_hooks";
import { GridRenderer } from "./stores/grid_renderer_store";
import { ModelStore } from "./stores/model_store";
import { SpreadsheetStore } from "./stores/spreadsheet_store";
import { CHART_TYPES, schemeToColorScale } from "./types/chart/chart";
import { errorTypes } from "./types/errors";
import { AddFunctionDescription } from "./types/functions";
import { DEFAULT_LOCALE } from "./types/locale";
import { isMatrix } from "./types/misc";

/**
 * We export here all entities that needs to be accessed publicly by Odoo.
 *
 * Note that the __info__ key is actually completed by the build process (see
 * the rollup.config.js file)
 */

export const __info__ = {};

export { LocalTransportService } from "./collaborative/local_transport_service";
export { Revision } from "./collaborative/revisions";
export { ClientDisconnectedError } from "./collaborative/session";
export {
  allCommands,
  commandSets,
  coreCommands,
  dispatcheableEvaluationCommandTypes,
  evaluationCommandTypes,
  invalidateBordersCommands,
  invalidateCFEvaluationCommands,
  invalidateChartEvaluationCommands,
  invalidateDependenciesCommands,
  invalidateEvaluationCommands,
  invalidateTableStyleCommands,
  invalidSubtotalFormulasCommands,
  isCoreCommand,
  isDispatcheableEvaluationCommand,
  isEvaluationCommand,
  localCommands,
  lockedSheetAllowedCommands,
  registerCommand,
} from "./command_registry";
export type { CommandRegistrationOptions, CommandSetName } from "./command_registry";
export { Spreadsheet } from "./components/spreadsheet/spreadsheet";
export { setDefaultSheetViewSize, tokenColors } from "./constants";
export { CompiledFormula, functionCache } from "./formulas/compiler";
export { astToFormula } from "./formulas/formula_formatter";
export { convertAstNodes, iterateAstNodes, parse, parseTokens } from "./formulas/parser";
export { tokenize } from "./formulas/tokenizer";
export { AbstractChart } from "./helpers/figures/charts/abstract_chart";
export { findCellInNewZone } from "./helpers/zones";
export { load } from "./migrations/data";
export { Model } from "./model";
export { CorePlugin } from "./plugins/core_plugin";
export { EvaluationPlugin } from "./plugins/evaluation_plugin";
export { UIPlugin } from "./plugins/ui_plugin";
export { Registry } from "./registries/registry";
export { setTranslationMethod } from "./translation";
export type { Client } from "./types/collaborative/session";
export type {
  ClientJoinedMessage,
  ClientLeftMessage,
  ClientMovedMessage,
  CollaborationMessage,
  RemoteRevisionMessage,
  RevisionRedoneMessage,
  RevisionUndoneMessage,
  TransportService,
} from "./types/collaborative/transport_service";
export { CommandResult, DispatchResult, isSheetDependent } from "./types/commands";
export type { CancelledReason } from "./types/commands";
export {
  CellErrorType,
  DataMigrationError,
  EvaluationError,
  ModelCreationError,
  XLSXImportError,
} from "./types/errors";
export { addRenderingLayer } from "./types/rendering";

export const SPREADSHEET_DIMENSIONS = {
  MIN_ROW_HEIGHT,
  MIN_COL_WIDTH,
  HEADER_HEIGHT,
  HEADER_WIDTH,
  DESKTOP_BOTTOMBAR_HEIGHT,
  DEFAULT_CELL_WIDTH,
  DEFAULT_CELL_HEIGHT,
  SCROLLBAR_WIDTH,
};

export const registries = {
  autoCompleteProviders,
  autofillModifiersRegistry,
  autofillRulesRegistry,
  cellMenuRegistry,
  colMenuRegistry,
  errorTypes,
  functionRegistry,
  featurePluginRegistry,
  iconsOnCellRegistry,
  statefulUIPluginRegistry,
  evaluationPluginRegistry,
  corePluginRegistry,
  rowMenuRegistry,
  sidePanelRegistry,
  figureRegistry,
  chartSidePanelComponentRegistry,
  chartDataSourceSidePanelComponentRegistry,
  chartComponentRegistry,
  chartTypeRegistry,
  chartSubtypeRegistry,
  chartDataSourceRegistry,
  topbarMenuRegistry,
  topbarComponentRegistry,
  topBarToolBarRegistry,
  clickableCellRegistry,
  otRegistry,
  inverseCommandRegistry,
  urlRegistry,
  cellPopoverRegistry,
  numberFormatMenuRegistry,
  repeatLocalCommandTransformRegistry,
  repeatCommandTransformRegistry,
  clipboardHandlersRegistries,
  dynamicToStaticFormulaRegistry,
  pivotRegistry,
  pivotTimeAdapterRegistry,
  pivotSidePanelRegistry,
  pivotNormalizationValueRegistry,
  supportedPivotPositionalFormulaRegistry,
  pivotToFunctionValueRegistry,
  migrationStepRegistry,
  chartJsExtensionRegistry,
  onIterationEndEvaluationRegistry,
  specificRangeTransformRegistry,
  unusedDataSourceRegistry,
  NonSquishableFunctionRegistry,
  performanceRegistry,
  additionalSpreadsheetProviders,
};

/** Registries Population */
import "./clipboard_handlers/clipboard_handler_registrations";
import "./components/popover/popover_builders";
import "./helpers/figures/charts/chart_data_sources";
import "./plugins/plugin_registries";
import "./registries/auto_completes/autocompelete_registration";
import "./registries/chart_types";
import "./registries/interactive_icon_on_cell_registry";

import { AutofillPlugin } from "./components/autofill/autofill_owl_plugin";
import { TableAutofillPlugin } from "./components/autofill/table_autofill_plugin";
import { Composer } from "./components/composer/composer/composer";
import { StandaloneComposer } from "./components/composer/standalone_composer/standalone_composer";
import { CarouselFigure } from "./components/figures/figure_carousel/figure_carousel";
import {
  getBoundingRectWithMargins,
  hasInteractiveElementInEventTree,
  isMobileOS,
} from "./components/helpers/dom_helpers";
import { provideSpreadsheetRect } from "./components/helpers/position_hook";
import {
  createGetPluginFunctionFromScope,
  OSComponent,
  useSpreadsheetEnv,
} from "./components/os_component";
import { CellPopoverPlugin } from "./components/popover/cell_popover_owl_plugin";
import { PopoverContainerPlugin } from "./components/popover/popover_container_owl_plugin";
import { Select } from "./components/select/select";
import { ChartRangeDataSourceComponent } from "./components/side_panel/chart/building_blocks/range_data_source/range_data_source";
import { CalendarButton } from "./components/side_panel/criterion_form/calendar_button/calendar_button";
import { PerfItem } from "./components/side_panel/perf_profile/perf_item";
import { Spreadsheet } from "./components/spreadsheet/spreadsheet";
import {
  additionalSpreadsheetProviders,
  useSpreadsheetProviders,
} from "./components/spreadsheet/spreadsheet_providers";
import { TopBar } from "./components/top_bar/top_bar";
import { topBarToolBarRegistry } from "./components/top_bar/top_bar_tools_registry";
import { createComputeFunction } from "./functions/create_compute_function";
import { PositionMap } from "./helpers/cells/position_map";
import { addStylesToWorkbookData } from "./helpers/data_normalization";
import { parseFormat } from "./helpers/format/format_parser";
import { replaceSymbolInFormula } from "./helpers/formulas";
import { useEffectAfterPatch } from "./helpers/owl3_helpers";
import {
  getFirstPivotFunction,
  getNumberOfPivotFunctions,
} from "./helpers/pivot/pivot_composer_helpers";
import { domainToColRowDomain } from "./helpers/pivot/pivot_domain_helpers";
import { drawHighlight } from "./helpers/rendering";
import { fuzzyLookup } from "./helpers/search";
import { ClientFocusPlugin } from "./owl_plugins/client_focus_plugin";
import { ClipboardPlugin } from "./owl_plugins/clipboard_owl_plugin";
import { DevicePixelRatioPlugin } from "./owl_plugins/device_pixel_ratio_owl_plugin";
import { ExposeViewportsPlugin } from "./owl_plugins/expose_viewports_owl_plugin";
import { DelayedHoveredCellPlugin } from "./owl_plugins/hovered_cell_owl_plugin";
import { IsSmallPlugin } from "./owl_plugins/is_small_plugin";
import { ModelPlugin } from "./owl_plugins/model_owl_plugin";
import { NavigatorClipboardPlugin } from "./owl_plugins/navigator_clipboard_plugin";
import { NotificationPlugin } from "./owl_plugins/notification_owl_plugin";
import { OwlPluginWithModel } from "./owl_plugins/owl_plugin_with_model";
import { RendererPlugin } from "./owl_plugins/renderer_plugin";
import { SelectionRendererPlugin } from "./owl_plugins/selection_renderer_owl_plugin";
import { SpreadsheetRectPlugin } from "./owl_plugins/spreadsheet_rect_plugin";
import { chartDataSourceSidePanelComponentRegistry } from "./registries/chart_data_source_component_registry";
import { chartDataSourceRegistry } from "./registries/chart_data_source_registry";
import { chartSubtypeRegistry } from "./registries/chart_subtype_registry";
import { clipboardHandlersRegistries } from "./registries/clipboard_handlers_registries";
import { unusedDataSourceRegistry } from "./registries/data_source_registry";
import { dynamicToStaticFormulaRegistry } from "./registries/dynamic_to_static_formula_registry";
import { onIterationEndEvaluationRegistry } from "./registries/evaluation_registry";
import { performanceRegistry } from "./registries/performance_registry";
import { specificRangeTransformRegistry } from "./registries/srt_registry";
import { globalStores } from "./store_engine/store_registries";

export const helpers = {
  arg,
  isEvaluationError,
  toBoolean,
  toJsDate,
  toNumber,
  toString,
  toNormalizedPivotValue,
  toFunctionPivotValue,
  toXC,
  toZone,
  toUnboundedZone,
  toCartesian,
  numberToLetters,
  lettersToNumber,
  UuidGenerator,
  formatValue,
  createCurrencyFormat,
  ColorGenerator,
  computeTextWidth,
  createEmptyWorkbookData,
  createEmptySheet,
  createEmptyExcelSheet,
  doesCellContainFunction,
  rgbaToHex,
  colorToRGBA,
  positionToZone,
  isDefined,
  isMatrix,
  lazy,
  genericRepeat,
  createAction,
  createActions,
  transformRangeData,
  deepEquals,
  overlap,
  union,
  isInside,
  addStylesToWorkbookData,
  deepCopy,
  expandZoneOnInsertion,
  reduceZoneOnDeletion,
  unquote,
  getMaxObjectId,
  getFirstPivotFunction,
  getNumberOfPivotFunctions,
  parseDimension,
  isDateOrDatetimeField,
  makeFieldProposal,
  periodYearToComparable,
  insertTokenAfterArgSeparator,
  insertTokenAfterLeftParenthesis,
  mergeContiguousZones,
  getPivotHighlights,
  getPivotTooBigErrorMessage,
  pivotTimeAdapter,
  UNDO_REDO_PIVOT_COMMANDS,
  createPivotFormula,
  areDomainArgsFieldsValid,
  splitReference,
  sanitizeSheetName,
  getUniqueText,
  isNumber,
  isDateTime,
  createCustomFields,
  schemeToColorScale,
  isDateTimeFormat,
  jsDateToNumber,
  numberToJsDate,
  DateTime,
  parseFormat,
  isFormula,
  domainToColRowDomain,
  collapseHierarchicalDisplayName,
  getCanonicalSymbolName,
  fuzzyLookup,
  PositionMap,
  replaceSymbolInFormula,
  isSingleCellReference,
  computeCachedTextDimension,
  createComputeFunction,
  isMobileOS,
  createGetPluginFunctionFromScope,
  drawHighlight,
  getBoundingRectWithMargins,
  hasInteractiveElementInEventTree,
};

export const links = {
  isMarkdownLink,
  parseMarkdownLink,
  markdownLink,
  openLink,
  urlRepresentation,
};

export const components = {
  Checkbox,
  Section,
  Select,
  RoundColorPicker,
  ChartDataSeries,
  ChartErrorSection,
  ChartLabelRange,
  ChartRangeDataSourceComponent,
  ChartTitle,
  ChartPanel,
  ChartFigure,
  ChartJsComponent,
  ClickableCellSortIcon,
  ZoomableChartJsComponent,
  Grid,
  GridOverlay,
  ScorecardChart,
  GaugeChartComponent,
  LineConfigPanel,
  BarConfigPanel,
  PieChartDesignPanel,
  GenericChartConfigPanel,
  ChartWithAxisDesignPanel,
  GenericZoomableChartDesignPanel,
  LineChartDesignPanel,
  GaugeChartConfigPanel,
  GaugeChartDesignPanel,
  ScorecardChartConfigPanel,
  ScorecardChartDesignPanel,
  GeoChartDesignPanel,
  RadarChartDesignPanel,
  WaterfallChartDesignPanel,
  ComboChartDesignPanel,
  FunnelChartDesignPanel,
  SunburstChartDesignPanel,
  TreeMapChartDesignPanel,
  ChartTypePicker,
  FigureComponent,
  MenuPopover,
  Popover,
  SelectionInput,
  StandaloneComposer,
  ValidationMessages,
  AddDimensionButton,
  PivotDimensionGranularity,
  PivotDimensionOrder,
  PivotDimension,
  PivotLayoutConfigurator,
  PivotHTMLRenderer,
  PivotDeferUpdate,
  PivotTitleSection,
  CogWheelMenu,
  TextInput,
  SidePanelCollapsible,
  RadioSelection,
  GeoChartRegionSelectSection,
  ChartMenu,
  FullScreenFigure,
  NumberInput,
  TopBar,
  Composer,
  CalendarButton,
  Spreadsheet,
  OSComponent,
  CarouselFigure,
  PerfItem,
};

export const hooks = {
  useSpreadsheetEnv,
  useDragAndDropListItems,
  useHighlights,
  useHighlightsOnHover,
  provideSpreadsheetRect,
  useSpreadsheetProviders,
  useEffectAfterPatch,
};

export const compatibility: {
  Component: any;
  EnvPlugin: any;
  App: any;
} = {
  Component,
  EnvPlugin,
  App,
};

export const stores = {
  useStoreProvider,
  proxifyStoreMutation,
  DependencyContainer,
  ComposerFocusStore,
  CellComposerStore,
  HoveredTableStore,
  ModelStore,
  SpreadsheetStore,
  useStore,
  useLocalStore,
  SidePanelStore,
  PivotSidePanelStore,
  GridRenderer,
  globalStores,
};

export const owlPlugins = {
  OwlPluginWithModel,
  ClientFocusPlugin,
  AutofillPlugin,
  ViewportsPlugin,
  PopoverContainerPlugin,
  NotificationPlugin,
  IsSmallPlugin,
  CellPopoverPlugin,
  SpreadsheetRectPlugin,
  ClipboardPlugin,
  NavigatorClipboardPlugin,
  ModelPlugin,
  ZoomPlugin,
  ExposeViewportsPlugin,
  DevicePixelRatioPlugin,
  PivotMeasureDisplayPanelPlugin,
  TableAutofillPlugin,
  RendererPlugin,
  HighlightPlugin,
  DelayedHoveredCellPlugin,
  FindAndReplacePlugin,
  SelectionInputPlugin,
  SelectionRendererPlugin,
};

export { getCaretDownSvg, getCaretUpSvg } from "./components/icons/icons";

export { createAutocompleteArgumentsProvider } from "./functions/autocomplete_arguments_provider";
export type {
  FunctionRegistry,
  NonSquishableFunctionRegistry,
} from "./functions/function_registry";
export { categories } from "./functions/function_registry_population";
export type { StoreConstructor, StoreParams } from "./types/store_engine";
export function addFunction(functionName: string, functionDescription: AddFunctionDescription) {
  functionRegistry.add(functionName, functionDescription);
  return {
    addFunction: (fName: string, fDescription: AddFunctionDescription) =>
      addFunction(fName, fDescription),
  };
}

export const constants = {
  DEFAULT_LOCALE,
  HIGHLIGHT_COLOR,
  PIVOT_STATIC_TABLE_CONFIG,
  PIVOT_INSERT_TABLE_STYLE_ID,
  PIVOT_MAX_NUMBER_OF_CELLS,
  ChartTerms,
  FIGURE_ID_SPLITTER,
  GRID_ICON_EDGE_LENGTH,
  GRID_ICON_MARGIN,
  CHART_TYPES,
  DARK_MODE_FILTER_STRING,
};

export const chartHelpers: typeof CHART_HELPERS & typeof CHART_RUNTIME_HELPERS = {
  ...CHART_HELPERS,
  ...CHART_RUNTIME_HELPERS,
};

export const corePlugins = Object.fromEntries(
  corePluginRegistry.getAll().map((Plugin) => [Plugin.name, Plugin])
);

export { SpreadsheetPivotTable } from "./helpers/pivot/table_spreadsheet_pivot";

export { AbstractCellClipboardHandler } from "./clipboard_handlers/abstract_cell_clipboard_handler";
export { AbstractFigureClipboardHandler } from "./clipboard_handlers/abstract_figure_clipboard_handler";
export type { EnrichedToken } from "./formulas/composer_tokenizer";
export type { AST, ASTFuncall } from "./formulas/parser";
export { PivotRuntimeDefinition } from "./helpers/pivot/pivot_runtime_definition";
export type * from "./types/autofill";
export * from "./types/cells";
export * from "./types/chart/chart";
export * from "./types/clipboard";
export type * from "./types/collaborative/revisions";
export type * from "./types/collaborative/session";
export * from "./types/commands";
export * from "./types/conditional_formatting";
export type * from "./types/currency";
export * from "./types/data_validation";
export type * from "./types/env";
export * from "./types/errors";
export type * from "./types/figure";
export type * from "./types/format";
export type * from "./types/functions";
export type * from "./types/generic_criterion";
export type * from "./types/getters";
export type * from "./types/history";
export type {
  CreateRevisionOptions,
  HistoryChange,
  OperationSequenceNode,
  Transformation,
  TransformationFactory,
} from "./types/history";
export * from "./types/locale";
export { DEFAULT_LOCALE, DEFAULT_LOCALES } from "./types/locale";
export * from "./types/misc";
export * from "./types/pivot";
export type * from "./types/pivot_runtime";
export type * from "./types/range";
export * from "./types/rendering";
export * from "./types/table";
export type * from "./types/workbook_data";
