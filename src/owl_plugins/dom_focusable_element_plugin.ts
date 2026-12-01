import { Plugin } from "@odoo/owl";

/**
 * Keeps track of the DOM element that should hold the focus when no other
 * element needs it (usually the composer's hidden focusable element).
 */
export class DOMFocusableElementPlugin extends Plugin {
  private focusableElement: HTMLElement | undefined = undefined;

  setFocusableElement(element: HTMLElement) {
    this.focusableElement = element;
  }

  focus() {
    if (this.focusableElement === document.activeElement) {
      return;
    }
    this.focusableElement?.focus();
  }
}
