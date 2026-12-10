import { usePlugin } from "@odoo/owl";
import { clip } from "../../helpers/misc";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { Pixel } from "../../types/misc";
import { DOMCoordinates } from "../../types/rendering";
import { isCtrlKey } from "./dom_helpers";

/** A mouse wheel notch zooms by 10% */
const MAX_ZOOM_FACTOR = 1.1;

interface WheelZoomArgs {
  getGridPosition: (zoom: number) => DOMCoordinates;
  resizeSheetView: () => void;
}

/** `ctrlKey`: browsers send a trackpad pinch as ctrl+wheel, even on macOS */
export function isZoomWheelEvent(ev: WheelEvent): boolean {
  return ev.ctrlKey || isCtrlKey(ev);
}

/** Zoom with the wheel, keeping the cell under the mouse in place */
export function useWheelZoom({ getGridPosition, resizeSheetView }: WheelZoomArgs) {
  const zoomPlugin = usePlugin(ZoomPlugin);
  const viewPlugin = usePlugin(ViewportsPlugin);

  return (ev: WheelEvent) => {
    // otherwise the browser zooms the whole page
    ev.preventDefault();
    const oldZoom = zoomPlugin.zoomLevel();
    const { scrollX, scrollY } = viewPlugin.activeSheetScrollInfo;
    const mouseBefore = zoomPlugin.getZoomedEvent(ev, getGridPosition(oldZoom));
    zoomPlugin.setZoom(oldZoom * getZoomFactor(ev));
    const newZoom = zoomPlugin.zoomLevel();
    if (newZoom === oldZoom) {
      return;
    }
    // the scroll is clipped to the sheet view size, which depends on the zoom
    resizeSheetView();

    const mouseAfter = zoomPlugin.getZoomedEvent(ev, getGridPosition(newZoom));
    const fixedWidth = viewPlugin.gridOffset.x + viewPlugin.mainViewportCoordinates.x;
    const fixedHeight = viewPlugin.gridOffset.y + viewPlugin.mainViewportCoordinates.y;
    viewPlugin.setViewportOffset({
      offsetX: getScrollAfterZoom(scrollX, mouseBefore.offsetX, mouseAfter.offsetX, fixedWidth),
      offsetY: getScrollAfterZoom(scrollY, mouseBefore.offsetY, mouseAfter.offsetY, fixedHeight),
    });
  };
}

function getZoomFactor(ev: WheelEvent): number {
  // delta in lines or pages: a mouse wheel notch
  if (ev.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) {
    return MAX_ZOOM_FACTOR ** -Math.sign(ev.deltaY);
  }
  // a trackpad pinch sends `deltaY = -100 * ln(scale)`: invert it to follow the fingers
  const factor = Math.exp(-ev.deltaY / 100);
  return clip(factor, 1 / MAX_ZOOM_FACTOR, MAX_ZOOM_FACTOR);
}

function getScrollAfterZoom(
  scroll: Pixel,
  mouseOffsetBeforeZoom: Pixel,
  mouseOffsetAfterZoom: Pixel,
  fixedSize: Pixel
): Pixel {
  // headers and frozen panes don't scroll
  if (mouseOffsetBeforeZoom <= fixedSize) {
    return scroll;
  }
  // bring back the same cell under the mouse
  return scroll + mouseOffsetBeforeZoom - mouseOffsetAfterZoom;
}
