import { CellPopoverPlugin } from "../components/popover/cell_popover_owl_plugin";
import { SidePanelPlugin } from "../components/side_panel/side_panel/side_panel_plugin";
import { getPivotTooBigErrorMessage } from "../components/translations_terms";
import {
  DEFAULT_FIGURE_HEIGHT,
  DEFAULT_FIGURE_WIDTH,
  PIVOT_MAX_NUMBER_OF_CELLS,
} from "../constants";
import {
  getOSheetClipboardIdFromHTML,
  parseOSClipboardContent,
} from "../helpers/clipboard/clipboard_helpers";
import { numberToLetters } from "../helpers/coordinates";
import { getSmartChartDefinition } from "../helpers/figures/charts/smart_chart_engine";
import { centerFigurePosition, getMaxFigureSize } from "../helpers/figures/figure/figure";
import { isConsecutive, largeMax, largeMin } from "../helpers/misc";
import { DEFAULT_TABLE_CONFIG } from "../helpers/table_presets";
import { interactivePaste, interactivePasteFromOS } from "../helpers/ui/paste_interactive";
import { interactiveCreateTable } from "../helpers/ui/table_interactive";
import { UuidGenerator } from "../helpers/uuid";
import { areZonesContinuous, getZoneArea, isEqual } from "../helpers/zones";
import { Model } from "../model";
import { ClipboardPlugin } from "../owl_plugins/clipboard_owl_plugin";
import { ImageProviderPlugin } from "../owl_plugins/image_provider_owl_plugin";
import { NavigatorClipboardPlugin } from "../owl_plugins/navigator_clipboard_plugin";
import { NotificationPlugin } from "../owl_plugins/notification_owl_plugin";
import { _t } from "../translation";
import { ClipboardMIMEType, ClipboardPasteOptions } from "../types/clipboard";
import { Format } from "../types/format";
import { Dimension, Style } from "../types/misc";
import { SpreadsheetActionEnv } from "../types/spreadsheet_env";
import { Table } from "../types/table";
import { ActionSpec } from "./action";

//------------------------------------------------------------------------------
// Helpers
//------------------------------------------------------------------------------

export function setFormatter(model: Model, format: Format) {
  model.dispatch("SET_FORMATTING_WITH_PIVOT", {
    sheetId: model.getters.getActiveSheetId(),
    target: model.getters.getSelectedZones(),
    format,
  });
}

export function setStyle(model: Model, style: Style) {
  model.dispatch("SET_FORMATTING", {
    sheetId: model.getters.getActiveSheetId(),
    target: model.getters.getSelectedZones(),
    style,
  });
}

//------------------------------------------------------------------------------
// Simple actions
//------------------------------------------------------------------------------

export const PASTE_ACTION = (env: SpreadsheetActionEnv) => paste(env);
export const PASTE_VALUE_ACTION = (env: SpreadsheetActionEnv) => paste(env, "value");
export const PASTE_FORMAT_ACTION = (env: SpreadsheetActionEnv) => paste(env, "format");
export const PASTE_FORMULA_ACTION = (env: SpreadsheetActionEnv) => paste(env, "formula");
export const PASTE_TRANSPOSE_VALUE_ACTION = (env: SpreadsheetActionEnv) =>
  paste(env, "transposeValue");
export const PASTE_TRANSPOSE_FORMULA_ACTION = (env: SpreadsheetActionEnv) =>
  paste(env, "transposeFormula");

