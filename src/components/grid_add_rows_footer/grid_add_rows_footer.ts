import { proxy, signal, useListener } from "@odoo/owl";
import { FOOTER_HEIGHT } from "../../constants";
import { usePluginButTheCorrectVersion } from "../../helpers/owl3_helpers";
import { DOMFocusableElementPlugin } from "../../owl_plugins/dom_focusable_element_plugin";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { _t } from "../../translation";
import { cssPropertiesToCss } from "../helpers/css";
import { OSComponent } from "../os_component";
import { ValidationMessages } from "../validation_messages/validation_messages";

export class GridAddRowsFooter extends OSComponent {
  static template = "o-spreadsheet-GridAddRowsFooter";
  static components = { ValidationMessages };

  private domFocusableElementPlugin = usePluginButTheCorrectVersion(DOMFocusableElementPlugin);
  private viewPlugin = usePluginButTheCorrectVersion(ViewportsPlugin);

  inputRef = signal.ref(HTMLInputElement);
  state = proxy({
    inputValue: "100",
    errorFlag: false,
  });

  setup() {
    useListener(window, "click", this.onExternalClick.bind(this), { capture: true });
  }

  get addRowsPosition() {
    const { scrollY } = this.viewPlugin.activeSheetScrollInfo;
    const { y, height } = this.viewPlugin.mainViewportRect;

    return cssPropertiesToCss({
      top: `${y + height - scrollY - FOOTER_HEIGHT}px`,
      height: `${FOOTER_HEIGHT}px`,
    });
  }

  get errorMessages() {
    return [_t("Please enter a number between 0 and 10000.")];
  }

  onKeydown(ev: KeyboardEvent) {
    if (ev.key.toUpperCase() === "ESCAPE") {
      this.focusDefaultElement();
    } else if (ev.key.toUpperCase() === "ENTER") {
      this.onConfirm();
    }
  }

  onInput(ev: InputEvent) {
    const value = (ev.target! as HTMLInputElement).value;
    this.state.inputValue = value;
    const quantity = Number(value);
    this.state.errorFlag = Number.isNaN(quantity) || quantity <= 0 || quantity > 10000;
  }

  onConfirm() {
    if (this.state.errorFlag) {
      return;
    }
    const quantity = Number(this.state.inputValue);
    const activeSheetId = this.viewPlugin.displayedSheetId();
    const rowNumber = this.model().getters.getNumberRows(activeSheetId);
    this.model().dispatch("ADD_COLUMNS_ROWS", {
      sheetId: activeSheetId,
      sheetName: this.model().getters.getSheetName(activeSheetId),
      position: "after",
      base: rowNumber - 1,
      quantity,
      dimension: "ROW",
    });
    this.focusDefaultElement();

    // After adding new rows, scroll down to the new last row
    const { scrollX } = this.viewPlugin.activeSheetScrollInfo;
    const { end } = this.model().getters.getRowDimensions(activeSheetId, rowNumber + quantity - 1);
    this.viewPlugin.setViewportOffset({ offsetX: scrollX, offsetY: end });
  }

  private onExternalClick(ev) {
    const inputEl = this.inputRef();
    if (inputEl !== document.activeElement || ev.target === inputEl) {
      return;
    }
    this.focusDefaultElement();
  }

  private focusDefaultElement() {
    if (document.activeElement === this.inputRef()) {
      this.domFocusableElementPlugin.focus();
    }
  }
}
