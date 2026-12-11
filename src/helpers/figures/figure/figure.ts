import { ChartDefinition, CommandDispatcher, Position, UID } from "../../..";
import { ViewportsPlugin } from "../../../owl_plugins/viewports_owl_plugin";
import { AnchorOffset, CarouselItem, Figure, FigureSize } from "../../../types/figure";
import { Getters } from "../../../types/getters";
import { Range } from "../../../types/range";
import { SpreadsheetActionEnv } from "../../../types/spreadsheet_env";
import { deepCopy } from "../../misc";
import { UuidGenerator } from "../../uuid";

const MAX_FIGURE_WIDTH = 1000;
const MAX_FIGURE_HEIGHT = 1000;

export function centerFigurePosition(env: SpreadsheetActionEnv, size: FigureSize): AnchorOffset {
  const viewPlugin = env.getPlugin(ViewportsPlugin);
  const { scrollX, scrollY } = viewPlugin.activeSheetScrollInfo;
  const dim = viewPlugin.sheetViewDimension;

  const posX = scrollX + Math.max(0, (dim.width - size.width) / 2);
  const posY = scrollY + Math.max(0, (dim.height - size.height) / 2);
  const sheetId = env.model().getters.getActiveSheetId();
  return viewPlugin.viewports().getPositionAnchorOffset(sheetId, { x: posX, y: posY });
}

export function getMaxFigureSize(figureSize: FigureSize): FigureSize {
  const size = deepCopy(figureSize);
  if (size.width > MAX_FIGURE_WIDTH) {
    const ratio = MAX_FIGURE_WIDTH / size.width;
    size.width = MAX_FIGURE_WIDTH;
    size.height = size.height * ratio;
  }
  if (size.height > MAX_FIGURE_HEIGHT) {
    const ratio = MAX_FIGURE_HEIGHT / size.height;
    size.height = MAX_FIGURE_HEIGHT;
    size.width = size.width * ratio;
  }
  return size;
}

/*
 * Return col, row and offset where offset is within the cell at col/row
 * keeping the position similar
 */
export function boundColRowOffsetInSheet(
  getters: Getters,
  sheetId: UID,
  position: Position,
  figure: Figure
) {
  const maxPosition = getters.getMaxAnchorOffset(sheetId, figure.height, figure.width);
  let { col, row } = position;
  const offset = { ...figure.offset };
  for (
    let colSize = getters.getColSize(sheetId, col);
    offset.x > colSize;
    colSize = getters.getColSize(sheetId, col)
  ) {
    col += 1;
    offset.x -= colSize;
  }
  if (col > maxPosition.col) {
    col = maxPosition.col;
    offset.x = maxPosition.offset.x;
  }
  for (
    let rowSize = getters.getRowSize(sheetId, row);
    offset.y > rowSize;
    rowSize = getters.getRowSize(sheetId, row)
  ) {
    row += 1;
    offset.y -= rowSize;
  }
  if (row > maxPosition.row) {
    row = maxPosition.row;
    offset.y = maxPosition.offset.y;
  }
  return { col, row, offset };
}

export function addNewChartToFigure(
  chartDefinition: ChartDefinition,
  targetFigure: Figure,
  sheetId: UID,
  newCarouselId: UID,
  dispatch: CommandDispatcher["dispatch"]
) {
  const newChartId = UuidGenerator.smallUuid();
  if (targetFigure.tag === "carousel") {
    dispatch("ADD_NEW_CHART_TO_CAROUSEL", {
      sheetId,
      carouselId: targetFigure.id,
      newChartId,
      chartDefinition,
    });
  } else if (targetFigure.tag === "chart") {
    dispatch("CREATE_CHART_AND_MERGE_INTO_CAROUSEL", {
      newChartId,
      sheetId,
      chartDefinition,
      baseFigureId: targetFigure.id,
      newCarouselId,
    });
  } else {
    throw new Error(`Cannot add chart to figure with tag ${targetFigure.tag}`);
  }
}

export function addNewDataViewToCarousel(
  range: Range,
  carouselId: UID,
  carouselSheetId: UID,
  getters: Getters,
  dispatch: CommandDispatcher["dispatch"]
) {
  const carousel = getters.getCarousel(carouselId);
  const newItem: CarouselItem = {
    type: "carouselDataView",
    range,
  };
  dispatch("UPDATE_CAROUSEL", {
    figureId: carouselId,
    sheetId: carouselSheetId,
    definition: getters.carouselToCarouselData({
      ...carousel,
      items: [...carousel.items, newItem],
    }),
  });
  dispatch("UPDATE_CAROUSEL_ACTIVE_ITEM", {
    carouselId,
    sheetId: carouselSheetId,
    itemIndex: carousel.items.length,
  });
}