async function paste(env: SpreadsheetActionEnv, pasteOption?: ClipboardPasteOptions) {
  const notificationPlugin = env.getPlugin(NotificationPlugin);
  const navigatorClipboardPlugin = env.getPlugin(NavigatorClipboardPlugin);
  const osClipboard = await navigatorClipboardPlugin.read();
  const clipboardPlugin = env.getPlugin(ClipboardPlugin);
  switch (osClipboard.status) {
    case "ok":
      const clipboardId = clipboardPlugin.getClipboardId();
      const target = env.model().getters.getSelectedZones();
      const htmlClipboardId = getOSheetClipboardIdFromHTML(
        osClipboard.content[ClipboardMIMEType.Html]
      );
      if (clipboardId === htmlClipboardId) {
        interactivePaste(env, target, pasteOption);
      } else {
        const osClipboardContent = parseOSClipboardContent(osClipboard.content);
        await interactivePasteFromOS(env, target, osClipboardContent, pasteOption);
      }
      if (clipboardPlugin.isCutOperation() && !pasteOption) {
        await navigatorClipboardPlugin.write({ [ClipboardMIMEType.PlainText]: "" });
      }
      break;
    case "notImplemented":
      notificationPlugin.raiseError(
        _t(
          "Pasting from the context menu is not supported in this browser. Use keyboard shortcuts ctrl+c / ctrl+v instead."
        )
      );
      break;
    case "permissionDenied":
      notificationPlugin.raiseError(
        _t(
          "Access to the clipboard denied by the browser. Please enable clipboard permission for this page in your browser settings."
        )
      );
      break;
  }
}

//------------------------------------------------------------------------------
// Grid manipulations
//------------------------------------------------------------------------------

export const DELETE_CONTENT_ROWS_NAME = (env: SpreadsheetActionEnv) => {
  if (env.model().getters.getSelectedZones().length > 1) {
    return _t("Clear rows");
  }
  let first: number;
  let last: number;
  const activesRows = env.model().getters.getActiveRows();
  if (activesRows.size !== 0) {
    first = largeMin([...activesRows]);
    last = largeMax([...activesRows]);
  } else {
    const zone = env.model().getters.getSelectedZones()[0];
    first = zone.top;
    last = zone.bottom;
  }
  if (first === last) {
    return _t("Clear row %s", (first + 1).toString());
  }
  return _t("Clear rows %s - %s", (first + 1).toString(), (last + 1).toString());
};

export const DELETE_CONTENT_ROWS_ACTION = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const target = [...env.model().getters.getActiveRows()].map((index) =>
    env.model().getters.getRowsZone(sheetId, index, index)
  );
  env.model().dispatch("DELETE_CONTENT", {
    target,
    sheetId: env.model().getters.getActiveSheetId(),
  });
};

export const DELETE_CONTENT_COLUMNS_NAME = (env: SpreadsheetActionEnv) => {
  if (env.model().getters.getSelectedZones().length > 1) {
    return _t("Clear columns");
  }
  let first: number;
  let last: number;
  const activeCols = env.model().getters.getActiveCols();
  if (activeCols.size !== 0) {
    first = largeMin([...activeCols]);
    last = largeMax([...activeCols]);
  } else {
    const zone = env.model().getters.getSelectedZones()[0];
    first = zone.left;
    last = zone.right;
  }
  if (first === last) {
    return _t("Clear column %s", numberToLetters(first));
  }
  return _t("Clear columns %s - %s", numberToLetters(first), numberToLetters(last));
};

export const DELETE_CONTENT_COLUMNS_ACTION = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const target = [...env.model().getters.getActiveCols()].map((index) =>
    env.model().getters.getColsZone(sheetId, index, index)
  );
  env.model().dispatch("DELETE_CONTENT", {
    target,
    sheetId: env.model().getters.getActiveSheetId(),
  });
};

export const REMOVE_ROWS_NAME = (env: SpreadsheetActionEnv) => {
  if (env.model().getters.getSelectedZones().length > 1) {
    return _t("Delete rows");
  }
  let first: number;
  let last: number;
  const activesRows = env.model().getters.getActiveRows();
  if (activesRows.size !== 0) {
    first = largeMin([...activesRows]);
    last = largeMax([...activesRows]);
  } else {
    const zone = env.model().getters.getSelectedZones()[0];
    first = zone.top;
    last = zone.bottom;
  }
  if (first === last) {
    return _t("Delete row %s", (first + 1).toString());
  }
  return _t("Delete rows %s - %s", (first + 1).toString(), (last + 1).toString());
};

