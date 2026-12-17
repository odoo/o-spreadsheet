import type { CommandSetName } from "../command_registry";
import { Format } from "./format";
import {
  Border,
  BorderData,
  BorderOrNull,
  CellPosition,
  Color,
  Dimension,
  HeaderIndex,
  PixelPosition,
  SetDecimalStep,
  SortDirection,
  SortOptions,
  Style,
  UID,
  Zone,
} from "./misc";

import { ChartDefinition } from "./chart/chart";

import { ConditionalFormat } from "./conditional_formatting";

import { CellPlugin } from "../plugins/core/cell";
import { MergePlugin } from "../plugins/core/merge";
import { DepsCommands, DistCommands, Reach } from "../plugins/core_plugin";
import { ClipboardPasteOptions, ParsedOsClipboardContentWithImageData } from "./clipboard";
import { DataValidationRule } from "./data_validation";
import { AnchorOffset, CarouselData, Figure, FigureSize } from "./figure";
import { SearchOptions } from "./find_and_replace";
import { Image } from "./image";
import { Locale } from "./locale";
import { PivotCoreDefinition, PivotTableData } from "./pivot";
import { RangeData } from "./range";
import { ColorThemeName } from "./rendering";
import { CoreTableType, DataFilterValue, TableConfig, TableStyleTemplateName } from "./table";

// -----------------------------------------------------------------------------
// Grid commands
// -----------------------------------------------------------------------------

/**
 * There are two kinds of commands: CoreCommands and LocalCommands
 *
 * - CoreCommands are commands that
 *   1. manipulate the imported/exported spreadsheet state
 *   2. are shared in collaborative environment
 *
 * - LocalCommands: every other command
 *   1. manipulate the local state
 *   2. can be converted into CoreCommands
 *   3. are not shared in collaborative environment
 *
 * For example, "RESIZE_COLUMNS_ROWS" is a CoreCommand. "AUTORESIZE_COLUMNS"
 * can be (locally) converted into a "RESIZE_COLUMNS_ROWS", and therefore, is not a
 * CoreCommand.
 *
 * CoreCommands should be "device agnostic". This means that they should
 * contain all the information necessary to perform their job. Local commands
 * can use inferred information from the local internal state, such as the
 * active sheet.
 */
export interface SheetDependentCommand {
  sheetId: UID;
}

export function isSheetDependent(cmd: Command): cmd is Extract<CoreCommand, SheetDependentCommand> {
  return "sheetId" in cmd;
}

export interface HeadersDependentCommand {
  sheetId: UID;
  dimension: Dimension;
  elements: HeaderIndex[];
}

export function isHeadersDependant(
  cmd: CoreCommand
): cmd is Extract<CoreCommand, HeadersDependentCommand> {
  return "dimension" in cmd && "sheetId" in cmd && "elements" in cmd;
}

export interface SheetEditingCommand {
  sheetName: string;
}

export interface TargetDependentCommand {
  sheetId: UID;
  target: Zone[];
}

export function isTargetDependent(
  cmd: CoreCommand
): cmd is Extract<CoreCommand, TargetDependentCommand> {
  return "target" in cmd && "sheetId" in cmd;
}

export interface RangesDependentCommand {
  ranges: RangeData[];
}

export function isRangeDependant(
  cmd: CoreCommand
): cmd is Extract<CoreCommand, RangesDependentCommand> {
  return "ranges" in cmd;
}

export interface PositionDependentCommand {
  sheetId: UID;
  col: number;
  row: number;
}

export function isPositionDependent(
  cmd: CoreCommand
): cmd is Extract<CoreCommand, PositionDependentCommand> {
  return "col" in cmd && "row" in cmd && "sheetId" in cmd;
}

export interface ZoneDependentCommand {
  sheetId: UID;
  zone: Zone;
}

export function isZoneDependent(
  cmd: CoreCommand
): cmd is Extract<CoreCommand, ZoneDependentCommand> {
  return "sheetId" in cmd && "zone" in cmd;
}

//#region Core Commands
// ------------------------------------------------

//------------------------------------------------------------------------------
// Cells
//------------------------------------------------------------------------------
export interface UpdateCellCommand extends PositionDependentCommand {
  type: "UPDATE_CELL";
  content?: string;
  style?: Style | null;
  format?: Format | null;
}

/**
 * Move a cell to a given position or clear the position.
 */
export interface UpdateCellPositionCommand extends PositionDependentCommand {
  type: "UPDATE_CELL_POSITION";
  cellId?: number;
}

//------------------------------------------------------------------------------
// Grid Shape
//------------------------------------------------------------------------------

export interface AddColumnsRowsCommand extends SheetDependentCommand, SheetEditingCommand {
  type: "ADD_COLUMNS_ROWS";
  dimension: Dimension;
  base: HeaderIndex;
  quantity: number;
  position: "before" | "after";
}

export interface RemoveColumnsRowsCommand extends HeadersDependentCommand, SheetEditingCommand {
  type: "REMOVE_COLUMNS_ROWS";
  elements: HeaderIndex[];
}

export interface MoveColumnsRowsCommand extends HeadersDependentCommand, SheetEditingCommand {
  type: "MOVE_COLUMNS_ROWS";
  base: HeaderIndex;
  elements: HeaderIndex[];
  position: "before" | "after";
}

export interface ResizeColumnsRowsCommand extends HeadersDependentCommand {
  type: "RESIZE_COLUMNS_ROWS";
  elements: number[];
  size: number | null;
}

export interface HideColumnsRowsCommand extends HeadersDependentCommand {
  type: "HIDE_COLUMNS_ROWS";
  elements: HeaderIndex[];
}

export interface UnhideColumnsRowsCommand extends HeadersDependentCommand {
  type: "UNHIDE_COLUMNS_ROWS";
  elements: HeaderIndex[];
}

/**
 * Freeze a given number of columns on top of the sheet
 */
export interface FreezeColumnsCommand extends SheetDependentCommand {
  type: "FREEZE_COLUMNS";
  /** number of columns frozen */
  quantity: number;
}

