import { onWillUnmount } from "@odoo/owl";
import { Ref } from "../../types";
import { useRefListener } from "./listener_hook";

export const LONG_PRESS_DURATION = 500;
export const LONG_PRESS_MOVE_TOLERANCE = 10;

export function useLongPressHook(ref: Ref<HTMLElement>) {
  let longPressTimeout: NodeJS.Timeout | undefined;
  let hasOpenedContextMenu = false;
  let startX = 0;
  let startY = 0;

  useRefListener(ref, "touchstart", onTouchStart, { capture: false });
  useRefListener(ref, "touchmove", onTouchMove, { capture: false });
  useRefListener(ref, "touchcancel", onTouchEnd, { capture: false });
  useRefListener(ref, "touchend", onTouchEnd, { capture: false });
  onWillUnmount(cancelLongPress);

  function onTouchStart(event: TouchEvent) {
    hasOpenedContextMenu = false;
    startLongPress(event);
  }

  function onTouchMove(event: TouchEvent) {
    const { clientX, clientY } = event.touches[0];
    if (
      event.touches.length !== 1 ||
      Math.abs(clientX - startX) > LONG_PRESS_MOVE_TOLERANCE ||
      Math.abs(clientY - startY) > LONG_PRESS_MOVE_TOLERANCE
    ) {
      cancelLongPress();
    }
  }

  function onTouchEnd(event: TouchEvent) {
    if (hasOpenedContextMenu) {
      event.stopPropagation();
      event.preventDefault();
    } else {
      cancelLongPress();
    }
  }

  function startLongPress(event: TouchEvent) {
    cancelLongPress();
    const target = event.target;
    if (event.touches.length !== 1 || !target) {
      return;
    }
    const { clientX, clientY } = event.touches[0];
    startX = clientX;
    startY = clientY;
    longPressTimeout = setTimeout(() => {
      longPressTimeout = undefined;
      const options = { bubbles: true, cancelable: true, clientX, clientY, button: 2 };
      target.dispatchEvent(new MouseEvent("contextmenu", options));
      hasOpenedContextMenu = true;
    }, LONG_PRESS_DURATION);
  }

  function cancelLongPress() {
    clearTimeout(longPressTimeout);
    longPressTimeout = undefined;
  }
}