export const REMOVE_ROWS_ACTION = (env: SpreadsheetActionEnv) => {
  const rows = [...env.model().getters.getActiveRows()];
  if (!rows.length) {
    const zone = env.model().getters.getSelectedZones()[0];
    for (let i = zone.top; i <= zone.bottom; i++) {
      rows.push(i);
    }
  }
  env.model().dispatch("REMOVE_COLUMNS_ROWS", {
    sheetId: env.model().getters.getActiveSheetId(),
    sheetName: env.model().getters.getActiveSheetName(),
    dimension: "ROW",
    elements: rows,
  });
};

export const CAN_REMOVE_COLUMNS_ROWS = (
  dimension: Dimension,
  env: SpreadsheetActionEnv
): boolean => {
  if (
    (dimension === "COL" && env.model().getters.getActiveRows().size > 0) ||
    (dimension === "ROW" && env.model().getters.getActiveCols().size > 0)
  ) {
    return false;
  }
  const sheetId = env.model().getters.getActiveSheetId();
  const selectedElements = env.model().getters.getElementsFromSelection(dimension);

  const includesAllVisibleHeaders = env
    .model()
    .getters.checkElementsIncludeAllVisibleHeaders(sheetId, dimension, selectedElements);
  const includesAllNonFrozenHeaders = env
    .model()
    .getters.checkElementsIncludeAllNonFrozenHeaders(sheetId, dimension, selectedElements);

  return !includesAllVisibleHeaders && !includesAllNonFrozenHeaders;
};

export const REMOVE_COLUMNS_NAME = (env: SpreadsheetActionEnv) => {
  if (env.model().getters.getSelectedZones().length > 1) {
    return _t("Delete columns");
  }
  let first: number;
  let last: number;
  const activeCols = env.model().getters.getActiveCols();
  if (activeCols.size !== 0) {
    first = largeMin([...activeCols]);
    last = largeMax([...activeCols]);
  } else {
    const zone = env.model().getters.getSelectedZones()[0];
    first = zone.left;
    last = zone.right;
  }
  if (first === last) {
    return _t("Delete column %s", numberToLetters(first));
  }
  return _t("Delete columns %s - %s", numberToLetters(first), numberToLetters(last));
};

export const NOT_ALL_VISIBLE_ROWS_SELECTED = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const selectedRows = env.model().getters.getElementsFromSelection("ROW");
  return !env.model().getters.checkElementsIncludeAllVisibleHeaders(sheetId, "ROW", selectedRows);
};

export const REMOVE_COLUMNS_ACTION = (env: SpreadsheetActionEnv) => {
  const columns = [...env.model().getters.getActiveCols()];
  if (!columns.length) {
    const zone = env.model().getters.getSelectedZones()[0];
    for (let i = zone.left; i <= zone.right; i++) {
      columns.push(i);
    }
  }
  env.model().dispatch("REMOVE_COLUMNS_ROWS", {
    sheetId: env.model().getters.getActiveSheetId(),
    sheetName: env.model().getters.getActiveSheetName(),
    dimension: "COL",
    elements: columns,
  });
};

export const NOT_ALL_VISIBLE_COLS_SELECTED = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const selectedCols = env.model().getters.getElementsFromSelection("COL");
  return !env.model().getters.checkElementsIncludeAllVisibleHeaders(sheetId, "COL", selectedCols);
};

export const INSERT_ROWS_BEFORE_ACTION = (env: SpreadsheetActionEnv) => {
  const activeRows = env.model().getters.getActiveRows();
  let row: number;
  let quantity: number;
  if (activeRows.size) {
    row = largeMin([...activeRows]);
    quantity = activeRows.size;
  } else {
    const zone = env.model().getters.getSelectedZones()[0];
    row = zone.top;
    quantity = zone.bottom - zone.top + 1;
  }
  env.model().dispatch("ADD_COLUMNS_ROWS", {
    sheetId: env.model().getters.getActiveSheetId(),
    sheetName: env.model().getters.getActiveSheetName(),
    position: "before",
    base: row,
    quantity,
    dimension: "ROW",
  });
};