/**
 * Freeze a given number of rows on top of the sheet
 */
export interface FreezeRowsCommand extends SheetDependentCommand {
  type: "FREEZE_ROWS";
  /** number of frozen rows */
  quantity: number;
}
export interface UnfreezeColumnsRowsCommand {
  type: "UNFREEZE_COLUMNS_ROWS";
  sheetId: UID;
}

export interface UnfreezeColumnsCommand {
  type: "UNFREEZE_COLUMNS";
  sheetId: UID;
}

export interface UnfreezeRowsCommand {
  type: "UNFREEZE_ROWS";
  sheetId: UID;
}
export interface SetGridLinesVisibilityCommand extends SheetDependentCommand {
  type: "SET_GRID_LINES_VISIBILITY";
  areGridLinesVisible: boolean;
}

//------------------------------------------------------------------------------
// Merge
//------------------------------------------------------------------------------

export interface AddMergeCommand extends TargetDependentCommand {
  type: "ADD_MERGE";
  force?: boolean;
}

export interface RemoveMergeCommand extends TargetDependentCommand {
  type: "REMOVE_MERGE";
}

//------------------------------------------------------------------------------
// Sheets Manipulation
//------------------------------------------------------------------------------

export interface CreateSheetCommand extends SheetDependentCommand {
  type: "CREATE_SHEET";
  position: number;
  name: string;
  cols?: number;
  rows?: number;
}

export interface DeleteSheetCommand extends SheetDependentCommand, SheetEditingCommand {
  type: "DELETE_SHEET";
}

export interface DuplicateSheetCommand extends SheetDependentCommand {
  type: "DUPLICATE_SHEET";
  sheetIdTo: UID;
  sheetNameTo: string;
}

export interface MoveSheetCommand extends SheetDependentCommand {
  type: "MOVE_SHEET";
  delta: number;
}

export interface RenameSheetCommand extends SheetDependentCommand {
  type: "RENAME_SHEET";
  newName: string;
  oldName: string;
}

export interface ColorSheetCommand extends SheetDependentCommand {
  type: "COLOR_SHEET";
  color?: Color;
}

export interface ColorSheetBackgroundCommand extends SheetDependentCommand {
  type: "SET_SHEET_BACKGROUND_COLOR";
  color?: Color;
}

/** Remove the background color of all the cells of the sheet and set the sheet background color */
export interface ColorAllCellsBackground extends SheetDependentCommand {
  type: "SET_BACKGROUND_FOR_ALL_CELLS";
  color?: Color;
}

export interface HideSheetCommand extends SheetDependentCommand {
  type: "HIDE_SHEET";
}

export interface ShowSheetCommand extends SheetDependentCommand {
  type: "SHOW_SHEET";
}

//------------------------------------------------------------------------------
// Ranges Manipulation
//------------------------------------------------------------------------------

/**
 * Command created in order to apply a translational movement for all references
 * to cells/ranges within a specific zone.
 * Command particularly useful during CUT / PATE.
 */
export interface MoveRangeCommand
  extends PositionDependentCommand,
    TargetDependentCommand,
    SheetEditingCommand {
  type: "MOVE_RANGES";
  targetSheetId: string;
}

//------------------------------------------------------------------------------
// Conditional Format
//------------------------------------------------------------------------------

/**
 * todo: use id instead of a list. this is not safe to serialize and send to
 * another user
 */
export interface AddConditionalFormatCommand extends SheetDependentCommand, RangesDependentCommand {
  type: "ADD_CONDITIONAL_FORMAT";
  cf: Omit<ConditionalFormat, "ranges">;
}

export interface RemoveConditionalFormatCommand extends SheetDependentCommand {
  type: "REMOVE_CONDITIONAL_FORMAT";
  id: string;
}

export interface MoveConditionalFormatCommand extends SheetDependentCommand {
  type: "CHANGE_CONDITIONAL_FORMAT_PRIORITY";
  cfId: UID;
  delta: number;
}

//------------------------------------------------------------------------------
// Figures
//------------------------------------------------------------------------------

export interface CreateFigureCommand extends BaseFigureCommand {
  type: "CREATE_FIGURE";
  tag: string;
}

export interface UpdateFigureCommand
  extends Omit<Partial<Figure>, "id" | "col" | "row">,
    SheetDependentCommand,
    PositionDependentCommand {
  type: "UPDATE_FIGURE";
  figureId: UID;
}

export interface UpdateFiguresPayload
  extends Omit<Partial<Figure>, "id" | "col" | "row">,
    PositionDependentCommand {
  figureId: UID;
}

export interface UpdateFiguresCommand {
  type: "UPDATE_FIGURES";
  figures: UpdateFiguresPayload[];
}

export interface MoveFiguresToSheetCommand extends SheetDependentCommand {
  type: "MOVE_FIGURES_TO_SHEET";
  sheetIdTo: UID;
  figures: Figure[];
  /** Chart or carousel of `sheetIdTo` the figures were dropped onto */
  overlappingFigureId?: UID;
}

export interface DeleteFigureCommand extends SheetDependentCommand {
  type: "DELETE_FIGURE";
  figureId: UID;
}

export interface DeleteFiguresCommand extends SheetDependentCommand {
  type: "DELETE_FIGURES";
  figureIds: UID[];
}

interface BaseFigureCommand extends PositionDependentCommand {
  figureId: UID;
  offset: PixelPosition;
  size: FigureSize;
}

//------------------------------------------------------------------------------
// Chart
//------------------------------------------------------------------------------

export interface CreateChartCommand {
  type: "CREATE_CHART";
  chartId: UID;
  definition: ChartDefinition<string>;
  sheetId: UID;
  figureId: UID;
  offset?: PixelPosition;
  size?: FigureSize;
  col?: number;
  row?: number;
}

export interface UpdateChartCommand extends SheetDependentCommand {
  type: "UPDATE_CHART";
  figureId: UID;
  chartId: UID;
  definition: ChartDefinition<string>;
}

