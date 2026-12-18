import { addNewDataViewToCarousel } from "../helpers/figures/figure/figure";
import { UuidGenerator } from "../helpers/uuid";
import {
  ClipboardCellData,
  ClipboardOptions,
  ClipboardPasteTarget,
  ClipboardPositions,
} from "../types/clipboard";
import { UID, Zone } from "../types/misc";
import { ClipboardHandler } from "./abstract_clipboard_handler";

export class ZoneClipboardHandler extends ClipboardHandler<Zone[]> {
  copy(data: ClipboardCellData): Zone[] | undefined {
    return data.clippedZones;
  }

  paste(
    target: ClipboardPasteTarget,
    content: Zone[],
    options: ClipboardOptions,
    positions: ClipboardPositions
  ) {
    const sheetId = positions.sheetId;
    if (options.isCutOperation && sheetId) {
      const selection = target.zones[0];
      this.dispatch("MOVE_RANGES", {
        target: content,
        sheetId,
        sheetName: this.getters.getSheetName(sheetId),
        targetSheetId: target.sheetId,
        col: selection.left,
        row: selection.top,
      });
    }
  }

  pasteIntoFigure(
    target: ClipboardPasteTarget,
    content: Zone[],
    options: ClipboardOptions,
    positions: ClipboardPositions
  ) {
    const targetFigureId = options.targetFigureId;
    if (!targetFigureId) {
      throw new Error("No target figure id provided for pasting into figure.");
    }
    const zone = content[0];
    const originSheetId = positions.sheetId;
    const targetSheetId = this.getters.getActiveSheetId();
    const targetFigure = this.getters.getFigure(targetSheetId, targetFigureId);
    let carouselId: UID;
    switch (targetFigure?.tag) {
      case "carousel":
        carouselId = targetFigureId;
        break;
      case "chart": {
        const chartId = this.getters.getChartIdFromFigureId(targetFigureId);
        if (!chartId) {
          throw new Error(`No chart for the given figure id: ${targetFigureId}`);
        }
        carouselId = UuidGenerator.smallUuid();
        this.dispatch("MERGE_CHART_FIGURES_INTO_CAROUSEL", {
          sheetId: targetSheetId,
          baseFigureId: targetFigureId,
          chartFigureIds: [targetFigureId],
          newCarouselId: carouselId,
        });
        break;
      }
      default:
        throw new Error(`Cannot paste into figure of type ${targetFigure?.tag}`);
    }
    const range = this.getters.getRangeFromZone(originSheetId, zone);
    addNewDataViewToCarousel(range, carouselId, targetSheetId, this.getters, this.dispatch);
    this.dispatch("SELECT_FIGURE", { figureId: carouselId });
  }
}
