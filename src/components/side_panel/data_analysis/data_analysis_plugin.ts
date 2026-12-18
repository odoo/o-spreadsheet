import { computed, signal, untrack } from "@odoo/owl";
import { invalidateEvaluationCommands } from "../../../command_registry";
import { analyzeColumns, hasSameRowSpan } from "../../../helpers/data_statistics/data_analysis";
import { DateGranularity, StatValue } from "../../../helpers/data_statistics/statistics_items";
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
import { Getters } from "../../../types/getters";

const OCCURRENCES_PAGE_SIZE = 50;

export type DateOccurenceSortType = "desc" | "asc" | "chrono";
export interface OccurrencesSortType {
  sortOn: "name" | "value";
  order: "asc" | "desc" | "none";
}

export class DataAnalysisPlugin extends OwlPluginWithModel {
  /**
   * The analysis must not be recomputed on every model update: it is expensive, and
   * each new chart suggestion re-creates a chart preview in the panel. The analysis
   * only depends on `analyzedData` (the selection, and a signal triggered by the
   * commands that can change the analyzed data) and reads the model untracked.
   */
  private dataChanged = signal(undefined);
  private isDirty = false;

  private selection = computed(
    () => {
      const getters = this.model().getters;
      return { sheetId: getters.getActiveSheetId(), zones: getters.getSelectedZones() };
    },
    { equals: deepEquals }
  );

  private analyzedData = computed(() => {
    this.dataChanged();
    return { ...this.selection() };
  });

  /** Getters read without subscribing to every model update */
  private get getters(): Getters {
    return untrack(() => this.model()).getters;
  }

  protected handle(cmd: Command) {
    if (
      invalidateEvaluationCommands.has(cmd.type) ||
      (cmd.type === "UPDATE_CELL" && ("content" in cmd || "format" in cmd))
    ) {
      this.isDirty = true;
    }
    switch (cmd.type) {
      case "HIDE_COLUMNS_ROWS":
      case "UNHIDE_COLUMNS_ROWS":
      case "GROUP_HEADERS":
      case "UNGROUP_HEADERS":
      case "EVALUATE_CELLS":
      case "SET_FORMATTING":
      case "CLEAR_FORMATTING":
        this.isDirty = true;
        break;
    }
  }

  protected finalize() {
    if (this.isDirty) {
      this.isDirty = false;
      signal.trigger(this.dataChanged);
    }
  }

  hasSameRowSpan = computed(() => hasSameRowSpan(this.analyzedData().zones));

  hasData = computed(() => {
    if (!this.hasSameRowSpan()) {
      return false;
    }
    const { sheetId, zones } = this.analyzedData();
    return zones.some((zone) =>
      this.getters
        .getEvaluatedCellsInZone(sheetId, zone)
        .some((cell) => cell.type !== CellValueType.empty)
    );
  });

  private analyzedColumns = computed(() => analyzeColumns(this.analyzedData().zones, this.getters));

  hasHeader = computed(() => {
    return this.analyzedColumns().some((c) => c.headerInZone);
  });

  chartSuggestions = computed(() => {
    return this.hasData() ? getChartSuggestions(this.analyzedColumns(), this.getters) : [];
  });

  // ---------------------------------------------------------------------------
  //  General statistics
  // ---------------------------------------------------------------------------

  generalStatItems = computed(() => {
    if (this.hasData() && this.analyzedColumns().length === 1) {
      const col = this.analyzedColumns()[0];
      return buildGeneralStatItems(this.getters, col, this.analyzedData().sheetId);
    }
    return [];
  });

  // ---------------------------------------------------------------------------
  //  Occurrences statistics
  // ---------------------------------------------------------------------------

  occurrencesSortType = signal.Object<OccurrencesSortType>({ sortOn: "value", order: "desc" });

  private numberOfDisplayedOccurrences = signal(OCCURRENCES_PAGE_SIZE);

  hasMoreOccurrences = computed(
    () => this.sortedOccurrencesItems().length > this.numberOfDisplayedOccurrences()
  );

  occurrencesItems = computed(() => {
    if (this.hasData() && this.analyzedColumns().length === 1) {
      const col = this.analyzedColumns()[0];
      const sheetId = this.analyzedData().sheetId;
      switch (col.type) {
        case "boolean":
          return buildBooleanItems(this.getters, col, sheetId);
        default:
          return buildOccurrencesItems(this.getters, col, sheetId);
      }
    }
    return [];
  });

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

  dateStatSections = computed(() => {
    if (this.hasData() && this.analyzedColumns().length === 1) {
      const col = this.analyzedColumns()[0];
      const sheetId = this.analyzedData().sheetId;
      switch (col.type) {
        case "date":
          return buildDateStatSections(this.getters, col, sheetId);
        default:
          return this.defaultDateSections;
      }
    }
    return this.defaultDateSections;
  });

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

  get defaultDateSections() {
    return {
      year: [],
      quarter: [],
      month: [],
      week: [],
      weekday: [],
      day: [],
      date: [],
    };
  }
}

const sortCategoriesAscending = cellsSortingCriterion("asc");

function compareCategories(a: StatValue, b: StatValue): number {
  if (a.rawData && b.rawData) {
    return sortCategoriesAscending(a.rawData, b.rawData);
  }
  return a.name.localeCompare(b.name);
}