export const INSERT_ROWS_AFTER_ACTION = (env: SpreadsheetActionEnv) => {
  const activeRows = env.model().getters.getActiveRows();
  let row: number;
  let quantity: number;
  if (activeRows.size) {
    row = largeMax([...activeRows]);
    quantity = activeRows.size;
  } else {
    const zone = env.model().getters.getSelectedZones()[0];
    row = zone.bottom;
    quantity = zone.bottom - zone.top + 1;
  }
  env.model().dispatch("ADD_COLUMNS_ROWS", {
    sheetId: env.model().getters.getActiveSheetId(),
    sheetName: env.model().getters.getActiveSheetName(),
    position: "after",
    base: row,
    quantity,
    dimension: "ROW",
  });
};

export const INSERT_COLUMNS_BEFORE_ACTION = (env: SpreadsheetActionEnv) => {
  const activeCols = env.model().getters.getActiveCols();
  let column: number;
  let quantity: number;
  if (activeCols.size) {
    column = largeMin([...activeCols]);
    quantity = activeCols.size;
  } else {
    const zone = env.model().getters.getSelectedZones()[0];
    column = zone.left;
    quantity = zone.right - zone.left + 1;
  }
  env.model().dispatch("ADD_COLUMNS_ROWS", {
    sheetId: env.model().getters.getActiveSheetId(),
    sheetName: env.model().getters.getActiveSheetName(),
    position: "before",
    dimension: "COL",
    base: column,
    quantity,
  });
};

export const INSERT_COLUMNS_AFTER_ACTION = (env: SpreadsheetActionEnv) => {
  const activeCols = env.model().getters.getActiveCols();
  let column: number;
  let quantity: number;
  if (activeCols.size) {
    column = largeMax([...activeCols]);
    quantity = activeCols.size;
  } else {
    const zone = env.model().getters.getSelectedZones()[0];
    column = zone.right;
    quantity = zone.right - zone.left + 1;
  }
  env.model().dispatch("ADD_COLUMNS_ROWS", {
    sheetId: env.model().getters.getActiveSheetId(),
    sheetName: env.model().getters.getActiveSheetName(),
    position: "after",
    dimension: "COL",
    base: column,
    quantity,
  });
};

export const HIDE_COLUMNS_NAME = (env: SpreadsheetActionEnv) => {
  const cols = env.model().getters.getElementsFromSelection("COL");
  const first = cols[0];
  const last = cols[cols.length - 1];
  if (cols.length === 1) {
    return _t("Hide column %s", numberToLetters(first).toString());
  } else if (last - first + 1 === cols.length) {
    return _t(
      "Hide columns %s - %s",
      numberToLetters(first).toString(),
      numberToLetters(last).toString()
    );
  } else {
    return _t("Hide columns");
  }
};

export const HIDE_ROWS_NAME = (env: SpreadsheetActionEnv) => {
  const rows = env.model().getters.getElementsFromSelection("ROW");
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (rows.length === 1) {
    return _t("Hide row %s", (first + 1).toString());
  } else if (last - first + 1 === rows.length) {
    return _t("Hide rows %s - %s", (first + 1).toString(), (last + 1).toString());
  } else {
    return _t("Hide rows");
  }
};

//------------------------------------------------------------------------------
// Charts
//------------------------------------------------------------------------------