export interface DeleteChartCommand extends SheetDependentCommand {
  type: "DELETE_CHART";
  chartId: UID;
}

export interface UpdateChartRegionCommand {
  type: "UPDATE_CHART_REGION";
  chartId: UID;
  region: string;
}

export interface CreateCarouselCommand extends BaseFigureCommand {
  type: "CREATE_CAROUSEL";
  definition: CarouselData;
}

export interface UpdateCarouselCommand extends SheetDependentCommand {
  type: "UPDATE_CAROUSEL";
  figureId: UID;
  definition: CarouselData;
}

export interface AddNewChartToCarouselCommand extends SheetDependentCommand {
  type: "ADD_NEW_CHART_TO_CAROUSEL";
  carouselId: UID;
  newChartId: UID;
  chartDefinition: ChartDefinition<string>;
}

export interface AddFiguresChartToCarouselCommand extends SheetDependentCommand {
  type: "ADD_FIGURES_CHART_TO_CAROUSEL";
  carouselId: UID;
  chartFigureIds: UID[];
}

export interface DuplicateCarouselChartCommand extends SheetDependentCommand {
  type: "DUPLICATE_CAROUSEL_CHART";
  carouselId: UID;
  chartId: UID;
  duplicatedChartId: UID;
}

export interface UpdateCarouselActiveItemCommand extends SheetDependentCommand {
  type: "UPDATE_CAROUSEL_ACTIVE_ITEM";
  carouselId: UID;
  itemIndex: number;
}

export interface PopOutChartFromCarouselCommand extends SheetDependentCommand, AnchorOffset {
  type: "POPOUT_CHART_FROM_CAROUSEL";
  carouselId: UID;
  chartId: UID;
}

export interface MergeIntoCarouselCommand extends SheetDependentCommand {
  type: "MERGE_CHART_FIGURES_INTO_CAROUSEL";
  baseFigureId: UID;
  chartFigureIds: UID[];
  newCarouselId: UID;
}

export interface CreateChartAndMergeIntoCarouselCommand extends SheetDependentCommand {
  type: "CREATE_CHART_AND_MERGE_INTO_CAROUSEL";
  baseFigureId: UID;
  newChartId: UID;
  chartDefinition: ChartDefinition<string>;
  newCarouselId: UID;
}

//------------------------------------------------------------------------------
// Image
//------------------------------------------------------------------------------

export interface CreateImageOverCommand extends BaseFigureCommand {
  type: "CREATE_IMAGE";
  definition: Image;
}

//------------------------------------------------------------------------------
// Filters
//------------------------------------------------------------------------------

export interface CreateTableCommand extends SheetDependentCommand, RangesDependentCommand {
  type: "CREATE_TABLE";
  config: TableConfig;
  tableType: CoreTableType;
}

export interface RemoveTableCommand extends TargetDependentCommand {
  type: "REMOVE_TABLE";
}

export interface UpdateTableCommand extends ZoneDependentCommand {
  type: "UPDATE_TABLE";
  newTableRange?: RangeData;
  tableType?: CoreTableType;
  config?: Partial<TableConfig>;
}

export interface ResizeTableCommand extends ZoneDependentCommand {
  type: "RESIZE_TABLE";
  newTableRange: RangeData;
  tableType?: CoreTableType;
}

export interface AutofillTableCommand extends PositionDependentCommand {
  type: "AUTOFILL_TABLE_COLUMN";

  /** The row to start the autofill in. If undefined, it will autofill from the top of the table column */
  autofillRowStart?: number;
  /** The row to end the autofill in. If undefined, it will autofill to the bottom of the table column */
  autofillRowEnd?: number;
}

export interface CreateTableStyleCommand {
  type: "CREATE_TABLE_STYLE";
  tableStyleId: string;
  tableStyleName: string;
  templateName: TableStyleTemplateName;
  primaryColor: Color;
}

export interface RemoveTableStyleCommand {
  type: "REMOVE_TABLE_STYLE";
  tableStyleId: string;
}

export interface UpdateFilterCommand extends PositionDependentCommand {
  type: "UPDATE_FILTER";
  value: DataFilterValue;
}

export interface SetFormattingCommand extends TargetDependentCommand {
  type: "SET_FORMATTING";
  style?: Style;
  format?: Format;
}

export interface SetZoneBordersCommand extends TargetDependentCommand {
  type: "SET_ZONE_BORDERS";
  border: BorderData;
}

export interface SetBorderCommand extends PositionDependentCommand {
  type: "SET_BORDER";
  border: BorderOrNull | undefined;
}

export interface SetBorderTargetCommand extends TargetDependentCommand {
  type: "SET_BORDERS_ON_TARGET";
  border: BorderOrNull | undefined;
}

export interface ClearFormattingCommand extends TargetDependentCommand {
  type: "CLEAR_FORMATTING";
}

export interface ClearAllStylingCommand extends TargetDependentCommand {
  type: "CLEAR_ALL_STYLING";
}

export interface SetDecimalCommand extends TargetDependentCommand {
  type: "SET_DECIMAL";
  step: SetDecimalStep;
}

export interface SetContextualFormatCommand extends TargetDependentCommand {
  type: "SET_FORMATTING_WITH_PIVOT";
  format: Format;
}

export interface UpdateLocaleCommand {
  type: "UPDATE_LOCALE";
  locale: Locale;
}

// ------------------------------------------------
// PIVOT
// ------------------------------------------------
export interface AddPivotCommand {
  type: "ADD_PIVOT";
  pivotId: UID;
  pivot: PivotCoreDefinition;
}

export interface UpdatePivotCommand {
  type: "UPDATE_PIVOT";
  pivotId: UID;
  pivot: PivotCoreDefinition;
}

export interface InsertPivotCommand extends PositionDependentCommand {
  type: "INSERT_PIVOT";
  pivotId: UID;
  table: PivotTableData;
}

