import { Component, useExternalListener, useRef, useState } from "@odoo/owl";
import { Store, useStore } from "../../store_engine";
import { DOMFocusableElementStore } from "../../stores/DOM_focus_store";
import { _t } from "../../translation";
import { SpreadsheetChildEnv } from "../../types";
import { css, cssPropertiesToCss } from "../helpers";
import { ValidationMessages } from "../validation_messages/validation_messages";

css/* scss */ `
  .o-grid-add-rows {
    input.o-input {
      box-sizing: border-box;
      width: 60px;
      height: 30px;
    }

    .o-validation-error {
      display: inline-block !important;
      margin-top: 0;
      margin-left: 8px;
    }
  }
`;

interface Props {}

export class GridAddRowsFooter extends Component<Props, SpreadsheetChildEnv> {
  static template = "o-spreadsheet-GridAddRowsFooter";
  static props = {};
  static components = { ValidationMessages };

  private DOMFocusableElementStore!: Store<DOMFocusableElementStore>;

  inputRef = useRef<HTMLInputElement>("inputRef");
  state = useState({
    inputValue: "100",
  });

  setup() {
    this.DOMFocusableElementStore = useStore(DOMFocusableElementStore);
    useExternalListener(window, "click", this.onExternalClick, { capture: true });
  }

  get addRowsPosition() {
    const activeSheetId = this.env.model.getters.getActiveSheetId();
    const numberOfRows = this.env.model.getters.getNumberRows(activeSheetId);
    const { scrollY } = this.env.model.getters.getActiveSheetScrollInfo();
    const rowDimensions = this.env.model.getters.getRowDimensions(activeSheetId, numberOfRows - 1);
    const top = rowDimensions.end - scrollY;

    return cssPropertiesToCss({
      top: `${top}px`,
    });
  }

  get errorMessages() {
    if (!this.isInputValid) {
      return [_t("Please enter a number between 0 and 10000.")];
    } else if (this.allowedQuantity === 0) {
      return [_t("You cannot add more rows.")];
    } else if (this.quantity > this.allowedQuantity) {
      return [_t("You can only add up to %s rows.", this.allowedQuantity)];
    }
    return [];
  }

  onKeydown(ev: KeyboardEvent) {
    if (ev.key.toUpperCase() === "ESCAPE") {
      this.focusDefaultElement();
    } else if (ev.key.toUpperCase() === "ENTER") {
      this.onConfirm();
    }
  }

  get quantity() {
    return Number(this.state.inputValue);
  }

  get isInputValid() {
    return !Number.isNaN(this.quantity) && this.quantity > 0 && this.quantity <= 10000;
  }

  get allowedQuantity() {
    const sheetId = this.env.model.getters.getActiveSheetId();
    return this.env.model.getters.getAllowedQuantityForAddingHeaders(sheetId, "ROW");
  }

  get hasError() {
    return !this.isInputValid || this.quantity > this.allowedQuantity;
  }

  onInput(ev: InputEvent) {
    const value = (ev.target! as HTMLInputElement).value;
    this.state.inputValue = value;
  }

  onConfirm() {
    if (this.hasError) {
      return;
    }
    const activeSheetId = this.env.model.getters.getActiveSheetId();
    const rowNumber = this.env.model.getters.getNumberRows(activeSheetId);
    this.env.model.dispatch("ADD_COLUMNS_ROWS", {
      sheetId: activeSheetId,
      position: "after",
      base: rowNumber - 1,
      quantity: this.quantity,
      dimension: "ROW",
    });
    this.focusDefaultElement();

    // After adding new rows, scroll down to the new last row
    const { scrollX } = this.env.model.getters.getActiveSheetDOMScrollInfo();
    const { end } = this.env.model.getters.getRowDimensions(
      activeSheetId,
      rowNumber + this.quantity - 1
    );
    this.env.model.dispatch("SET_VIEWPORT_OFFSET", {
      offsetX: scrollX,
      offsetY: end,
    });
  }

  private onExternalClick(ev) {
    if (this.inputRef.el !== document.activeElement || ev.target === this.inputRef.el) {
      return;
    }
    this.focusDefaultElement();
  }

  private focusDefaultElement() {
    if (document.activeElement === this.inputRef.el) {
      this.DOMFocusableElementStore.focus();
    }
  }
}
