import { computed, useProps } from "@odoo/owl";
import { isDateTimeFormat } from "../../../helpers/format/format";
import { deepCopy } from "../../../helpers/misc";
import { interactiveSort } from "../../../helpers/sort_interactive";
import { toTrimmedLowerCase } from "../../../helpers/text_helper";
import { positions } from "../../../helpers/zones";
import { NotificationPlugin } from "../../../owl_plugins/notification_owl_plugin";
import { CellPopoverComponent, PopoverBuilders } from "../../../types/cell_popovers";
import { CellValueType } from "../../../types/cells";
import { SortDirection } from "../../../types/misc";
import {
  CriterionFilter,
  FilterValue,
  filterDateCriterionOperators,
  filterNumberCriterionOperators,
  filterTextCriterionOperators,
} from "../../../types/table";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { SidePanelCollapsible } from "../../side_panel/components/collapsible/side_panel_collapsible";
import { FilterDraft } from "../filter_draft";
import { FilterMenuCriterion } from "../filter_menu_criterion/filter_menu_criterion";
import { FilterMenuValueList } from "../filter_menu_value_list/filter_menu_value_list";

type CriterionCategory = "text" | "number" | "date";

const NO_CRITERION: CriterionFilter = { filterType: "criterion", type: "none", values: [] };

export class FilterMenu extends OSComponent {
  static template = "o-spreadsheet-FilterMenu";
  static components = { FilterMenuValueList, SidePanelCollapsible, FilterMenuCriterion };

  private props = useProps({
    filterPosition: types.CellPosition(),
    onClosed: types.function().optional(),
  });

  private source = computed(() => ({
    values: this.getFilterValues(),
    criterion: this.getSavedCriterion(),
  }));

  private draft = new FilterDraft(this.source);

  values = this.draft.values;
  criterion = this.draft.criterion;

  table = computed(() => this.model().getters.getTable(this.props.filterPosition));

  isSortable = computed(() => {
    const table = this.table();
    if (!table) {
      return false;
    }
    const coreTable = this.model().getters.getCoreTableMatchingTopLeft(
      table.range.sheetId,
      table.range.zone
    );
    return coreTable?.type !== "dynamic";
  });

  savedFilterType = computed(
    () => this.model().getters.getFilterValue(this.props.filterPosition)?.filterType
  );

  criterionOperators = computed(() => {
    switch (this.getCriterionCategory()) {
      case "date":
        return filterDateCriterionOperators;
      case "number":
        return filterNumberCriterionOperators;
      default:
        return filterTextCriterionOperators;
    }
  });

  onCheckValues(strings: string[], checked: boolean) {
    this.draft.setChecked(strings, checked);
  }

  onCriterionChanged(criterion: CriterionFilter) {
    this.draft.setCriterion(criterion);
  }

  confirm() {
    const value = this.draft.pendingFilter();
    if (value) {
      this.model().dispatch("UPDATE_FILTER", { ...this.props.filterPosition, value });
    }
    this.props.onClosed?.();
  }

  cancel() {
    this.props.onClosed?.();
  }

  sortFilterZone(sortDirection: SortDirection) {
    const table = this.table();
    const position = this.props.filterPosition;
    const tableZone = table?.range.zone;
    if (!tableZone || tableZone.top === tableZone.bottom) {
      return;
    }
    const contentZone = { ...tableZone, top: tableZone.top + table.config.numberOfHeaders };
    const sortAnchor = { col: position.col, row: contentZone.top };
    const sortOptions = { emptyCellAsZero: true, sortHeaders: true };
    interactiveSort(
      this.spEnv,
      this.spEnv.getPlugin(NotificationPlugin),
      position.sheetId,
      sortAnchor,
      contentZone,
      sortDirection,
      sortOptions
    );
    this.props.onClosed?.();
  }

  private getCriterionCategory(): CriterionCategory {
    const position = this.props.filterPosition;
    const filter = this.model().getters.getFilter(position);
    if (!filter || !filter.filteredRange) {
      return "text";
    }

    const cellTypesCount: Record<CriterionCategory, number> = { text: 0, number: 0, date: 0 };
    const filteredZone = filter.filteredRange.zone;
    const { sheetId, col } = position;

    for (let row = filteredZone.top; row <= filteredZone.bottom; row++) {
      // 100 rows should be enough to determine the type, let's not loop on 10,000 rows for nothing
      if (row > 100) {
        break;
      }
      const cell = this.model().getters.getEvaluatedCell({ sheetId, row, col });
      if (cell.type === CellValueType.text || cell.type === CellValueType.boolean) {
        cellTypesCount.text++;
      } else if (cell.type === CellValueType.number) {
        if (cell.format && isDateTimeFormat(cell.format)) {
          cellTypesCount.date++;
        } else {
          cellTypesCount.number++;
        }
      }
    }

    const max = Math.max(cellTypesCount.text, cellTypesCount.number, cellTypesCount.date);
    const type = Object.keys(cellTypesCount).find((key) => cellTypesCount[key] === max);
    return (type || "text") as CriterionCategory;
  }

  private getFilterValues(): FilterValue[] {
    const position = this.props.filterPosition;
    const { sheetId } = position;
    const filter = this.model().getters.getFilter(position);
    if (!filter?.filteredRange) {
      return [];
    }
    const filterValue = this.model().getters.getFilterValue(position);
    let cellPositions = positions(filter.filteredRange.zone);
    if (filterValue?.filterType !== "criterion") {
      cellPositions = cellPositions.filter(
        (currentPosition) => !this.model().getters.isRowHidden(sheetId, currentPosition.row)
      );
    }
    const cellValues = cellPositions.map(
      (currentPosition) =>
        this.model().getters.getEvaluatedCell({ sheetId, ...currentPosition }).formattedValue
    );

    const filterValues = filterValue?.filterType === "values" ? filterValue.hiddenValues : [];
    const normalizedFilteredValues = new Set(filterValues.map(toTrimmedLowerCase));

    const normalizedValues = new Set<string>();
    const allValues: (FilterValue & { normalizedValue: string })[] = [];
    const addValue = (value: string) => {
      const normalizedValue = toTrimmedLowerCase(value);
      if (!normalizedValues.has(normalizedValue)) {
        allValues.push({
          string: value || "",
          checked:
            filterValue?.filterType !== "criterion"
              ? !normalizedFilteredValues.has(normalizedValue)
              : false,
          normalizedValue,
        });
        normalizedValues.add(normalizedValue);
      }
    };
    cellValues.forEach(addValue);
    filterValues.forEach(addValue);

    return allValues
      .sort((val1, val2) =>
        val1.normalizedValue.localeCompare(val2.normalizedValue, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      )
      .map(({ string, checked }) => ({ string, checked }));
  }

  private getSavedCriterion(): CriterionFilter {
    const position = this.props.filterPosition;
    const filterValue = this.model().getters.getFilterCriterionValue(position);
    return filterValue?.filterType === "criterion" ? deepCopy(filterValue) : NO_CRITERION;
  }
}

export const FilterMenuPopoverBuilder: PopoverBuilders = {
  onOpen: (position): CellPopoverComponent<typeof FilterMenu> => {
    return {
      isOpen: true,
      key: `${position.sheetId}-${position.col}-${position.row}`,
      props: { filterPosition: position },
      Component: FilterMenu,
      cellCorner: "bottom-left",
    };
  },
};