export interface RenamePivotCommand {
  type: "RENAME_PIVOT";
  pivotId: UID;
  name: string;
}

export interface RemovePivotCommand {
  type: "REMOVE_PIVOT";
  pivotId: UID;
}

export interface DuplicatePivotCommand {
  type: "DUPLICATE_PIVOT";
  pivotId: UID;
  newPivotId: string;
  // an early version of the command did not include the duplicatedPivotName
  duplicatedPivotName?: string;
}

// ------------------------------------------------
// DATA CLEANUP
// ------------------------------------------------

export interface RemoveDuplicatesCommand {
  type: "REMOVE_DUPLICATES";
}

export interface TrimWhitespaceCommand {
  type: "TRIM_WHITESPACE";
}

export interface GroupHeadersCommand extends SheetDependentCommand {
  type: "GROUP_HEADERS";
  dimension: Dimension;
  start: HeaderIndex;
  end: HeaderIndex;
}

export interface UnGroupHeadersCommand extends SheetDependentCommand {
  type: "UNGROUP_HEADERS";
  dimension: Dimension;
  start: HeaderIndex;
  end: HeaderIndex;
}

export interface FoldHeaderGroupCommand extends SheetDependentCommand {
  type: "FOLD_HEADER_GROUP";
  dimension: Dimension;
  start: HeaderIndex;
  end: HeaderIndex;
}

export interface UnfoldHeaderGroupCommand extends SheetDependentCommand {
  type: "UNFOLD_HEADER_GROUP";
  dimension: Dimension;
  start: HeaderIndex;
  end: HeaderIndex;
}

export interface FoldAllHeaderGroupsCommand extends SheetDependentCommand {
  type: "FOLD_ALL_HEADER_GROUPS";
  dimension: Dimension;
}

export interface UnfoldAllHeaderGroupsCommand extends SheetDependentCommand {
  type: "UNFOLD_ALL_HEADER_GROUPS";
  dimension: Dimension;
}

export interface UnfoldHeaderGroupsInZoneCommand extends ZoneDependentCommand {
  type: "UNFOLD_HEADER_GROUPS_IN_ZONE";
  dimension: Dimension;
}

export interface FoldHeaderGroupsInZoneCommand extends ZoneDependentCommand {
  type: "FOLD_HEADER_GROUPS_IN_ZONE";
  dimension: Dimension;
}

export interface AddDataValidationCommand extends SheetDependentCommand, RangesDependentCommand {
  type: "ADD_DATA_VALIDATION_RULE";
  rule: Omit<DataValidationRule, "ranges">;
}

export interface RemoveDataValidationCommand extends SheetDependentCommand {
  type: "REMOVE_DATA_VALIDATION_RULE";
  id: string;
}

export interface LockSheetCommand extends SheetDependentCommand {
  type: "LOCK_SHEET";
}

export interface UnlockSheetCommand extends SheetDependentCommand {
  type: "UNLOCK_SHEET";
}

export interface CreateNamedRangeCommand extends RangesDependentCommand {
  type: "CREATE_NAMED_RANGE";
  name: string;
}

export interface UpdateNamedRangeCommand extends RangesDependentCommand {
  type: "UPDATE_NAMED_RANGE";
  oldRangeName: string;
  newRangeName: string;
}

export interface DeleteNamedRangeCommand {
  type: "DELETE_NAMED_RANGE";
  name: string;
}

//#endregion

//#region Local Commands
// ------------------------------------------------
export interface CopyCommand {
  type: "COPY";
}

export interface CutCommand {
  type: "CUT";
}

export interface PasteCommand {
  type: "PASTE";
  target: Zone[];
  pasteOption?: ClipboardPasteOptions;
}

export interface CopyPasteCellsAboveCommand {
  type: "COPY_PASTE_CELLS_ABOVE";
}

export interface CopyPasteCellsOnLeftCommand {
  type: "COPY_PASTE_CELLS_ON_LEFT";
}

export interface CopyPasteCellsOnZoneCommand {
  type: "COPY_PASTE_CELLS_ON_ZONE";
}

export interface RepeatPasteCommand {
  type: "REPEAT_PASTE";
  target: Zone[];
  pasteOption?: ClipboardPasteOptions;
}

export interface AutoFillCellCommand {
  type: "AUTOFILL_CELL";
  originCol: number;
  originRow: number;
  col: HeaderIndex;
  row: HeaderIndex;
  content?: string;
  style?: Style | null;
  border?: Border;
  format?: Format;
}

export interface PasteFromOSClipboardCommand {
  type: "PASTE_FROM_OS_CLIPBOARD";
  target: Zone[];
  clipboardContent: ParsedOsClipboardContentWithImageData;
  pasteOption?: ClipboardPasteOptions;
}

export interface AutoresizeColumnsCommand {
  type: "AUTORESIZE_COLUMNS";
  sheetId: UID;
  cols: HeaderIndex[];
}

export interface AutoresizeRowsCommand {
  type: "AUTORESIZE_ROWS";
  sheetId: UID;
  rows: HeaderIndex[];
}

export interface ActivateSheetCommand {
  type: "ACTIVATE_SHEET";
  sheetIdFrom: UID;
  sheetIdTo: UID;
}

export interface EvaluateCellsCommand {
  type: "EVALUATE_CELLS";
  cellIds?: number[];
  profiling?: boolean;
}

export interface EvaluateChartsCommand {
  type: "EVALUATE_CHARTS";
}

export interface StartChangeHighlightCommand {
  type: "START_CHANGE_HIGHLIGHT";
  zone: Zone;
}

export interface ShowFormulaCommand {
  type: "SET_FORMULA_VISIBILITY";
  show: boolean;
}

export interface SetAutomaticEvaluationCommand {
  type: "SET_AUTOMATIC_EVALUATION";
  enabled: boolean;
}

export interface DeleteContentCommand {
  type: "DELETE_CONTENT";
  sheetId: UID;
  target: Zone[];
}

