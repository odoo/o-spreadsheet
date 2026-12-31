import { Plugin } from "@odoo/owl";
import { UID } from "../../../types/misc";
import { SheetDOMScrollInfo } from "../../../types/rendering";

/**
 * Remembers the scroll of each carousel data view, so it is restored when the data
 * view is displayed again (carousel remounted or item selected again).
 */
export class CarouselScrollPlugin extends Plugin {
  private scrolls: Record<UID, Record<string, SheetDOMScrollInfo>> = {};

  saveScroll(carouselId: UID, dataViewKey: string, scroll: SheetDOMScrollInfo) {
    this.scrolls[carouselId] ??= {};
    this.scrolls[carouselId][dataViewKey] = scroll;
  }

  getScroll(carouselId: UID, dataViewKey: string): SheetDOMScrollInfo | undefined {
    return this.scrolls[carouselId]?.[dataViewKey];
  }
}
