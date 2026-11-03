import { AnchorOffset, FigureSize, Getters } from "../../../types";
import { deepCopy } from "../../misc";

export function centerFigurePosition(getters: Getters, size: FigureSize): AnchorOffset {
  const { scrollX, scrollY } = getters.getActiveSheetScrollInfo();
  const dim = getters.getSheetViewDimension();
  const sheetSize = getters.getRect(getters.getSheetZone(getters.getActiveSheetId()));
  const minWidth = Math.min(dim.width, sheetSize.width);
  const minHeight = Math.min(dim.height, sheetSize.height);
  const posX = scrollX + Math.max(0, (minWidth - size.width) / 2);
  const posY = scrollY + Math.max(0, (minHeight - size.height) / 2);
  return getters.getPositionAnchorOffset({ x: posX, y: posY });
}

export function getMaxFigureSize(getters: Getters, figureSize: FigureSize): FigureSize {
  const size = deepCopy(figureSize);
  const dim = getters.getSheetViewDimension();
  const maxWidth = dim.width;
  const maxHeight = dim.height;
  if (size.width > maxWidth) {
    const ratio = maxWidth / size.width;
    size.width = maxWidth;
    size.height = size.height * ratio;
  }
  if (size.height > maxHeight) {
    const ratio = maxHeight / size.height;
    size.height = maxHeight;
    size.width = size.width * ratio;
  }
  return size;
}
