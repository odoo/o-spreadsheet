import { onWillDestroy } from "@odoo/owl";
import { DEFAULT_CELL_HEIGHT } from "../../constants";
import { clip } from "../../helpers/misc";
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

/**
 * Turn wheel events into zoom ratios. The events of a same animation frame are merged into
 * a single zoom, applied around the position of the last event.
 */
export function useWheelZoom(applyZoomRatio: (zoomRatio: number, ev: WheelEvent) => void) {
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
    applyZoomRatio(zoomRatio, lastEvent!);
  }

  return (ev: WheelEvent) => {
    const deltaY = normalizeWheelDelta(ev.deltaY, ev.deltaMode);
    pendingDeltaY += clip(deltaY, -MAX_ZOOM_DELTA_PER_EVENT, MAX_ZOOM_DELTA_PER_EVENT);
    lastEvent = ev;
    if (animationFrameId === undefined) {
      animationFrameId = requestAnimationFrame(applyPendingZoom);
    }
  };
}
