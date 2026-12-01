import { onWillUnmount, useOnChange } from "@odoo/owl";
import { MAX_DELAY } from "../../helpers/edge_scrolling";
import { usePluginButTheCorrectVersion } from "../../helpers/owl3_helpers";
import { ModelPlugin } from "../../owl_plugins/model_owl_plugin";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { HeaderIndex, Pixel } from "../../types/misc";
import { SpreadsheetActionEnv } from "../../types/spreadsheet_env";
import { gridOverlayPosition } from "./dom_helpers";
import { startDnd } from "./drag_and_drop";

export type DnDDirection = "all" | "vertical" | "horizontal";

/**
 * Function to be used during a pointerdown event, this function allows to
 * perform actions related to the pointermove and pointerup events and adjusts the viewport
 * when the new position related to the pointermove event is outside of it.
 * Among inputs are two callback functions. First intended for actions performed during
 * the pointermove event, it receives as parameters the current position of the pointermove
 * (occurrence of the current column and the current row). Second intended for actions
 * performed during the pointerup event.
 */
export function useDragAndDropBeyondTheViewport(env: SpreadsheetActionEnv) {
  let timeOutId: any = null;
  let currentEv: PointerEvent;
  let previousEvClientPosition: { clientX: number; clientY: number };
  let startingX: number;
  let startingY: number;
  let scrollDirection: DnDDirection = "all";
  const modelPlugin = usePluginButTheCorrectVersion(ModelPlugin);
  const model = modelPlugin.model();
  const viewPlugin = env.getPlugin(ViewportsPlugin);
  const zoomPlugin = usePluginButTheCorrectVersion(ZoomPlugin);

  const blockKeyboard = (ev: KeyboardEvent) => ev.preventDefault();
  const cleanUpBlockKeyboard = () =>
    removeEventListener("keydown", blockKeyboard, { capture: true });

  let cleanUpFns: (() => void)[] = [];

  const cleanUp = () => {
    clearTimeout(timeOutId);
    timeOutId = null;
    cleanUpFns.forEach((fn) => fn());
    cleanUpFns = [];
  };

  let pointerMoveCallback: (col: HeaderIndex, row: HeaderIndex, ev: PointerEvent) => void;
  let pointerUpCallback: () => void;

  const pointerMoveHandler = (ev: PointerEvent) => {
    currentEv = ev;
    if (timeOutId) {
      return;
    }

    const sheetId = model.getters.getActiveSheetId();
    const zoomLevel = zoomPlugin.zoomLevel();
    const position = gridOverlayPosition(zoomLevel);
    const zoomedMouseEvent = zoomPlugin.getZoomedEvent(currentEv, position);
    const { x: offsetCorrectionX, y: offsetCorrectionY } = viewPlugin.mainViewportCoordinates;
    const { top, left, bottom, right } = viewPlugin.activeMainViewport;
    let { scrollX, scrollY } = viewPlugin.activeSheetScrollInfo;
    const { xSplit, ySplit } = model.getters.getPaneDivisions(sheetId);
    let canEdgeScroll = false;
    let timeoutDelay = MAX_DELAY;

    const x = zoomedMouseEvent.clientX - position.x;
    let colIndex = viewPlugin.viewports().getColIndex(sheetId, x);

    if (scrollDirection !== "vertical") {
      const previousX = previousEvClientPosition.clientX - position.x;
      const edgeScrollInfoX = viewPlugin
        .viewports()
        .getEdgeScrollCol(sheetId, x, previousX, startingX);
      if (edgeScrollInfoX.canEdgeScroll) {
        canEdgeScroll = true;
        timeoutDelay = Math.min(timeoutDelay, edgeScrollInfoX.delay);
        let newTarget = colIndex;
        switch (edgeScrollInfoX.direction) {
          case "reset":
            colIndex = newTarget = xSplit;
            break;
          case 1:
            colIndex = right;
            newTarget = left + 1;
            break;
          case -1:
            colIndex = left - 1;
            while (model.getters.isColHidden(sheetId, colIndex)) {
              colIndex--;
            }
            newTarget = colIndex;
            break;
        }
        scrollX = model.getters.getColDimensions(sheetId, newTarget).start - offsetCorrectionX;
      }
    }

    const y = zoomedMouseEvent.clientY - position.y;
    let rowIndex = viewPlugin.viewports().getRowIndex(sheetId, y);

    if (scrollDirection !== "horizontal") {
      const previousY = previousEvClientPosition.clientY - position.y;
      const edgeScrollInfoY = viewPlugin
        .viewports()
        .getEdgeScrollRow(sheetId, y, previousY, startingY);
      if (edgeScrollInfoY.canEdgeScroll) {
        canEdgeScroll = true;
        timeoutDelay = Math.min(timeoutDelay, edgeScrollInfoY.delay);
        let newTarget = rowIndex;
        switch (edgeScrollInfoY.direction) {
          case "reset":
            rowIndex = newTarget = ySplit;
            break;
          case 1:
            rowIndex = bottom;
            newTarget = top + 1;
            break;
          case -1:
            rowIndex = top - 1;
            while (model.getters.isRowHidden(sheetId, rowIndex)) {
              rowIndex--;
            }
            newTarget = rowIndex;
            break;
        }
        scrollY = model.getters.getRowDimensions(sheetId, newTarget).start - offsetCorrectionY;
      }
    }

    if (!canEdgeScroll) {
      colIndex = adjustIndexWithinBounds(colIndex, x, model.getters.getNumberCols(sheetId) - 1);
      rowIndex = adjustIndexWithinBounds(rowIndex, y, model.getters.getNumberRows(sheetId) - 1);
    }

    pointerMoveCallback?.(colIndex, rowIndex, currentEv);
    if (canEdgeScroll) {
      viewPlugin.setViewportOffset({ offsetX: scrollX, offsetY: scrollY });
      timeOutId = setTimeout(() => {
        timeOutId = null;
        pointerMoveHandler(currentEv);
      }, Math.round(timeoutDelay));
    }
    previousEvClientPosition = {
      clientX: zoomedMouseEvent.clientX,
      clientY: zoomedMouseEvent.clientY,
    };
  };

  const pointerUpHandler = () => {
    pointerUpCallback?.();
    cleanUp();
  };

  const startFn = (
    initialPointerCoordinates: { clientX: number; clientY: number },
    onPointerMove: (col: HeaderIndex, row: HeaderIndex, ev: MouseEvent) => void,
    onPointerUp: () => void,
    startScrollDirection: DnDDirection = "all"
  ) => {
    cleanUp();
    const zoomLevel = zoomPlugin.zoomLevel();
    const position = gridOverlayPosition(zoomLevel);
    scrollDirection = startScrollDirection;
    startingX = initialPointerCoordinates.clientX - position.x;
    startingY = initialPointerCoordinates.clientY - position.y;
    previousEvClientPosition = {
      clientX: initialPointerCoordinates.clientX,
      clientY: initialPointerCoordinates.clientY,
    };
    pointerMoveCallback = onPointerMove;
    pointerUpCallback = onPointerUp;

    // block keyboard events during pointer interaction to avoid conflicts
    addEventListener("keydown", blockKeyboard, { capture: true });
    cleanUpFns.push(startDnd(pointerMoveHandler, pointerUpHandler), cleanUpBlockKeyboard);
  };

  onWillUnmount(() => {
    cleanUp();
  });

  useOnChange(
    () => [modelPlugin.model().getters.getActiveSheetId()],
    () => cleanUp(),
    { initialRun: false }
  );

  return { start: startFn };
}

function adjustIndexWithinBounds(index: HeaderIndex, position: Pixel, max: HeaderIndex) {
  if (index === -1) {
    return position < 0 ? 0 : max;
  }
  return index;
}
