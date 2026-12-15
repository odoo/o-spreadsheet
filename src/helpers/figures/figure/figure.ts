import { Position, UID } from "../../..";
import type { Model } from "../../../model";
import { ViewportsPlugin } from "../../../owl_plugins/viewports_owl_plugin";
import { DispatchResult, UpdateFiguresPayload } from "../../../types/commands";
import { AnchorOffset, Figure, FigureSize } from "../../../types/figure";
import { Getters } from "../../../types/getters";
import { SpreadsheetActionEnv } from "../../../types/spreadsheet_env";
import { deepCopy } from "../../misc";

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

/**
 * Delete the given figures in a single history step.
 */
export function deleteFigures(model: Model, args: { sheetId: UID; figureIds: UID[] }) {
  return model.dispatchScope({
    execute: (model, { sheetId, figureIds }) => {
      for (const figureId of figureIds) {
        const result = model.canDispatch("DELETE_FIGURE", { sheetId, figureId });
        if (!result.isSuccessful) {
          return result;
        }
      }
      for (const figureId of figureIds) {
        model.dispatch("DELETE_FIGURE", { sheetId, figureId });
      }
      return DispatchResult.Success;
    },
    initialArgs: args,
  });
}

/**
 * Update the given figures in a single history step.
 */
export function updateFigures(model: Model, figures: UpdateFiguresPayload[]) {
  return model.dispatchScope({
    execute: (model, figures) => {
      for (const figure of figures) {
        const result = model.canDispatch("UPDATE_FIGURE", figure);
        if (!result.isSuccessful) {
          return result;
        }
      }
      for (const figure of figures) {
        model.dispatch("UPDATE_FIGURE", figure);
      }
      return DispatchResult.Success;
    },
    initialArgs: figures,
  });
}
