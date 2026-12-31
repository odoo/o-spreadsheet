import { computed, signal, untrack } from "@odoo/owl";
import { invalidateEvaluationCommands } from "../../../command_registry";
import {
  analyzeColumns,
  ColumnAnalysis,
  hasSameRowSpan,
} from "../../../helpers/data_statistics/data_analysis";
import {
  DateGranularity,
  DateSections,
  StatValue,
} from "../../../helpers/data_statistics/statistics_items";
import {
  buildBooleanItems,
  buildDateStatSections,
  buildGeneralStatItems,
  buildOccurrencesItems,
} from "../../../helpers/data_statistics/statistics_suggestion";
import { getChartSuggestions } from "../../../helpers/figures/charts/chart_suggestion_engine";
import { deepEquals } from "../../../helpers/misc";
import { cellsSortingCriterion } from "../../../helpers/sort";
import { OwlPluginWithModel } from "../../../owl_plugins/owl_plugin_with_model";
import { CellValueType } from "../../../types/cells";
import { Command } from "../../../types/commands";
import { UID, Zone } from "../../../types/misc";

const OCCURRENCES_PAGE_SIZE = 50;

export type DateOccurenceSortType = "desc" | "asc" | "chrono";
export interface OccurrencesSortType {
  sortOn: "name" | "value";
  order: "asc" | "desc" | "none";
}

interface DataAnalysis {
  sheetId: UID;
  hasSameRowSpan: boolean;
  hasData: boolean;
  columns: ColumnAnalysis[];
}

interface ColumnStatistics {
  generalStatItems: StatValue[];
  occurrencesItems: StatValue[];
  dateStatSections: DateSections;
}

const EMPTY_STATISTICS: ColumnStatistics = {
  generalStatItems: [],
  occurrencesItems: [],
  dateStatSections: { year: [], quarter: [], month: [], week: [], weekday: [], day: [], date: [] },
};

/**
 * A computed that only depends on `source`: `compute` runs untracked, so it can read
 * the model without being recomputed on every model update.
 */
function computedFrom<S, T>(source: () => S, compute: (value: S) => T) {
  return computed(() => {
    const value = source();
    return untrack(() => compute(value));
  });
}

export class DataAnalysisPlugin extends OwlPluginWithModel {
  /**
   * The analysis is expensive, and each new chart suggestion re-creates a chart preview
   * in the panel: it must not be recomputed on every model update. It only depends on
   * the selection and on `dataChanged`, triggered by the commands that can change the
   * analyzed data. Chart suggestions and statistics only depend on the analysis.
   */
  private dataChanged = signal(undefined);
  private isDataChanged = false;

  private selection = computed(
    () => {
      const getters = this.model().getters;
      return { sheetId: getters.getActiveSheetId(), zones: getters.getSelectedZones() };
    },
    { equals: deepEquals }
  );

  private analysis = computedFrom(
    () => {
      this.dataChanged();
      return this.selection();
    },
    ({ sheetId, zones }) => this.analyze(sheetId, zones)
  );

  private statistics = computedFrom(this.analysis, (analysis) => this.computeStatistics(analysis));

  chartSuggestions = computedFrom(this.analysis, ({ hasData, columns }) =>
    hasData ? getChartSuggestions(columns, this.model().getters) : []
  );

  protected handle(cmd: Command) {
    if (
      invalidateEvaluationCommands.has(cmd.type) ||
      (cmd.type === "UPDATE_CELL" && ("content" in cmd || "format" in cmd))
    ) {
      this.isDataChanged = true;
    }
    switch (cmd.type) {
      case "HIDE_COLUMNS_ROWS":
      case "UNHIDE_COLUMNS_ROWS":
      case "GROUP_HEADERS":
      case "UNGROUP_HEADERS":
      case "EVALUATE_CELLS":
      case "SET_FORMATTING":
      case "CLEAR_FORMATTING":
        this.isDataChanged = true;
        break;
    }
  }

  protected finalize() {
    if (this.isDataChanged) {
      this.isDataChanged = false;
      signal.trigger(this.dataChanged);
    }
  }

  private analyze(sheetId: UID, zones: Zone[]): DataAnalysis {
    const getters = this.model().getters;
    const sameRowSpan = hasSameRowSpan(zones);
    const hasData =
      sameRowSpan &&
      zones.some((zone) =>
        getters
          .getEvaluatedCellsInZone(sheetId, zone)
          .some((cell) => cell.type !== CellValueType.empty)
      );
    return {
      sheetId,
      hasSameRowSpan: sameRowSpan,
      hasData,
      columns: analyzeColumns(zones, getters),
    };
  }

