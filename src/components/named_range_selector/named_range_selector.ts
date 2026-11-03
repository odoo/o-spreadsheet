import { proxy, signal, usePlugin } from "@odoo/owl";
import { Action, ActionSpec, createActions } from "../../actions/action";
import { HIGHLIGHT_COLOR } from "../../constants";
import { rangeReference } from "../../helpers/references";
import { fuzzyLookup } from "../../helpers/search";
import {
  interactiveCreateNamedRange,
  interactiveUpdateNamedRange,
} from "../../helpers/ui/named_range_interactive";
import { zoneToXc } from "../../helpers/zones";
import { ElementFocusingPlugin } from "../../owl_plugins/element_focusing_plugin";
import { HighlightPlugin } from "../../owl_plugins/highlight_plugin";
import { IsSmallPlugin } from "../../owl_plugins/is_small_plugin";
import { NotificationPlugin } from "../../owl_plugins/notification_owl_plugin";
import { _t } from "../../translation";
import { CommandResult } from "../../types/commands";
import { Highlight } from "../../types/misc";
import { Range } from "../../types/range";
import { getElBoundingRect } from "../helpers/dom_helpers";
import { useElementFocusing } from "../helpers/element_focusing_hook";
import { ToolBarDropdownPlugin, useToolBarDropdownPlugin } from "../helpers/top_bar_tool_hook";
import { MenuPopover, MenuState } from "../menu_popover/menu_popover";
import { OSComponent } from "../os_component";
import { SidePanelPlugin } from "../side_panel/side_panel/side_panel_plugin";
import { TextInput } from "../text_input/text_input";

interface State extends Omit<MenuState, "isOpen"> {
  searchedText?: string;
}

export class NamedRangeSelector extends OSComponent {
  static template = "o-spreadsheet-NamedRangeSelector";
  static components = { TextInput, MenuPopover };

  private notification = usePlugin(NotificationPlugin);
  private isSmallPlugin = usePlugin(IsSmallPlugin);

  private elementFocusingPlugin = usePlugin(ElementFocusingPlugin);
  private sidePanelPlugin = usePlugin(SidePanelPlugin);

  topBarToolPlugin!: ToolBarDropdownPlugin;
  menuState = proxy<State>({ anchorRect: null, menuItems: [] });

  private namedRangeSelectorRef = signal.ref(HTMLElement);
  private inputRef = signal.ref(HTMLInputElement);

  setup() {
    this.topBarToolPlugin = useToolBarDropdownPlugin();
    this.elementFocusingPlugin = usePlugin(ElementFocusingPlugin);
    this.sidePanelPlugin = usePlugin(SidePanelPlugin);
    useElementFocusing("namedRangeSelector", this.exposeSelector.bind(this));
  }

  exposeSelector() {
    this.inputRef()!.focus();
    this.inputRef()!.select();
  }

  onInput(value: string) {
    this.menuState.searchedText = value || undefined;
    this.menuState.menuItems = this.getNamedRangeMenuItems();
  }

  changeInputValue(newValue: string) {
    this.stopEditingNamedRange();
    if (!newValue) {
      return;
    }
    newValue = newValue.replace(/ /g, "_");

    const sheetId = this.model().getters.getActiveSheetId();
    const selection = this.selectedZone;
    if (rangeReference.test(newValue)) {
      const range = this.model().getters.getRangeFromSheetXC(sheetId, newValue);
      this.navigateToRange(range);
      return;
    }

    const namedRange = this.model().getters.getNamedRange(newValue);
    if (namedRange) {
      this.navigateToRange(namedRange.range);
      return;
    }

    const namedRangeInZone = this.model().getters.getNamedRangeFromZone(sheetId, selection);
    if (!namedRangeInZone) {
      interactiveCreateNamedRange(this.spEnv, {
        name: newValue,
        ranges: [this.model().getters.getRangeDataFromZone(sheetId, selection)],
      });
    } else {
      interactiveUpdateNamedRange(this.spEnv, {
        newRangeName: newValue,
        oldRangeName: namedRangeInZone.name,
        ranges: [this.model().getters.getRangeData(namedRangeInZone.range)],
      });
    }
  }

