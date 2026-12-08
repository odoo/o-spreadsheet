import { onWillDestroy, usePlugin } from "@odoo/owl";
import { DEFAULT_CELL_HEIGHT, MAX_ZOOM, MIN_ZOOM } from "../../constants";
import { clip } from "../../helpers/misc";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { DOMCoordinates } from "../../types/rendering";
import { isMacOS } from "./dom_helpers";

/**
 * A mouse wheel notch sends a single large delta while a trackpad pinch sends many small ones.
 * Capping the delta of each event gives a wheel notch the same zoom step on every platform.
 */
const MAX_ZOOM_DELTA_PER_EVENT = 10;
const ZOOM_DELTA_SCALE = 100;

function normalizeWheelDelta(delta: number, deltaMode: number): number {
  return delta * (deltaMode === 0 ? 1 : DEFAULT_CELL_HEIGHT);
}

export function useWheelHandler(handler: (deltaX: number, deltaY: number, ev: WheelEvent) => void) {
  const onMouseWheel = (ev: WheelEvent) => {
    const deltaX = normalizeWheelDelta(
      ev.shiftKey && !isMacOS() ? ev.deltaY : ev.deltaX,
      ev.deltaMode
    );
    const deltaY = normalizeWheelDelta(
      ev.shiftKey && !isMacOS() ? ev.deltaX : ev.deltaY,
      ev.deltaMode
    );
    handler(deltaX, deltaY, ev);
  };
  return onMouseWheel;
}

interface WheelZoomArgs {
  /** Client position of the top left corner of the grid, headers included */
  getGridPosition: () => DOMCoordinates;
  /** Resize the sheet view to the current zoom */
  resizeSheetView: () => void;
}

/**
 * Zoom with ctrl+wheel while keeping the part of the sheet under the mouse at the same place on
 * the screen. The events of a same animation frame are merged into a single zoom.
 */
export function useWheelZoom({ getGridPosition, resizeSheetView }: WheelZoomArgs) {
  const zoomPlugin = usePlugin(ZoomPlugin);
  const viewPlugin = usePlugin(ViewportsPlugin);
  let pendingDeltaY = 0;
  let lastEvent: WheelEvent | undefined = undefined;
  let animationFrameId: number | undefined = undefined;

  onWillDestroy(() => {
    if (animationFrameId !== undefined) {
      cancelAnimationFrame(animationFrameId);
    }
  });

  function applyPendingZoom() {
    const zoomRatio = Math.exp(-pendingDeltaY / ZOOM_DELTA_SCALE);
    animationFrameId = undefined;
    pendingDeltaY = 0;
    zoomAroundMouse(zoomPlugin.zoomLevel() * zoomRatio, lastEvent!);
  }

  /**
   * Frozen panes and headers cannot scroll, so the scroll is kept on the axes where the mouse
   * is over them.
   */
  function zoomAroundMouse(zoom: number, ev: WheelEvent) {
    const previousZoom = zoomPlugin.zoomLevel();
    zoom = clip(zoom, MIN_ZOOM, MAX_ZOOM);
    if (zoom === previousZoom) {
      return;
    }
    const mouse = zoomPlugin.getZoomedEvent(ev, getGridPosition());
    const { x: headerWidth, y: headerHeight } = viewPlugin.gridOffset;
    const { x: frozenWidth, y: frozenHeight } = viewPlugin.mainViewportCoordinates;
    const { scrollX, scrollY } = viewPlugin.activeSheetScrollInfo;
    const scrollRatio = 1 - previousZoom / zoom;
    const isOverScrollableCols = mouse.offsetX > headerWidth + frozenWidth;
    const isOverScrollableRows = mouse.offsetY > headerHeight + frozenHeight;

    zoomPlugin.setZoom(zoom);
    resizeSheetView();
    viewPlugin.setViewportOffset({
      offsetX: isOverScrollableCols ? scrollX + mouse.offsetX * scrollRatio : scrollX,
      offsetY: isOverScrollableRows ? scrollY + mouse.offsetY * scrollRatio : scrollY,
    });
  }

  return (ev: WheelEvent) => {
    // prevent the zoom of the whole page
    ev.preventDefault();
    const deltaY = normalizeWheelDelta(ev.deltaY, ev.deltaMode);
    pendingDeltaY += clip(deltaY, -MAX_ZOOM_DELTA_PER_EVENT, MAX_ZOOM_DELTA_PER_EVENT);
    lastEvent = ev;
    if (animationFrameId === undefined) {
      animationFrameId = requestAnimationFrame(applyPendingZoom);
    }
  };
}