export interface ClearCellCommand extends PositionDependentCommand {
  type: "CLEAR_CELL";
}

export interface ClearCellsCommand extends TargetDependentCommand {
  type: "CLEAR_CELLS";
}

export interface UndoCommand {
  type: "UNDO";
  commands: readonly CoreCommand[];
}

export interface RedoCommand {
  type: "REDO";
  commands: readonly CoreCommand[];
}

export interface RequestUndoCommand {
  type: "REQUEST_UNDO";
}

export interface RequestRedoCommand {
  type: "REQUEST_REDO";
}

export interface StartCommand {
  type: "START";
}

export interface AutofillCommand {
  type: "AUTOFILL";
}

export interface AutofillSelectCommand {
  type: "AUTOFILL_SELECT";
  col: HeaderIndex;
  row: HeaderIndex;
}

export interface AutofillAutoCommand {
  type: "AUTOFILL_AUTO";
}

export interface SelectFigureCommand {
  type: "SELECT_FIGURE";
  figureId: UID | null;
  selectMultiple?: boolean;
}

export interface UnselectFigureCommand {
  type: "UNSELECT_FIGURE";
  figureId: UID;
}

export interface ReplaceSearchCommand {
  type: "REPLACE_SEARCH";
  searchString: string;
  replaceWith: string;
  searchOptions: SearchOptions;
  matches: CellPosition[];
}

export interface SortCommand {
  type: "SORT_CELLS";
  sheetId: UID;
  col: number;
  row: number;
  zone: Zone;
  sortDirection: SortDirection;
  sortOptions?: SortOptions;
}

/**
 * Sum data according to the selected zone(s) in the appropriated
 * cells.
 */
export interface SumSelectionCommand {
  type: "SUM_SELECTION";
}

export interface DeleteCellCommand {
  type: "DELETE_CELL";
  shiftDimension: Dimension;
  zone: Zone;
}

export interface InsertCellCommand {
  type: "INSERT_CELL";
  shiftDimension: Dimension;
  zone: Zone;
}

//#endregion

export interface ActivateNextSheetCommand {
  type: "ACTIVATE_NEXT_SHEET";
}

export interface ActivatePreviousSheetCommand {
  type: "ACTIVATE_PREVIOUS_SHEET";
}

export interface SplitTextIntoColumnsCommand {
  type: "SPLIT_TEXT_INTO_COLUMNS";
  force?: boolean;
}

export interface RefreshPivotCommand {
  type: "REFRESH_PIVOT";
  id: UID;
}

export interface InsertNewPivotCommand {
  type: "INSERT_NEW_PIVOT";
  pivotId: UID;
  newSheetId: UID;
}

export interface DuplicatePivotInNewSheetCommand {
  type: "DUPLICATE_PIVOT_IN_NEW_SHEET";
  pivotId: UID;
  newPivotId: UID;
  newSheetId: UID;
}

export interface InsertPivotWithTableCommand extends PositionDependentCommand {
  type: "INSERT_PIVOT_WITH_TABLE";
  pivotId: UID;
  table: PivotTableData;
  pivotMode: "static" | "dynamic";
}

export interface SplitPivotFormulaCommand extends PositionDependentCommand {
  type: "SPLIT_PIVOT_FORMULA";
  pivotId: UID;
}

export interface PaintFormat extends TargetDependentCommand {
  type: "PAINT_FORMAT";
}

export interface DeleteUnfilteredContentCommand extends TargetDependentCommand {
  type: "DELETE_UNFILTERED_CONTENT";
}

export interface PivotStartPresenceTracking {
  type: "PIVOT_START_PRESENCE_TRACKING";
  pivotId: UID;
  sheetId: UID;
}

export interface PivotStopPresenceTracking {
  type: "PIVOT_STOP_PRESENCE_TRACKING";
}

export interface DeleteDataSourcesCommand {
  type: "DELETE_DATA_SOURCES";
  dataSources: { type: string; id: UID }[];
}

export interface ToggleCheckboxCommand extends TargetDependentCommand {
  type: "TOGGLE_CHECKBOX";
}

export interface UpdateColorSchemeCommand {
  type: "UPDATE_COLOR_SCHEME";
  colorScheme: ColorThemeName;
}

export type CoreCommand =
  // /** History */
  // | SelectiveUndoCommand
  // | SelectiveRedoCommand

  /** CELLS */
  | UpdateCellCommand
  | UpdateCellPositionCommand
  | ClearCellCommand
  | ClearCellsCommand
  | DeleteContentCommand

  /** GRID SHAPE */
  | AddColumnsRowsCommand
  | RemoveColumnsRowsCommand
  | ResizeColumnsRowsCommand
  | HideColumnsRowsCommand
  | UnhideColumnsRowsCommand
  | SetGridLinesVisibilityCommand
  | FreezeColumnsCommand
  | FreezeRowsCommand
  | UnfreezeColumnsRowsCommand
  | UnfreezeColumnsCommand
  | UnfreezeRowsCommand

  /** MERGE */
  | AddMergeCommand
  | RemoveMergeCommand

  /** SHEETS MANIPULATION */
  | CreateSheetCommand
  | DeleteSheetCommand
  | DuplicateSheetCommand
  | MoveSheetCommand
  | RenameSheetCommand
  | ColorSheetCommand
  | ColorSheetBackgroundCommand
  | HideSheetCommand
  | ShowSheetCommand
  | LockSheetCommand
  | UnlockSheetCommand

  /** RANGES MANIPULATION */
  | MoveRangeCommand

  /** CONDITIONAL FORMAT */
  | AddConditionalFormatCommand
  | RemoveConditionalFormatCommand
  | MoveConditionalFormatCommand

  /** FIGURES */
  | CreateFigureCommand
  | DeleteFigureCommand
  | UpdateFigureCommand
  | CreateCarouselCommand
  | UpdateCarouselCommand

  /** FORMATTING */
  | SetFormattingCommand
  | ClearFormattingCommand
  | SetZoneBordersCommand
  | SetBorderCommand
  | SetBorderTargetCommand

  /** CHART */
  | CreateChartCommand
  | UpdateChartCommand
  | DeleteChartCommand

  /** IMAGE */
  | CreateImageOverCommand

  /** FILTERS */
  | CreateTableCommand
  | RemoveTableCommand
  | UpdateTableCommand
  | CreateTableStyleCommand
  | RemoveTableStyleCommand

  /** HEADER GROUP */
  | GroupHeadersCommand
  | UnGroupHeadersCommand
  | UnfoldHeaderGroupCommand
  | FoldHeaderGroupCommand
  | FoldAllHeaderGroupsCommand
  | UnfoldAllHeaderGroupsCommand
  | UnfoldHeaderGroupsInZoneCommand
  | FoldHeaderGroupsInZoneCommand

  /** DATA VALIDATION */
  | AddDataValidationCommand
  | RemoveDataValidationCommand

  /** MISC */
  | UpdateLocaleCommand
  | CreateNamedRangeCommand
  | UpdateNamedRangeCommand
  | DeleteNamedRangeCommand

  /** PIVOT */
  | AddPivotCommand
  | UpdatePivotCommand
  | InsertPivotCommand
  | RenamePivotCommand
  | RemovePivotCommand
  | DuplicatePivotCommand;

