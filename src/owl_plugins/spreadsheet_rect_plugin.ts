import { Plugin, shallowEqual, signal, types, useConfig } from "@odoo/owl";
import { getBoundingRectAsPOJO } from "../components/helpers/dom_helpers";
import { Rect } from "../types/rendering";

export class SpreadsheetRectPlugin extends Plugin {
  private spreadsheetRef = useConfig("spreadsheetRef", types.signal<HTMLElement | null>());

  rect = signal<Rect>({ x: 0, y: 0, width: 0, height: 0 }, { equals: shallowEqual });

  updateRect() {
    const el = this.spreadsheetRef();
    if (el) {
      this.rect.set(getBoundingRectAsPOJO(el));
    }
  }
}