  private computeStatistics({ sheetId, hasData, columns }: DataAnalysis): ColumnStatistics {
    if (!hasData || columns.length !== 1) {
      return EMPTY_STATISTICS;
    }
    const getters = this.model().getters;
    const col = columns[0];
    const statistics = {
      ...EMPTY_STATISTICS,
      generalStatItems: buildGeneralStatItems(getters, col, sheetId),
    };
    switch (col.type) {
      case "date":
        statistics.dateStatSections = buildDateStatSections(getters, col, sheetId);
        break;
      case "boolean":
        statistics.occurrencesItems = buildBooleanItems(getters, col, sheetId);
        break;
      default:
        statistics.occurrencesItems = buildOccurrencesItems(getters, col, sheetId);
    }
    return statistics;
  }

  hasSameRowSpan = computed(() => this.analysis().hasSameRowSpan);
  hasData = computed(() => this.analysis().hasData);
  analyzedColumns = computed(() => this.analysis().columns);
  hasHeader = computed(() => this.analyzedColumns().some((c) => c.headerInZone));

  // ---------------------------------------------------------------------------
  //  General statistics
  // ---------------------------------------------------------------------------

  generalStatItems = computed(() => this.statistics().generalStatItems);

  // ---------------------------------------------------------------------------
  //  Occurrences statistics
  // ---------------------------------------------------------------------------

  occurrencesSortType = signal.Object<OccurrencesSortType>({ sortOn: "value", order: "desc" });

  private numberOfDisplayedOccurrences = signal(OCCURRENCES_PAGE_SIZE);

  hasMoreOccurrences = computed(
    () => this.sortedOccurrencesItems().length > this.numberOfDisplayedOccurrences()
  );

  occurrencesItems = computed(() => this.statistics().occurrencesItems);

  sortedOccurrencesItems = computed(() => {
    const { sortOn, order } = this.occurrencesSortType();
    const items = [...this.occurrencesItems()];
    if (order !== "none") {
      items.sort((a, b) => {
        if (sortOn === "name") {
          return order === "desc" ? compareCategories(b, a) : compareCategories(a, b);
        }
        return order === "asc"
          ? Number(a.value) - Number(b.value)
          : Number(b.value) - Number(a.value);
      });
    }
    return items;
  });

  displayedOccurrencesItems = computed(() =>
    this.sortedOccurrencesItems().slice(0, this.numberOfDisplayedOccurrences())
  );

  toggleOccurrencesSort(sortOn: "name" | "value") {
    const sortType = this.occurrencesSortType();
    if (sortType.sortOn !== sortOn) {
      this.occurrencesSortType.set({ sortOn, order: "asc" });
    } else {
      switch (sortType.order) {
        case "desc":
          this.occurrencesSortType.set({ sortOn, order: "none" });
          break;
        case "asc":
          this.occurrencesSortType.set({ sortOn, order: "desc" });
          break;
        case "none":
          this.occurrencesSortType.set({ sortOn, order: "asc" });
          break;
      }
    }
  }

  loadMoreOccurrences() {
    this.numberOfDisplayedOccurrences.set(
      this.numberOfDisplayedOccurrences() + OCCURRENCES_PAGE_SIZE
    );
  }

  // ---------------------------------------------------------------------------
  //  Date statistics
  // ---------------------------------------------------------------------------

  dateStatSections = computed(() => this.statistics().dateStatSections);

  dateGranularity = signal<DateGranularity>("month");

  setDateGranularity(granularity: DateGranularity) {
    this.dateGranularity.set(granularity);
  }

  dateOccurenceSortType = signal<DateOccurenceSortType>("chrono");

  displayedDateItems = computed(() => {
    const items = [...this.dateStatSections()[this.dateGranularity()]];
    switch (this.dateOccurenceSortType()) {
      case "asc":
        items.sort((a, b) => Number(a.value) - Number(b.value) || a.name.localeCompare(b.name));
        break;
      case "desc":
        items.sort((a, b) => Number(b.value) - Number(a.value) || a.name.localeCompare(b.name));
        break;
    }
    return items;
  });

  toggleDateSort() {
    switch (this.dateOccurenceSortType()) {
      case "desc":
        this.dateOccurenceSortType.set("chrono");
        break;
      case "asc":
        this.dateOccurenceSortType.set("desc");
        break;
      case "chrono":
        this.dateOccurenceSortType.set("asc");
        break;
    }
  }
}

const sortCategoriesAscending = cellsSortingCriterion("asc");

function compareCategories(a: StatValue, b: StatValue): number {
  if (a.rawData && b.rawData) {
    return sortCategoriesAscending(a.rawData, b.rawData);
  }
  return a.name.localeCompare(b.name);
}
