import { FIGURE_ID_SPLITTER } from "../../constants";
import { haveSameNumberOfCols } from "../../helpers/zones";
import {
  CommandResult,
  CreateCarouselCommand,
  DeleteFigureCommand,
  UpdateCarouselCommand,
} from "../../types/commands";
import { Carousel, CarouselData, CarouselItem, CarouselItemData } from "../../types/figure";
import { RangeAdapterFunctions, UID } from "../../types/misc";
import { WorkbookData } from "../../types/workbook_data";
import { CorePlugin } from "../core_plugin";
import { ChartPlugin } from "./chart";
import { FigurePlugin } from "./figures";

interface CarouselState {
  readonly carousels: Record<UID, Record<UID, Carousel | undefined> | undefined>;
}

export class CarouselPlugin
  extends CorePlugin<typeof CarouselPlugin, CarouselState>
  implements CarouselState
{
  static readonly dependencies = [FigurePlugin, ChartPlugin] as const;
  static getters = ["getCarousel", "doesCarouselExist", "carouselToCarouselData"] as const;
  static commands = ["CREATE_CAROUSEL", "UPDATE_CAROUSEL"] as const;
  readonly carousels: Record<UID, Record<UID, Carousel | undefined> | undefined> = {};

  validators = {
    "*CarouselPluginCommands": this.getters.isSheetCommandValid,
    CREATE_CAROUSEL: this.checkCreateCarousel,
    UPDATE_CAROUSEL: this.checkUpdateCarousel,
  };

  handlers = {
    DELETE_FIGURE: this.onDeleteFigure,
    CREATE_CAROUSEL: this.onCreateCarousel,
    UPDATE_CAROUSEL: this.onUpdateCarousel,
    DUPLICATE_SHEET: this.onDuplicateSheet,
    DELETE_SHEET: this.onDeleteSheet,
  };

  private onDeleteSheet(cmd: { sheetId: UID }) {
    this.history.update("carousels", cmd.sheetId, undefined);
  }

  private onDuplicateSheet(cmd: { sheetId: UID; sheetIdTo: UID }) {
    const sheetFiguresFrom = this.getters.getFigures(cmd.sheetId);
    for (const fig of sheetFiguresFrom) {
      if (fig.tag === "carousel") {
        const figureIdBase = fig.id.split(FIGURE_ID_SPLITTER).pop();
        const duplicatedFigureId = `${cmd.sheetIdTo}${FIGURE_ID_SPLITTER}${figureIdBase}`;
        const carousel = this.getCarousel(fig.id);
        if (carousel) {
          const size = { width: fig.width, height: fig.height };
          const carouselData = this.carouselToCarouselData(carousel);
          this.dispatch("CREATE_CAROUSEL", {
            sheetId: cmd.sheetIdTo,
            figureId: duplicatedFigureId,
            offset: fig.offset,
            col: fig.col,
            row: fig.row,
            size,
            definition: {
              ...carouselData,
              items: carouselData.items.map((item): CarouselItemData => {
                if (item.type === "carouselDataView") {
                  return { ...item };
                }
                const chartIdBase = item.chartId.split(FIGURE_ID_SPLITTER).pop();
                const newChartId = `${cmd.sheetIdTo}${FIGURE_ID_SPLITTER}${chartIdBase}`;
                return { ...item, chartId: newChartId };
              }),
            },
          });
        }
      }
    }
  }

  private onUpdateCarousel(cmd: UpdateCarouselCommand) {
    this.removeDeletedCharts(cmd, this.getCarousel(cmd.figureId).items);
    const carousel = this.carouselDataToCarousel(cmd.definition);
    this.history.update("carousels", cmd.sheetId, cmd.figureId, carousel);
  }

  private onCreateCarousel(cmd: CreateCarouselCommand) {
    if (!this.getters.getFigure(cmd.sheetId, cmd.figureId)) {
      this.dispatch("CREATE_FIGURE", { ...cmd, tag: "carousel" });
    }
    const carousel = this.carouselDataToCarousel(cmd.definition);
    this.history.update("carousels", cmd.sheetId, cmd.figureId, carousel);
  }

  private onDeleteFigure(cmd: DeleteFigureCommand) {
    this.history.update("carousels", cmd.sheetId, cmd.figureId, undefined);
  }

  adaptRanges(rangeAdapterFunctions: RangeAdapterFunctions): void {
    for (const sheetId in this.carousels) {
      for (const figureId in this.carousels[sheetId] || []) {
        const carousel = this.carousels[sheetId]?.[figureId];
        if (!carousel) {
          continue;
        }
        for (let i = 0; i < carousel.items.length; i++) {
          const item = carousel.items[i];
          if (item.type === "carouselDataView" && item.range) {
            const change = rangeAdapterFunctions.applyChange(item.range);
            if (change.changeType === "REMOVE") {
              const newItem = { ...item, range: undefined, columnWeights: undefined };
              this.history.update("carousels", sheetId, figureId, "items", i, newItem);
              continue;
            } else {
              const columnWeights = haveSameNumberOfCols(item.range.zone, change.range.zone)
                ? item.columnWeights
                : undefined;
              const newItem = { ...item, range: change.range, columnWeights };
              this.history.update("carousels", sheetId, figureId, "items", i, newItem);
            }
          }
        }
      }
    }
  }

  private checkCreateCarousel(cmd: CreateCarouselCommand) {
    if (this.getters.getFigure(cmd.sheetId, cmd.figureId)) {
      return CommandResult.DuplicatedFigureId;
    }
    if (!this.areDataViewRangesValid(cmd.definition.items)) {
      return CommandResult.InvalidRange;
    }
    return CommandResult.Success;
  }

  private checkUpdateCarousel(cmd: UpdateCarouselCommand) {
    if (!this.carousels[cmd.sheetId]?.[cmd.figureId]) {
      return CommandResult.InvalidFigureId;
    }
    if (!this.areDataViewRangesValid(cmd.definition.items)) {
      return CommandResult.InvalidRange;
    }
    for (const item of cmd.definition.items) {
      if (item.type === "chart" && !this.getters.getChart(item.chartId)) {
        return CommandResult.ChartDoesNotExist;
      }
    }
    return CommandResult.Success;
  }

  doesCarouselExist(figureId: UID): boolean {
    for (const sheetId in this.carousels) {
      if (this.carousels[sheetId]?.[figureId]) {
        return true;
      }
    }
    return false;
  }

  getCarousel(figureId: UID): Carousel {
    for (const sheetId in this.carousels) {
      if (this.carousels[sheetId]?.[figureId]) {
        return this.carousels[sheetId][figureId];
      }
    }
    throw new Error(`There is no carousel with the given figureId: ${figureId}`);
  }

  private removeDeletedCharts(cmd: UpdateCarouselCommand, oldItems: CarouselItem[]) {
    const newChartIds = new Set(
      cmd.definition.items.filter((item) => item.type === "chart").map((item) => item.chartId)
    );

    for (const item of oldItems) {
      if (item.type === "chart" && !newChartIds.has(item.chartId)) {
        this.dispatch("DELETE_CHART", { chartId: item.chartId, sheetId: cmd.sheetId });
      }
    }
  }

  private carouselDataToCarousel(carouselData: CarouselData): Carousel {
    return {
      title: carouselData.title,
      items: carouselData.items.map((item) => {
        if (item.type === "carouselDataView") {
          return {
            type: "carouselDataView",
            title: item.title,
            range: item.rangeData ? this.getters.getRangeFromRangeData(item.rangeData) : undefined,
            columnWeights: item.columnWeights,
          };
        }
        return item;
      }),
    };
  }

  carouselToCarouselData(carousel: Carousel): CarouselData {
    return {
      title: carousel.title,
      items: carousel.items.map((item) => {
        if (item.type === "carouselDataView") {
          return {
            type: "carouselDataView",
            title: item.title,
            rangeData: item.range ? this.getters.getRangeData(item.range) : undefined,
            columnWeights: item.columnWeights,
          };
        }
        return item;
      }),
    };
  }

  private areDataViewRangesValid(items: CarouselItemData[]): boolean {
    for (const item of items) {
      if (item.type === "carouselDataView" && item.rangeData) {
        const range = this.getters.getRangeFromRangeData(item.rangeData);
        if (range.invalidXc || range.invalidSheetName) {
          return false;
        }
        const rangeExists = this.getters.checkRangesExistInSheet([range]);
        if (rangeExists !== CommandResult.Success) {
          return false;
        }
      }
    }

    return true;
  }

  import(data: WorkbookData) {
    for (const sheet of data.sheets) {
      const carousels = (sheet.figures || []).filter((figure) => figure.tag === "carousel");
      for (const figure of carousels) {
        const carousel = this.carouselDataToCarousel(figure.data);
        this.history.update("carousels", sheet.id, figure.id, carousel);
      }
    }
  }

  export(data: WorkbookData) {
    for (const sheet of data.sheets) {
      const carousels = sheet.figures.filter((figure) => figure.tag === "carousel");
      for (const carouselData of carousels) {
        const carousel = this.carousels[sheet.id]?.[carouselData.id];
        if (carousel) {
          const carouselDefinition = this.carouselToCarouselData(carousel);
          carouselData.data = { ...carouselData.data, ...carouselDefinition };
        }
      }
    }
  }
}
