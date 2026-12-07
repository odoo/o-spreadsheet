import { computed, signal } from "@odoo/owl";
import { analyzeColumns, hasSameRowSpan } from "../../../helpers/data_statistics/data_analysis";
import { DateGranularity, StatValue } from "../../../helpers/data_statistics/statistics_items";
import {
  buildBooleanItems,
  buildDateStatSections,
  buildGeneralStatItems,
  buildOccurrencesItems,
} from "../../../helpers/data_statistics/statistics_suggestion";
import { getChartSuggestions } from "../../../helpers/figures/charts/chart_suggestion_engine";
import { cellsSortingCriterion } from "../../../helpers/sort";
import { OwlPluginWithModel } from "../../../owl_plugins/owl_plugin_with_model";
import { CellValueType } from "../../../types/cells";
import { Zone } from "../../../types/misc";

const OCCURRENCES_PAGE_SIZE = 50;

export type DateOccurenceSortType = "desc" | "asc" | "chrono";
export interface OccurrencesSortType {
  sortOn: "name" | "value";
  order: "asc" | "desc" | "none";
}

export class DataAnalysisPlugin extends OwlPluginWithModel {
  hasSameRowSpan = computed(() => {
    const zones = this.model().getters.getSelectedZones();
    return hasSameRowSpan(zones);
  });

  hasData = computed(() => {
    if (!this.hasSameRowSpan()) {
      return false;
    }
    const sheetId = this.model().getters.getActiveSheetId();
    const zones = this.model().getters.getSelectedZones();
    return zones.some((zone) =>
      this.model()
        .getters.getEvaluatedCellsInZone(sheetId, zone)
        .some((cell) => cell.type !== CellValueType.empty)
    );
  });

  get numberOfEmptyRows() {
    if (!this.hasData()) {
      return 0;
    }
    const sheetId = this.model().getters.getActiveSheetId();
    const zones = this.model().getters.getSelectedZones();
    const { top, bottom } = zones[0];
    for (let row = top; row <= bottom; row++) {
      if (this.isRowTableHeader(row, zones)) {
        return row - top;
      }
      for (const zone of zones) {
        for (let col = zone.left; col <= zone.right; col++) {
          const cell = this.model().getters.getEvaluatedCell({ sheetId, row, col });
          if (cell.type !== CellValueType.empty && cell.formattedValue !== "") {
            return row - top;
          }
        }
      }
    }
    return bottom - top + 1;
  }

  nonEmptyZones = computed(() => {
    if (!this.hasData()) {
      return [];
    }
    const zones = this.model().getters.getSelectedZones();
    const numberOfEmptyRows = this.numberOfEmptyRows;
    return zones.map((zone) => ({ ...zone, top: zone.top + numberOfEmptyRows }));
  });

  analyzedColumns = computed(() => {
    return analyzeColumns(this.nonEmptyZones(), this.hasHeader(), this.model().getters);
  });

  get defaultHasHeader() {
    if (!this.hasData()) {
      return false;
    }
    const top = this.nonEmptyZones()[0].top;
    return this.isRowTableHeader(top, this.nonEmptyZones());
  }

  hasHeader = signal<boolean>(this.defaultHasHeader);

  toggleHeader() {
    this.hasHeader.set(!this.hasHeader());
  }

  isRowTableHeader(row: number, zones: Zone[]): boolean {
    const sheetId = this.model().getters.getActiveSheetId();
    const tables = this.model().getters.getTablesOverlappingZones(sheetId, zones);
    if (tables.length === 1 && tables[0].config.numberOfHeaders > 0) {
      const tableHeaderRow = tables[0].range.zone.top + tables[0].config.numberOfHeaders - 1;
      return row === tableHeaderRow;
    }
    return false;
  }

  analyzedZones = computed(() => {
    return this.hasHeader()
      ? this.nonEmptyZones().map((zone) => ({ ...zone, top: zone.top + 1 }))
      : this.nonEmptyZones();
  });

  chartSuggestions = computed(() => {
    return this.hasData()
      ? getChartSuggestions(this.analyzedColumns(), this.hasHeader(), this.model().getters)
      : [];
  });

  // ---------------------------------------------------------------------------
  //  General statistics
  // ---------------------------------------------------------------------------

  generalStatItems = computed(() => {
    if (this.hasData() && this.analyzedColumns().length === 1) {
      const col = this.analyzedColumns()[0];
      return buildGeneralStatItems(
        this.model().getters,
        col,
        this.hasHeader(),
        this.model().getters.getActiveSheetId()
      );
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
      const sheetId = this.model().getters.getActiveSheetId();
      switch (col.type) {
        case "boolean":
          return buildBooleanItems(this.model().getters, col, this.hasHeader(), sheetId);
        default:
          return buildOccurrencesItems(this.model().getters, col, this.hasHeader(), sheetId);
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
      const sheetId = this.model().getters.getActiveSheetId();
      switch (col.type) {
        case "date":
          return buildDateStatSections(this.model().getters, col, this.hasHeader(), sheetId);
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