export type LocalCommand =
  | RequestUndoCommand
  | RequestRedoCommand
  | UndoCommand
  | RedoCommand
  | CopyCommand
  | CutCommand
  | PasteCommand
  | CopyPasteCellsAboveCommand
  | CopyPasteCellsOnLeftCommand
  | CopyPasteCellsOnZoneCommand
  | RepeatPasteCommand
  | AutoFillCellCommand
  | PasteFromOSClipboardCommand
  | AutoresizeColumnsCommand
  | AutoresizeRowsCommand
  | MoveColumnsRowsCommand
  | ActivateSheetCommand
  | EvaluateCellsCommand
  | EvaluateChartsCommand
  | StartChangeHighlightCommand
  | StartCommand
  | AutofillCommand
  | AutofillSelectCommand
  | AutofillTableCommand
  | ShowFormulaCommand
  | AutofillAutoCommand
  | SelectFigureCommand
  | UnselectFigureCommand
  | ReplaceSearchCommand
  | SortCommand
  | SetDecimalCommand
  | SetContextualFormatCommand
  | SetAutomaticEvaluationCommand
  | SumSelectionCommand
  | DeleteCellCommand
  | InsertCellCommand
  | ActivateNextSheetCommand
  | ActivatePreviousSheetCommand
  | UpdateFilterCommand
  | SplitTextIntoColumnsCommand
  | RemoveDuplicatesCommand
  | TrimWhitespaceCommand
  | ResizeTableCommand
  | RefreshPivotCommand
  | InsertNewPivotCommand
  | DuplicatePivotInNewSheetCommand
  | InsertPivotWithTableCommand
  | SplitPivotFormulaCommand
  | PaintFormat
  | DeleteUnfilteredContentCommand
  | PivotStartPresenceTracking
  | PivotStopPresenceTracking
  | ToggleCheckboxCommand
  | AddNewChartToCarouselCommand
  | AddFiguresChartToCarouselCommand
  | DuplicateCarouselChartCommand
  | UpdateCarouselActiveItemCommand
  | PopOutChartFromCarouselCommand
  | DeleteDataSourcesCommand
  | UpdateChartRegionCommand
  | UpdateColorSchemeCommand
  | UpdateFiguresCommand
  | MoveFiguresToSheetCommand
  | DeleteFiguresCommand
  | MergeIntoCarouselCommand
  | CreateChartAndMergeIntoCarouselCommand
  | ClearAllStylingCommand
  | ColorAllCellsBackground;

export type Command = CoreCommand | LocalCommand;

/**
 * Holds the result of a command dispatch.
 * The command may have been successfully dispatched or cancelled
 * for one or more reasons.
 */
export class DispatchResult {
  public readonly reasons: CancelledReason[];

  constructor(results: CommandResult | CommandResult[] = []) {
    if (!Array.isArray(results)) {
      results = [results];
    }
    results = [...new Set(results)];
    this.reasons = results.filter(
      (result): result is CancelledReason => result !== CommandResult.Success
    );
  }

  /**
   * Static helper which returns a successful DispatchResult
   */
  static get Success() {
    return SUCCESS;
  }

  get isSuccessful(): boolean {
    return this.reasons.length === 0;
  }

  /**
   * Check if the dispatch has been cancelled because of
   * the given reason.
   */
  isCancelledBecause(reason: CancelledReason): boolean {
    return this.reasons.includes(reason);
  }
}

const SUCCESS = new DispatchResult();

export type CancelledReason = Exclude<CommandResult, CommandResult.Success>;

