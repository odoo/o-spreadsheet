import {
  onMounted,
  onPatched,
  onWillUnmount,
  PluginInstance,
  proxy,
  signal,
  useListener,
  usePlugin,
  useProps,
} from "@odoo/owl";
import { throttle } from "../../../helpers/misc";
import { provideAndUsePlugin } from "../../../helpers/owl3_helpers";
import { interactiveRenameSheet } from "../../../helpers/ui/sheet_interactive";
import { useLayoutEffect } from "../../../owl3_compatibility_layer";
import { DOMFocusableElementPlugin } from "../../../owl_plugins/dom_focusable_element_plugin";
import { MenuItemRegistry } from "../../../registries/menu_items_registry";
import { getSheetMenuRegistry } from "../../../registries/menus/sheet_menu_registry";
import { Command, CommandResult, DispatchResult, isSheetDependent } from "../../../types/commands";
import { UID } from "../../../types/misc";
import { Rect } from "../../../types/rendering";
import { Ripple } from "../../animation/ripple";
import { ColorPicker } from "../../color_picker/color_picker";
import { cssPropertiesToCss } from "../../helpers/css";
import { getElBoundingRect, isMobileOS } from "../../helpers/dom_helpers";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { BottomBarSheetHoverPlugin } from "./bottom_bar_sheet_hover_owl_plugin";

interface State {
  isEditing: boolean;
  openedPicker: "tabColor" | "backgroundColor" | undefined;
  currentPickerColor?: string;
}

/** Damped head-shake of the lock icon, played when an edit is refused on a locked sheet. */
const LOCK_WIGGLE_ANIMATION: [Keyframe[], KeyframeAnimationOptions] = [
  [
    { transform: "rotate(0) scale(1)" },
    { transform: "rotate(-18deg) scale(1.8)", offset: 0.12 },
    { transform: "rotate(16deg) scale(1.7)", offset: 0.28 },
    { transform: "rotate(-14deg) scale(1.55)", offset: 0.44 },
    { transform: "rotate(11deg) scale(1.4)", offset: 0.6 },
    { transform: "rotate(-7deg) scale(1.25)", offset: 0.76 },
    { transform: "rotate(4deg) scale(1.1)", offset: 0.88 },
    { transform: "rotate(0) scale(1)" },
  ],
  { duration: 600, easing: "ease-in-out" },
];

export class BottomBarSheet extends OSComponent {
  static template = "o-spreadsheet-BottomBarSheet";
  static components = { Ripple, ColorPicker };
  protected props = useProps({
    sheetId: types.string(),
    openContextMenu: types.function<(registry: MenuItemRegistry, ev: MouseEvent) => void>(),
    style: types.string().optional(""),
    onMouseDown: types.function<(ev: PointerEvent) => void>().optional(() => () => {}),
  });

  private state = proxy<State>({ isEditing: false, openedPicker: undefined });

  private sheetDivRef = signal.ref();
  private lockIconRef = signal.ref();
  private sheetNameRef = signal.ref();

  private editionState: "initializing" | "editing" = "initializing";
  private animateLockedSheet!: () => Promise<Animation | undefined> | undefined;

  private domFocusableElementPlugin = usePlugin(DOMFocusableElementPlugin);
  private hoverSheetPlugin!: PluginInstance<typeof BottomBarSheetHoverPlugin>;

  private sheetHoverTimeoutId: ReturnType<typeof setTimeout> | undefined;

  setup() {
    useListener(window, "click", this.onExternalClick.bind(this), { capture: true });

    // Subscribe BottomBarSheet to isEditing so onPatched fires when it changes.
    // (Without this, isEditing is read inside Ripple's slot render, which subscribes
    // Ripple's signalComputation instead of ours, so our onPatched never fires.)
    useLayoutEffect(
      () => {},
      () => [this.state.isEditing]
    );

    onPatched(() => {
      if (this.sheetNameRef() && this.state.isEditing && this.editionState === "initializing") {
        this.editionState = "editing";
        this.focusInputAndSelectContent();
      }
    });

    useLayoutEffect(
      (sheetId: UID) => {
        if (this.props.sheetId === sheetId) {
          this.scrollToSheet();
        }
      },
      () => [this.model().getters.getActiveSheetId()]
    );

    this.animateLockedSheet = throttle(() => {
      const lockIcon = this.lockIconRef();
      if (!lockIcon) {
        return;
      }
      lockIcon.classList.add("o-sheet-locked-denied");
      const animation = lockIcon.animate(...LOCK_WIGGLE_ANIMATION);
      return animation.finished.finally(() => lockIcon.classList.remove("o-sheet-locked-denied"));
    }, 1000);
    this.hoverSheetPlugin = provideAndUsePlugin(BottomBarSheetHoverPlugin, {
      animateLockedSheet: this.animateLockedSheet,
    });
    onMounted(() => {
      this.model().on(
        "command-rejected",
        this,
        async ({ command, result }: { command: Command; result: DispatchResult }) => {
          if (result.isCancelledBecause(CommandResult.SheetLocked)) {
            if (
              !command ||
              (!isSheetDependent(command) && this.isSheetActive) ||
              (isSheetDependent(command) && command.sheetId === this.props.sheetId)
            ) {
              this.scrollToSheet();
              await this.animateLockedSheet();
            }
          }
        }
      );
    });
    onWillUnmount(() => {
      this.model().off("command-rejected", this);
    });
  }

  onExternalClick(ev: MouseEvent) {
    const target = ev.target as HTMLElement;
    if (!target.closest(".o-color-picker")) {
      this.state.openedPicker = undefined;
    }
  }