export const CREATE_CHART = (env: SpreadsheetActionEnv) => {
  const getters = env.model().getters;
  const figureId = UuidGenerator.smallUuid();
  const sheetId = getters.getActiveSheetId();
  let zones = getters.getSelectedZones();

  if (zones.length === 1 && getZoneArea(zones[0]) === 1) {
    env.model().selection.selectTableAroundSelection();
    zones = getters.getSelectedZones();
  }

  const size = { width: DEFAULT_FIGURE_WIDTH, height: DEFAULT_FIGURE_HEIGHT };
  const { col, row, offset } = centerFigurePosition(env, size);

  const result = env.model().dispatch("CREATE_CHART", {
    sheetId,
    figureId,
    chartId: UuidGenerator.smallUuid(),
    col,
    row,
    offset,
    size,
    definition: getSmartChartDefinition(zones, env.model().getters),
  });
  if (result.isSuccessful) {
    env.model().dispatch("SELECT_FIGURE", { figureId });
    env.getPlugin(SidePanelPlugin).open("ChartPanel");
  }
};

export const CREATE_CAROUSEL = (env: SpreadsheetActionEnv) => {
  const getters = env.model().getters;
  const figureId = UuidGenerator.smallUuid();
  const sheetId = getters.getActiveSheetId();

  const size = { width: DEFAULT_FIGURE_WIDTH, height: DEFAULT_FIGURE_HEIGHT };
  const { col, row, offset } = centerFigurePosition(env, size);

  const result = env.model().dispatch("CREATE_CAROUSEL", {
    sheetId,
    figureId,
    col,
    row,
    offset,
    size,
    definition: { items: [] },
  });
  if (result.isSuccessful) {
    env.model().dispatch("SELECT_FIGURE", { figureId });
    env.getPlugin(SidePanelPlugin).open("CarouselPanel", { figureId });
  }
};

//------------------------------------------------------------------------------
// Pivots
//------------------------------------------------------------------------------

export const CREATE_PIVOT = (env: SpreadsheetActionEnv) => {
  const pivotId = UuidGenerator.smallUuid();
  const newSheetId = UuidGenerator.smallUuid();
  const result = env.model().dispatch("INSERT_NEW_PIVOT", { pivotId, newSheetId });
  if (result.isSuccessful) {
    env.getPlugin(SidePanelPlugin).open("PivotSidePanel", { pivotId });
  }
};

export const REINSERT_DYNAMIC_PIVOT_CHILDREN = (env: SpreadsheetActionEnv) =>
  env
    .model()
    .getters.getPivotIds()
    .map((pivotId, index) => ({
      id: `reinsert_dynamic_pivot_${env.model().getters.getPivotFormulaId(pivotId)}`,
      name: env.model().getters.getPivotDisplayName(pivotId),
      sequence: index,
      execute: (env: SpreadsheetActionEnv) => {
        const zone = env.model().getters.getSelectedZone();
        const table = env.model().getters.getPivot(pivotId).getCollapsedTableStructure().export();
        env.model().dispatch("INSERT_PIVOT_WITH_TABLE", {
          pivotId,
          table,
          col: zone.left,
          row: zone.top,
          sheetId: env.model().getters.getActiveSheetId(),
          pivotMode: "dynamic",
        });
        env.model().dispatch("REFRESH_PIVOT", { id: pivotId });
      },
      isVisible: (env: SpreadsheetActionEnv) => env.model().getters.getPivot(pivotId).isValid(),
    }));