export const enum CommandResult {
  Success = "Success",
  CancelledForUnknownReason = "CancelledForUnknownReason",
  WillRemoveExistingMerge = "WillRemoveExistingMerge",
  CannotMoveTableHeader = "CannotMoveTableHeader",
  MergeIsDestructive = "MergeIsDestructive",
  CellIsMerged = "CellIsMerged",
  InvalidTarget = "InvalidTarget",
  EmptyUndoStack = "EmptyUndoStack",
  EmptyRedoStack = "EmptyRedoStack",
  NotEnoughElements = "NotEnoughElements",
  NotEnoughSheets = "NotEnoughSheets",
  MissingSheetName = "MissingSheetName",
  UnchangedSheetName = "UnchangedSheetName",
  DuplicatedSheetName = "DuplicatedSheetName",
  DuplicatedSheetId = "DuplicatedSheetId",
  ForbiddenCharactersInSheetName = "ForbiddenCharactersInSheetName",
  WrongSheetMove = "WrongSheetMove",
  WrongSheetPosition = "WrongSheetPosition",
  InvalidAnchorZone = "InvalidAnchorZone",
  SelectionOutOfBound = "SelectionOutOfBound",
  TargetOutOfSheet = "TargetOutOfSheet",
  WrongCutSelection = "WrongCutSelection",
  WrongPasteSelection = "WrongPasteSelection",
  WrongPasteOption = "WrongPasteOption",
  WrongFigurePasteOption = "WrongFigurePasteOption",
  EmptyClipboard = "EmptyClipboard",
  EmptyRange = "EmptyRange",
  EmptyTarget = "EmptyTarget",
  InvalidRange = "InvalidRange",
  InvalidZones = "InvalidZones",
  InvalidSheetId = "InvalidSheetId",
  InvalidCellId = "InvalidCellId",
  InvalidFigureId = "InvalidFigureId",
  InputAlreadyFocused = "InputAlreadyFocused",
  MaximumRangesReached = "MaximumRangesReached",
  MinimumRangesReached = "MinimumRangesReached",
  InvalidChartDefinition = "InvalidChartDefinition",
  InvalidDataSet = "InvalidDataSet",
  InvalidYRange = "InvalidYRange",
  InvalidXRange = "InvalidXRange",
  InvalidLabelRange = "InvalidLabelRange",
  InvalidBubbleSizeRange = "InvalidBubbleSizeRange",
  InvalidHeatmapSizeRange = "InvalidHeatmapSizeRange",
  EmptyGaugeRangeMin = "EmptyGaugeRangeMin",
  GaugeRangeMinNaN = "GaugeRangeMinNaN",
  EmptyGaugeRangeMax = "EmptyGaugeRangeMax",
  GaugeRangeMaxNaN = "GaugeRangeMaxNaN",
  GaugeLowerInflectionPointNaN = "GaugeLowerInflectionPointNaN",
  GaugeUpperInflectionPointNaN = "GaugeUpperInflectionPointNaN",
  InvalidAutofillSelection = "InvalidAutofillSelection",
  MinBiggerThanMax = "MinBiggerThanMax",
  LowerBiggerThanUpper = "LowerBiggerThanUpper",
  MidBiggerThanMax = "MidBiggerThanMax",
  MinBiggerThanMid = "MinBiggerThanMid",
  FirstArgMissing = "FirstArgMissing",
  SecondArgMissing = "SecondArgMissing",
  MinNaN = "MinNaN",
  MidNaN = "MidNaN",
  MaxNaN = "MaxNaN",
  ValueUpperInflectionNaN = "ValueUpperInflectionNaN",
  ValueLowerInflectionNaN = "ValueLowerInflectionNaN",
  MinInvalidFormula = "MinInvalidFormula",
  MidInvalidFormula = "MidInvalidFormula",
  MaxInvalidFormula = "MaxInvalidFormula",
  ValueUpperInvalidFormula = "ValueUpperInvalidFormula",
  ValueLowerInvalidFormula = "ValueLowerInvalidFormula",
  InvalidSortAnchor = "InvalidSortAnchor",
  InvalidSortZone = "InvalidSortZone",
  SortZoneWithArrayFormulas = "SortZoneWithArrayFormulas",
  WaitingSessionConfirmation = "WaitingSessionConfirmation",
  MergeOverlap = "MergeOverlap",
  TooManyHiddenElements = "TooManyHiddenElements",
  Readonly = "Readonly",
  FigureDoesNotExist = "FigureDoesNotExist",
  InvalidConditionalFormatId = "InvalidConditionalFormatId",
  InvalidConditionalFormatType = "InvalidConditionalFormatType",
  InvalidCellPopover = "InvalidCellPopover",
  EmptySelectedRange = "EmptySelectedRange",
  InvalidFreezeQuantity = "InvalidFreezeQuantity",
  FrozenPaneOverlap = "FrozenPaneOverlap",
  InvalidFilterZone = "InvalidFilterZone",
  TableNotFound = "TableNotFound",
  TableOverlap = "TableOverlap",
  InvalidTableConfig = "InvalidTableConfig",
  InvalidTableStyle = "InvalidTableStyle",
  FilterNotFound = "FilterNotFound",
  MergeInTable = "MergeInTable",
  NonContinuousTargets = "NonContinuousTargets",
  DuplicatedFigureId = "DuplicatedFigureId",
  InvalidSelectionStep = "InvalidSelectionStep",
  DuplicatedChartId = "DuplicatedChartId",
  ChartDoesNotExist = "ChartDoesNotExist",
  InvalidHeaderIndex = "InvalidHeaderIndex",
  InvalidQuantity = "InvalidQuantity",
  MoreThanOneColumnSelected = "MoreThanOneColumnSelected",
  EmptySplitSeparator = "EmptySplitSeparator",
  SplitWillOverwriteContent = "SplitWillOverwriteContent",
  NoSplitSeparatorInSelection = "NoSplitSeparatorInSelection",
  NoActiveSheet = "NoActiveSheet",
  InvalidLocale = "InvalidLocale",
  MoreThanOneRangeSelected = "MoreThanOneRangeSelected",
  NoColumnsProvided = "NoColumnsProvided",
  ColumnsNotIncludedInZone = "ColumnsNotIncludedInZone",
  InvalidHeaderGroupStartEnd = "InvalidHeaderGroupStartEnd",
  HeaderGroupAlreadyExists = "HeaderGroupAlreadyExists",
  UnknownHeaderGroup = "UnknownHeaderGroup",
  UnknownDataValidationRule = "UnknownDataValidationRule",
  UnknownDataValidationCriterionType = "UnknownDataValidationCriterionType",
  InvalidDataValidationCriterionValue = "InvalidDataValidationCriterionValue",
  InvalidNumberOfCriterionValues = "InvalidNumberOfCriterionValues",
  InvalidCopyPasteSelection = "InvalidCopyPasteSelection",
  NoChanges = "NoChanges",
  InvalidInputId = "InvalidInputId",
  SheetIsHidden = "SheetIsHidden",
  InvalidTableResize = "InvalidTableResize",
  PivotIdNotFound = "PivotIdNotFound",
  PivotIdTaken = "PivotIdTaken",
  PivotInError = "PivotInError",
  EmptyName = "EmptyName",
  ValueCellIsInvalidFormula = "ValueCellIsInvalidFormula",
  InvalidDefinition = "InvalidDefinition",
  InvalidColor = "InvalidColor",
  InvalidPivotDataSet = "InvalidPivotDataSet",
  InvalidPivotCustomField = "InvalidPivotCustomField",
  MissingFigureArguments = "MissingFigureArguments",
  InvalidCarouselIndex = "InvalidCarouselIndex",
  SheetLocked = "SheetLocked",
  NamedRangeNameAlreadyExists = "NamedRangeNameAlreadyExists",
  NamedRangeInvalidName = "NamedRangeInvalidName",
  NamedRangeNameLooksLikeCellReference = "NamedRangeNameLooksLikeCellReference",
  NamedRangeNotFound = "NamedRangeNotFound",
  SubCommandOnly = "SubCommandOnly",
  NoChangeInAutomaticEvaluation = "NoChangeInAutomaticEvaluation",
}