  private focusInputAndSelectContent() {
    const el = this.sheetNameRef();
    if (!this.state.isEditing || !el) {
      return;
    }

    el.focus();
    const selection = window.getSelection();
    if (selection && el.firstChild) {
      selection.setBaseAndExtent(el.firstChild, 0, el.firstChild, el.textContent?.length || 0);
    }
  }

  private scrollToSheet() {
    this.sheetDivRef()?.scrollIntoView?.({
      behavior: "smooth",
      inline: "nearest",
    });
  }

  onFocusOut() {
    if (this.state.isEditing && this.editionState !== "initializing") {
      this.stopEdition();
    }
  }

  onClick() {
    if (!isMobileOS()) {
      return;
    }
    this.activateSheet();
  }

  onMouseDown(ev: PointerEvent) {
    if (isMobileOS()) {
      return;
    }
    this.activateSheet();
    this.props.onMouseDown(ev);
  }

  onMouseEnter() {
    this.sheetHoverTimeoutId = setTimeout(() => {
      this.hoverSheetPlugin.hoverSheet(this.props.sheetId);
    }, 200);
  }

  onMouseLeave() {
    if (this.sheetHoverTimeoutId) {
      window.clearTimeout(this.sheetHoverTimeoutId);
      this.sheetHoverTimeoutId = undefined;
    }
    this.hoverSheetPlugin.stopHoverSheet(this.props.sheetId);
  }

  onFillAnimationEnd() {
    this.hoverSheetPlugin.onSheetHoverAnimationEnd(this.props.sheetId);
  }

  private activateSheet() {
    this.model().dispatch("ACTIVATE_SHEET", {
      sheetIdFrom: this.model().getters.getActiveSheetId(),
      sheetIdTo: this.props.sheetId,
    });
    this.scrollToSheet();
  }

  onDblClick() {
    if (this.model().getters.isReadonly() || this.isSheetLocked) {
      return;
    }
    this.startEdition();
  }

  onKeyDown(ev: KeyboardEvent) {
    if (!this.state.isEditing) {
      return;
    }
    if (ev.key === "Enter") {
      ev.preventDefault();
      this.stopEdition();
      this.domFocusableElementPlugin.focus();
    }
    if (ev.key === "Escape") {
      this.cancelEdition();
      this.domFocusableElementPlugin.focus();
    }
  }

  onMouseEventSheetName(ev: MouseEvent) {
    if (this.state.isEditing) {
      ev.stopPropagation();
    }
  }

  private startEdition() {
    this.state.isEditing = true;
    this.editionState = "initializing";
  }

  private stopEdition() {
    if (!this.state.isEditing || !this.sheetNameRef()) {
      return;
    }

    this.state.isEditing = false;
    this.editionState = "initializing";
    this.sheetNameRef()?.blur();

    const inputValue = this.getInputContent() || "";

    interactiveRenameSheet(this.spEnv, this.props.sheetId, inputValue, () => this.startEdition());
  }

  private cancelEdition() {
    this.state.isEditing = false;
    this.editionState = "initializing";
    this.sheetNameRef()?.blur();
    this.setInputContent(this.sheetName);
  }

  onIconClick(ev: MouseEvent) {
    if (!this.isSheetActive) {
      this.activateSheet();
    }
    this.props.openContextMenu(this.contextMenuRegistry, ev);
  }

  onContextMenu(ev: MouseEvent) {
    if ((ev.target as HTMLElement).isContentEditable) {
      return;
    }
    if (this.hoverSheetPlugin.isDraggingFigure()) {
      ev.preventDefault();
      return;
    }
    if (!this.isSheetActive) {
      this.activateSheet();
    }
    ev.preventDefault();
    this.props.openContextMenu(this.contextMenuRegistry, ev);
  }

  private getInputContent(): string | undefined | null {
    return this.sheetNameRef()?.textContent;
  }

  private setInputContent(content: string) {
    const el = this.sheetNameRef();
    if (el) {
      el.textContent = content;
    }
  }

  onColorPicked(color: string) {
    if (this.state.openedPicker === "tabColor") {
      this.model().dispatch("COLOR_SHEET", { sheetId: this.props.sheetId, color });
    } else if (this.state.openedPicker === "backgroundColor") {
      this.model().dispatch("SET_SHEET_BACKGROUND_COLOR", { sheetId: this.props.sheetId, color });
    }
    this.state.openedPicker = undefined;
  }

  get colorPickerAnchorRect(): Rect {
    const button = this.sheetDivRef();
    return getElBoundingRect(button);
  }

  get contextMenuRegistry() {
    const sheet = this.model().getters.getSheet(this.props.sheetId);
    return getSheetMenuRegistry({
      renameSheetCallback: () => {
        this.scrollToSheet();
        this.startEdition();
      },
      openSheetTabColorPickerCallback: () => {
        this.state.openedPicker = "tabColor";
        this.state.currentPickerColor = sheet.color;
      },
      openSheetBackgroundColorPickerCallback: () => {
        this.state.openedPicker = "backgroundColor";
        this.state.currentPickerColor = sheet.backgroundColor;
      },
    });
  }

  get isSheetActive() {
    return this.model().getters.getActiveSheetId() === this.props.sheetId;
  }

  get sheetName() {
    return this.model().getters.getSheetName(this.props.sheetId);
  }

  get sheetColorStyle() {
    const color = this.model().getters.getSheet(this.props.sheetId).color || "";
    return cssPropertiesToCss({ background: color });
  }

  get isSheetLocked() {
    return this.model().getters.isSheetLocked(this.props.sheetId);
  }

  get hasFillAnimation() {
    return this.hoverSheetPlugin.shouldRunAnimationOnSheetHover(this.props.sheetId);
  }
}
