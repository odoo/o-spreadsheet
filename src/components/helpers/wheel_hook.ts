import { usePlugin } from "@odoo/owl";
import { DEFAULT_CELL_HEIGHT } from "../../constants";
import { clip } from "../../helpers/misc";
import { DelayedHoveredCellPlugin } from "../../owl_plugins/hovered_cell_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { Pixel } from "../../types/misc";
import { DOMCoordinates } from "../../types/rendering";
import { isMacOS, isZoomWheelEvent } from "./dom_helpers";

const WHEEL_ZOOM_STEP = 0.1;

/** Keeps a fast pinch from jumping */
const MAX_PINCH_FACTOR_PER_EVENT = 1.1;

/** Chrome: ~100px per mouse wheel notch, a trackpad pinch only a few */
const MIN_WHEEL_NOTCH_DELTA = 50;

interface WheelCallbacks {
  onScroll: (deltaX: Pixel, deltaY: Pixel) => void;
  onZoom: (zoom: number, clientPoint: DOMCoordinates) => void;
}

/** A wheel event is a scroll, or a zoom when it is a ctrl+wheel or a trackpad pinch */
export function useWheelHandler({ onScroll, onZoom }: WheelCallbacks): (ev: WheelEvent) => void {
  const zoomPlugin = usePlugin(ZoomPlugin);
  const hoveredCell = usePlugin(DelayedHoveredCellPlugin);

  return (ev: WheelEvent) => {
    if (isZoomWheelEvent(ev)) {
      // otherwise the browser zooms the whole page
      ev.preventDefault();
      const newZoom = getTargetZoom(ev, zoomPlugin.zoomLevel());
      onZoom(newZoom, { x: ev.clientX, y: ev.clientY });
    } else {
      const { deltaX, deltaY } = getWheelDelta(ev);
      onScroll(deltaX, deltaY);
    }
    hoveredCell.clear();
  };
}

export function getWheelDelta(ev: WheelEvent): { deltaX: Pixel; deltaY: Pixel } {
  const swapAxes = ev.shiftKey && !isMacOS();
  return {
    deltaX: normalizeWheelDelta(swapAxes ? ev.deltaY : ev.deltaX, ev.deltaMode),
    deltaY: normalizeWheelDelta(swapAxes ? ev.deltaX : ev.deltaY, ev.deltaMode),
  };
}

function normalizeWheelDelta(delta: number, deltaMode: number): Pixel {
  return delta * (deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : DEFAULT_CELL_HEIGHT);
}

function getTargetZoom(ev: WheelEvent, zoom: number): number {
  if (isMouseWheelNotch(ev)) {
    return zoom - Math.sign(ev.deltaY) * WHEEL_ZOOM_STEP;
  }
  // a pinch sends `deltaY = -100 * ln(scale)`
  const factor = Math.exp(-ev.deltaY / 100);
  return zoom * clip(factor, 1 / MAX_PINCH_FACTOR_PER_EVENT, MAX_PINCH_FACTOR_PER_EVENT);
}

function isMouseWheelNotch(ev: WheelEvent): boolean {
  // Firefox sends mouse wheel notches in lines
  if (ev.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) {
    return true;
  }
  return Math.abs(ev.deltaY) >= MIN_WHEEL_NOTCH_DELTA;
}