export interface CommandHandler<T extends Command> {
  finalize(): void;
  validators: CommandsValidators<T>;
  preHandlers: CommandsHandlers<T>;
  handlers: CommandsHandlers<T>;
}

export type SingleCommandHandler<C extends Command> = (cmd: C) => void;
export type CommandsHandlers<T extends Command> = {
  [C in T["type"]]?: SingleCommandHandler<Extract<T, { type: C }>>;
} & {
  [S in CommandSetName]?: SingleCommandHandler<T>;
};

export type CommandsHandlersList<T extends Command> = {
  [C in CommandTypes]?: SingleCommandHandler<Extract<T, { type: C }>>[];
};

export type SingleCommandValidator<C extends Command> = (cmd: C) => CommandResult | CommandResult[];
export type CommandsValidators<T extends Command> = {
  [C in T["type"]]?: SingleCommandValidator<Extract<T, { type: C }>>;
} & {
  [S in CommandSetName]?: SingleCommandValidator<T>;
};

export type CommandsValidatorsList<T extends Command> = {
  [C in CommandTypes]?: SingleCommandValidator<Extract<T, { type: C }>>[];
};

export type CommandHandlerRegistry = {
  getHandlers<C extends CommandTypes>(
    cmd: C
  ): SingleCommandHandler<Extract<Command, { type: C }>>[];
  getPreHandlers<C extends CommandTypes>(
    cmd: C
  ): SingleCommandHandler<Extract<Command, { type: C }>>[];
  addHandler<C extends CommandTypes>(
    cmd: C,
    handler: SingleCommandHandler<Extract<Command, { type: C }>>
  ): void;
  addPreHandler<C extends CommandTypes>(
    cmd: C,
    handler: SingleCommandHandler<Extract<Command, { type: C }>>
  ): void;
  getValidators<C extends CommandTypes>(
    cmd: C
  ): SingleCommandValidator<Extract<Command, { type: C }>>[];
  addValidator<C extends CommandTypes>(
    cmd: C,
    validator: SingleCommandValidator<Extract<Command, { type: C }>>
  ): void;
};

export interface CommandDispatcher {
  dispatch<T extends CommandTypes, C extends Extract<Command, { type: T }>>(
    type: {} extends Omit<C, "type"> ? T : never
  ): DispatchResult;
  dispatch<T extends CommandTypes, C extends Extract<Command, { type: T }>>(
    type: T,
    r: Omit<C, "type">
  ): DispatchResult;
}

export interface CoreCommandDispatcher {
  dispatch<T extends CoreCommandTypes, C extends Extract<CoreCommand, { type: T }>>(
    type: {} extends Omit<C, "type"> ? T : never
  ): DispatchResult;
  dispatch<T extends CoreCommandTypes, C extends Extract<CoreCommand, { type: T }>>(
    type: T,
    r: Omit<C, "type">
  ): DispatchResult;
}

export type CommandTypes = Command["type"];
export type CoreCommandTypes = CoreCommand["type"];

export type DispatcheableEvaluationCommand = EvaluateCellsCommand | EvaluateChartsCommand;

export type DispatcheabledispatcheableEvaluationCommandTypes =
  DispatcheableEvaluationCommand["type"];

export type EvaluationCommand =
  | CoreCommand
  | DispatcheableEvaluationCommand
  | UndoCommand
  | RedoCommand
  | StartCommand
  | UpdateFilterCommand
  | SetAutomaticEvaluationCommand
  | RefreshPivotCommand
  | PivotStartPresenceTracking
  | PivotStopPresenceTracking;

export type dispatcheableEvaluationCommandTypes = EvaluationCommand["type"];

export interface EvaluationCommandDispatcher {
  dispatch<
    T extends DispatcheabledispatcheableEvaluationCommandTypes,
    C extends Extract<DispatcheableEvaluationCommand, { type: T }>
  >(
    type: {} extends Omit<C, "type"> ? T : never
  ): DispatchResult;
  dispatch<
    T extends DispatcheabledispatcheableEvaluationCommandTypes,
    C extends Extract<DispatcheableEvaluationCommand, { type: T }>
  >(
    type: T,
    r: Omit<C, "type">
  ): DispatchResult;
}

type CommandNames<P extends { commands: readonly string[] }> = string extends P["commands"][number]
  ? never
  : P["commands"][number];

export type PluginCommands<
  Plugin extends { new (...args: any[]): any; commands: readonly string[] }
> = Extract<CoreCommand, { type: CommandNames<Plugin> }>;

type cellCommand = PluginCommands<typeof CellPlugin>;
type mergeCommand = PluginCommands<typeof MergePlugin>;

type mergeDepsCommand = DepsCommands<typeof MergePlugin>;
type mergeDepsCommandNames = mergeDepsCommand["type"];

type test = DistCommands<Reach<typeof MergePlugin>>;
type t2 = Reach<typeof MergePlugin>;