  get inputValue() {
    const sheetId = this.model().getters.getActiveSheetId();
    const namedRange = this.model().getters.getNamedRangeFromZone(sheetId, this.selectedZone);
    return namedRange?.name || zoneToXc(this.selectedZone);
  }

  get selectedZone() {
    return this.model().getters.getSelectedZone();
  }

  openDropdown() {
    this.topBarToolPlugin.openDropdown();
    this.menuState.anchorRect = getElBoundingRect(this.namedRangeSelectorRef());
    this.menuState.menuItems = this.getNamedRangeMenuItems();
  }

  getNamedRangeMenuItems(): Action[] {
    let actionsSpecs: ActionSpec[] = [];
    for (const { name: name, range } of this.model().getters.getNamedRanges()) {
      const highlightProvider = {
        get highlights(): Highlight[] {
          return [{ range, color: HIGHLIGHT_COLOR, noFill: true }];
        },
      };
      actionsSpecs.push({
        name: name,
        execute: () => {
          this.navigateToRange(range);
          this.stopEditingNamedRange();
        },
        description: (env) => env.model().getters.getRangeString(range),
        icon: "o-spreadsheet-Icon.NAMED_RANGE",
        onStartHover: (env) => env.getPlugin(HighlightPlugin).register(highlightProvider),
        onStopHover: (env) => env.getPlugin(HighlightPlugin).unRegister(highlightProvider),
      });
    }

    if (this.menuState.searchedText) {
      actionsSpecs = fuzzyLookup(
        this.menuState.searchedText,
        actionsSpecs,
        (action) => action.name as string
      );
    }

    if (actionsSpecs.length > 0) {
      actionsSpecs.at(-1)!.separator = true;
    }

    if (!this.isSmallPlugin.isSmall()) {
      actionsSpecs.push({
        name: _t("Manage named ranges"),
        execute: () => {
          this.sidePanelPlugin.open("NamedRangesPanel", {});
          this.stopEditingNamedRange();
        },
        icon: "o-spreadsheet-Icon.COG",
      });
    }

    return createActions(actionsSpecs);
  }

  private stopEditingNamedRange() {
    this.menuState.searchedText = undefined;
    this.topBarToolPlugin.closeDropdowns();
    this.elementFocusingPlugin.focus("composer");
  }

  private navigateToRange(range: Range) {
    const { sheetId, zone } = range;
    const doesRangeExist = this.model().getters.checkRangesExistInSheet([range]);
    if (doesRangeExist !== CommandResult.Success) {
      this.notification.raiseError(
        _t(
          "The range you specified is outside of the sheet.\n\nIf you meant to create a named range, named range cannot have the same name as a cell reference. Please choose another name."
        )
      );
      return;
    }
    const activeSheetId = this.model().getters.getActiveSheetId();
    if (activeSheetId !== sheetId) {
      if (!this.model().getters.getSheet(sheetId).isVisible) {
        this.notification.notifyUser({
          text: _t("The sheet on which the range is defined is hidden."),
          type: "info",
          sticky: false,
        });
        return;
      }
      this.model().dispatch("ACTIVATE_SHEET", { sheetIdFrom: activeSheetId, sheetIdTo: sheetId });
    }

    // First select the bottom-right cell to try to scroll the sheet so that the whole range is visible
    this.model().selection.selectCell(zone.right, zone.bottom, {
      allowsHiddenSelection: true,
    });
    this.model().selection.selectZone(
      {
        cell: { col: zone.left, row: zone.top },
        zone,
      },
      { allowsHiddenSelection: true }
    );
  }

  get selectionKey(): string {
    const sheetId = this.model().getters.getActiveSheetId();
    return `${sheetId}-${zoneToXc(this.selectedZone)}`;
  }

  onInputFocused() {
    this.menuState.searchedText = undefined;
    this.openDropdown();
  }

  onInputBlur() {
    this.stopEditingNamedRange();
  }
}
