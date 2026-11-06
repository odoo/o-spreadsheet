import { OwlPluginWithModel } from "../../../owl_plugins/owl_plugin_with_model";
import { Command } from "../../../types/commands";
import { UID } from "../../../types/misc";
import { SheetDOMScrollInfo } from "../../../types/rendering";

interface DataViewScroll {
  itemIndex: number;
  scroll: SheetDOMScrollInfo;
}

/**
 * Scroll of each carousel's active data view, kept while the carousel is unmounted
 * (e.g. scrolled out of the grid viewport). Only restored for the item it was saved for.
 */
export class CarouselScrollPlugin extends OwlPluginWithModel {
  private scrolls: Record<UID, DataViewScroll> = {};

  protected handle(cmd: Command) {
    switch (cmd.type) {
      case "UPDATE_CAROUSEL_ACTIVE_ITEM":
        if (this.scrolls[cmd.carouselId]?.itemIndex !== cmd.itemIndex) {
          delete this.scrolls[cmd.carouselId];
        }
        break;
      case "DELETE_FIGURE":
        delete this.scrolls[cmd.figureId];
        break;
    }
  }

  saveScroll(carouselId: UID, itemIndex: number, scroll: SheetDOMScrollInfo) {
    this.scrolls[carouselId] = { itemIndex, scroll };
  }

  getScroll(carouselId: UID, itemIndex: number): SheetDOMScrollInfo | undefined {
    const saved = this.scrolls[carouselId];
    return saved?.itemIndex === itemIndex ? saved.scroll : undefined;
  }
}