export const REINSERT_STATIC_PIVOT_CHILDREN = (env: SpreadsheetActionEnv) =>
  env
    .model()
    .getters.getPivotIds()
    .map((pivotId, index) => ({
      id: `reinsert_static_pivot_${env.model().getters.getPivotFormulaId(pivotId)}`,
      name: env.model().getters.getPivotDisplayName(pivotId),
      sequence: index,
      execute: (env: SpreadsheetActionEnv) => {
        const zone = env.model().getters.getSelectedZone();
        const table = env.model().getters.getPivot(pivotId).getExpandedTableStructure();
        if (table.numberOfCells > PIVOT_MAX_NUMBER_OF_CELLS) {
          env.getPlugin(NotificationPlugin).notifyUser({
            type: "warning",
            text: getPivotTooBigErrorMessage(table.numberOfCells, env.model().getters.getLocale()),
            sticky: true,
          });
          return;
        }
        env.model().dispatch("INSERT_PIVOT_WITH_TABLE", {
          pivotId,
          table: table.export(),
          col: zone.left,
          row: zone.top,
          sheetId: env.model().getters.getActiveSheetId(),
          pivotMode: "static",
        });
        env.model().dispatch("REFRESH_PIVOT", { id: pivotId });
      },
      isVisible: (env: SpreadsheetActionEnv) => env.model().getters.getPivot(pivotId).isValid(),
    }));

//------------------------------------------------------------------------------
// Image
//------------------------------------------------------------------------------

export const CREATE_IMAGE = async (env: SpreadsheetActionEnv) => {
  const imageProvider = env.getPlugin(ImageProviderPlugin);
  if (imageProvider.canUseImageProvider) {
    const sheetId = env.model().getters.getActiveSheetId();
    const figureId = UuidGenerator.smallUuid();
    const image = await imageProvider.requestImage();
    const size = getMaxFigureSize(image.size);
    const { col, row, offset } = centerFigurePosition(env, size);
    env.model().dispatch("CREATE_IMAGE", {
      sheetId,
      figureId,
      col,
      row,
      offset,
      size,
      definition: image,
    });
  }
};

//------------------------------------------------------------------------------
// Style/Format
//------------------------------------------------------------------------------

export const FORMAT_PERCENT_ACTION = (env: SpreadsheetActionEnv) =>
  setFormatter(env.model(), "0.00%");

//------------------------------------------------------------------------------
// Side panel
//------------------------------------------------------------------------------
export const OPEN_CF_SIDEPANEL_ACTION = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const zones = env.model().getters.getSelectedZones();
  const rules = env.model().getters.getConditionalFormats(sheetId);
  const ruleIds = env.model().getters.getRulesSelection(sheetId, zones);
  if (ruleIds.length === 1) {
    return env.getPlugin(SidePanelPlugin).open("ConditionalFormattingEditor", {
      cf: rules.find((r) => r.id === ruleIds[0]),
      isNewCf: false,
    });
  }
  return env.getPlugin(SidePanelPlugin).open("ConditionalFormatting");
};

export const INSERT_LINK = (env: SpreadsheetActionEnv) => {
  const { col, row } = env.model().getters.getActivePosition();
  env.getPlugin(CellPopoverPlugin).open({ col, row }, "LinkEditor");
};

export const INSERT_LINK_NAME = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const { col, row } = env.model().getters.getActivePosition();
  const cell = env.model().getters.getEvaluatedCell({ sheetId, col, row });

  return cell && cell.link ? _t("Edit link") : _t("Insert link");
};

export const INSERT_COMMENT = (env: SpreadsheetActionEnv) => {
  const { col, row } = env.model().getters.getActivePosition();
  env.getPlugin(CellPopoverPlugin).open({ col, row }, "CommentEditor");
};

export const INSERT_COMMENT_NAME = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const { col, row } = env.model().getters.getActivePosition();
  const cell = env.model().getters.getEvaluatedCell({ sheetId, col, row });

  return cell && cell.comment ? _t("Edit Comment") : _t("Insert Comment");
};

//------------------------------------------------------------------------------
// Filters action
//------------------------------------------------------------------------------

export const SELECTED_TABLE_HAS_FILTERS = (env: SpreadsheetActionEnv): boolean => {
  const table = FIRST_TABLE_IN_SELECTION(env);
  return table?.config.hasFilters || false;
};

export const SELECTION_CONTAINS_SINGLE_TABLE = (env: SpreadsheetActionEnv): boolean => {
  const sheetId = env.model().getters.getActiveSheetId();
  const selectedZones = env.model().getters.getSelectedZones();
  const tables = env.model().getters.getTablesOverlappingZones(sheetId, selectedZones);
  return tables.length === 1 && !tables[0].isPivotTable;
};

