import { computed, proxy, signal, useProps } from "@odoo/owl";
import { fuzzyLookup } from "../../../helpers/search";
import { FilterValue } from "../../../types/table";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { FilterMenuValueItem } from "../filter_menu_item/filter_menu_value_item";

interface State {
  textFilter: string;
  selectedValue: string | undefined;
  numberOfDisplayedValues: number;
  scrolledTo: { string: string; direction: "top" | "bottom" } | undefined;
}

export class FilterMenuValueList extends OSComponent {
  static template = "o-spreadsheet-FilterMenuValueList";
  static components = { FilterMenuValueItem };

  protected props = useProps({
    values: types.signal<FilterValue[]>(),
    onCheck: types.function<(strings: string[], checked: boolean) => void>(),
  });

  private state: State = proxy({
    textFilter: "",
    selectedValue: undefined,
    numberOfDisplayedValues: 50,
    scrolledTo: undefined,
  });

  private searchBarRef = signal.ref(HTMLInputElement);

  private searchedValues = computed(() =>
    this.state.textFilter
      ? fuzzyLookup(this.state.textFilter, this.props.values(), (val) => val.string)
      : this.props.values()
  );

  displayedValues = computed(() =>
    this.searchedValues().slice(0, this.state.numberOfDisplayedValues)
  );

  hasMoreValues = computed(() => this.searchedValues().length > this.state.numberOfDisplayedValues);

  scrolledTo(value: FilterValue) {
    return this.state.scrolledTo?.string === value.string
      ? this.state.scrolledTo.direction
      : undefined;
  }

  checkValue(value: FilterValue) {
    this.state.selectedValue = value.string;
    this.props.onCheck([value.string], !value.checked);
    this.searchBarRef()?.focus();
  }

  onMouseMove(value: FilterValue) {
    this.state.selectedValue = value.string;
  }

  setAllChecked(checked: boolean) {
    this.props.onCheck(
      this.searchedValues().map((value) => value.string),
      checked
    );
  }

  selectAll() {
    this.setAllChecked(true);
  }

  clearAll() {
    this.setAllChecked(false);
  }

  updateSearch(ev: Event) {
    const target = ev.target as HTMLInputElement;
    this.state.textFilter = target.value;
    this.state.selectedValue = undefined;
  }

  loadMoreValues() {
    this.state.numberOfDisplayedValues += 100;
  }

  onKeyDown(ev: KeyboardEvent) {
    const displayedValues = this.displayedValues();

    if (displayedValues.length === 0) {
      return;
    }

    let selectedIndex: number | undefined = undefined;
    if (this.state.selectedValue !== undefined) {
      const index = displayedValues.findIndex((val) => val.string === this.state.selectedValue);
      selectedIndex = index === -1 ? undefined : index;
    }

    switch (ev.key) {
      case "ArrowDown":
        if (selectedIndex === undefined) {
          selectedIndex = 0;
        } else {
          selectedIndex = Math.min(selectedIndex + 1, displayedValues.length - 1);
        }
        ev.preventDefault();
        ev.stopPropagation();
        break;
      case "ArrowUp":
        if (selectedIndex === undefined) {
          selectedIndex = displayedValues.length - 1;
        } else {
          selectedIndex = Math.max(selectedIndex - 1, 0);
        }
        ev.preventDefault();
        ev.stopPropagation();
        break;
      case "Enter":
        if (selectedIndex !== undefined) {
          this.checkValue(displayedValues[selectedIndex]);
        }
        ev.stopPropagation();
        ev.preventDefault();
        break;
    }

    this.state.selectedValue =
      selectedIndex !== undefined ? displayedValues[selectedIndex].string : undefined;
    if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
      this.state.scrolledTo =
        this.state.selectedValue !== undefined
          ? { string: this.state.selectedValue, direction: ev.key === "ArrowUp" ? "top" : "bottom" }
          : undefined;
    }
  }

  clearScrolledToValue() {
    this.state.scrolledTo = undefined;
  }
}
