import { computed, proxy, signal, useListener, useProps } from "@odoo/owl";
import { CellPosition, GenericCriterion } from "../../../..";
import { getPivotFilterValues } from "../../../../helpers/pivot/spreadsheet_pivot/pivot_filter_values";
import { SpreadsheetPivotRuntimeDefinition } from "../../../../helpers/pivot/spreadsheet_pivot/runtime_definition_spreadsheet_pivot";
import { SpreadsheetPivot } from "../../../../helpers/pivot/spreadsheet_pivot/spreadsheet_pivot";
import { criterionEvaluatorRegistry } from "../../../../registries/criterion_registry";
import { _t } from "../../../../translation";
import { Cell } from "../../../../types/cells";
import { PivotFilter, SpreadsheetPivotCoreDefinition } from "../../../../types/pivot";
import { DataFilterValue } from "../../../../types/table";
import { PivotFilterMenu } from "../../../filters/pivot_filter_menu/pivot_filter_menu";
import { isChildEvent } from "../../../helpers/dom_helpers";
import { OSComponent } from "../../../os_component";
import { Popover } from "../../../popover/popover";
import { types } from "../../../props_validation";
import { PivotDimension } from "../pivot_layout_configurator/pivot_dimension/pivot_dimension";

export class PivotFilterEditor extends OSComponent {
  static template = "o-spreadsheet-PivotFilterEditor";
  static components = {
    PivotDimension,
    Popover,
    PivotFilterMenu,
  };

  protected props = useProps({
    pivotId: types.UID(),
    definition: types.instanceOf(SpreadsheetPivotRuntimeDefinition),
    filter: types.PivotFilter(),
    onFiltersUpdated:
      types.function<(definition: Partial<SpreadsheetPivotCoreDefinition>) => void>(),
  });

  private buttonFilter = signal.ref();
  private popover!: { isOpen: boolean };

  setup() {
    useListener(window, "click", (ev) => {
      if (!isChildEvent(this.buttonFilter(), ev)) {
        this.popover.isOpen = false;
      }
    });
    this.popover = proxy({ isOpen: false });
  }

  filterCaption = computed(() => {
    if (this.props.filter.filterType === "criterion") {
      if (this.props.filter.type === "none") {
        return _t("showing all items");
      }
      return criterionEvaluatorRegistry
        .get(this.props.filter.type)
        .getPreview(this.props.filter as GenericCriterion, this.model().getters);
    }

    const numberOfHiddenValues = this.props.filter.hiddenValues.length;
    if (numberOfHiddenValues === 0) {
      return _t("showing all items");
    }
    const numberOfShownValues = this.getFilterValues().length - numberOfHiddenValues;
    if (numberOfShownValues === 1) {
      return _t("showing 1 item");
    } else {
      return _t("showing %s items", numberOfShownValues);
    }
  });

  private getFilterValues() {
    const pivot = this.model().getters.getPivot(this.props.pivotId);
    if (pivot.type !== "SPREADSHEET") {
      throw new Error("Filters are only available on spreadsheet pivot table");
    }
    return getPivotFilterValues(pivot as SpreadsheetPivot, this.props.filter);
  }

  get popoverProps() {
    const { x, y, width, height } = this.buttonFilter()?.getBoundingClientRect() ?? {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    };
    return {
      anchorRect: { x, y, width, height },
      positioning: "bottom-left",
    };
  }

  getCell(position: CellPosition): Cell | undefined {
    return this.model().getters.getCell(position);
  }

  removeFilter(filter: PivotFilter) {
    const { filters } = this.props.definition;
    this.props.onFiltersUpdated({
      filters: (filters ?? []).filter((f) => f.fieldName !== filter.fieldName),
    });
  }

  openMenuFilter() {
    this.popover.isOpen = !this.popover.isOpen;
  }

  closeMenuFilter() {
    this.popover.isOpen = false;
  }

  isActive() {
    const filter = this.props.filter;
    if (filter.filterType === "criterion") {
      return filter.type !== "none";
    }
    return filter.hiddenValues.length > 0;
  }

  updateFilterData(updatedCriterionValue: DataFilterValue) {
    const { filters } = this.props.definition;
    const filter = this.props.filter;
    const updatedFilters = (filters ?? []).map((f) => {
      if (f.fieldName === filter.fieldName) {
        return {
          ...f,
          ...updatedCriterionValue,
        };
      }
      return f;
    });
    this.props.onFiltersUpdated({
      filters: updatedFilters,
    });
  }
}