export const IS_SELECTION_CONTINUOUS = (env: SpreadsheetActionEnv): boolean => {
  return areZonesContinuous(env.model().getters.getSelectedZones());
};

export const FIRST_TABLE_IN_SELECTION = (env: SpreadsheetActionEnv): Table | undefined => {
  const sheetId = env.model().getters.getActiveSheetId();
  const selection = env.model().getters.getSelectedZones();
  return env.model().getters.getTablesOverlappingZones(sheetId, selection)[0];
};

export const ADD_DATA_FILTER = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const table = FIRST_TABLE_IN_SELECTION(env);
  if (table) {
    env.model().dispatch("UPDATE_TABLE", {
      sheetId,
      zone: table.range.zone,
      config: { hasFilters: true },
    });
  } else {
    const tableConfig = {
      ...DEFAULT_TABLE_CONFIG,
      hasFilters: true,
      bandedRows: false,
      styleId: "TableStyleLight11",
    };
    interactiveCreateTable(env, sheetId, tableConfig);
  }
};

export const REMOVE_DATA_FILTER = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();
  const table = FIRST_TABLE_IN_SELECTION(env);
  if (!table) {
    return;
  }
  env.model().dispatch("UPDATE_TABLE", {
    sheetId,
    zone: table.range.zone,
    config: { hasFilters: false },
  });
};

export const INSERT_TABLE = (env: SpreadsheetActionEnv) => {
  const sheetId = env.model().getters.getActiveSheetId();

  const result = interactiveCreateTable(env, sheetId);
  if (result.isSuccessful) {
    const table = FIRST_TABLE_IN_SELECTION(env);
    if (table) {
      env.getPlugin(SidePanelPlugin).open("TableSidePanel", { table });
    }
  }
};

export const DELETE_SELECTED_TABLE = (env: SpreadsheetActionEnv) => {
  const table = FIRST_TABLE_IN_SELECTION(env);
  if (!table) {
    return;
  }
  env.model().dispatch("REMOVE_TABLE", {
    sheetId: env.model().getters.getActiveSheetId(),
    target: [table.range.zone],
  });
};

//------------------------------------------------------------------------------
// Sorting action
//------------------------------------------------------------------------------

export const IS_ONLY_ONE_RANGE = (env: SpreadsheetActionEnv): boolean => {
  return env.model().getters.getSelectedZones().length === 1;
};

export const CAN_INSERT_HEADER = (env: SpreadsheetActionEnv, dimension: Dimension): boolean => {
  if (!IS_ONLY_ONE_RANGE(env)) {
    return false;
  }
  const activeHeaders =
    dimension === "COL" ? env.model().getters.getActiveCols() : env.model().getters.getActiveRows();
  const ortogonalActiveHeaders =
    dimension === "COL" ? env.model().getters.getActiveRows() : env.model().getters.getActiveCols();
  const sheetId = env.model().getters.getActiveSheetId();
  const zone = env.model().getters.getSelectedZone();
  const allSheetSelected = isEqual(zone, env.model().getters.getSheetZone(sheetId));
  return isConsecutive(activeHeaders) && (ortogonalActiveHeaders.size === 0 || allSheetSelected);
};

export const CREATE_OR_REMOVE_FILTER_ACTION: ActionSpec = {
  name: (env) =>
    SELECTED_TABLE_HAS_FILTERS(env) ? _t("Remove selected filters") : _t("Add filters"),
  isEnabled: (env) => IS_SELECTION_CONTINUOUS(env),
  execute: (env) =>
    SELECTED_TABLE_HAS_FILTERS(env) ? REMOVE_DATA_FILTER(env) : ADD_DATA_FILTER(env),
  icon: "o-spreadsheet-Icon.FILTER_ICON_ACTIVE",
};
