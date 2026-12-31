import { signal, useEffect, useProps } from "@odoo/owl";
import {
  Action,
  adaptShortcutStringToMacOs,
  isMenuItemEnabled,
  isRootMenu,
  MenuItemOrSeparator,
} from "../../actions/action";
import { Pixel } from "../../types/misc";
import { Rect } from "../../types/rendering";
import { cssPropertiesToCss } from "../helpers/css";
import { isZoomWheelEvent } from "../helpers/dom_helpers";
import { OSComponent } from "../os_component";
import { types } from "../props_validation";

//------------------------------------------------------------------------------
// Context Menu Component
//------------------------------------------------------------------------------

export type MenuItemRects = { [menuItemId: string]: Rect };

export interface MenuState {
  isOpen: boolean;
  parentMenu?: Action;
  scrollOffset?: Pixel;
  menuItems: Action[];
  isHoveringChild?: boolean;
}

export class Menu extends OSComponent {
  static template = "o-spreadsheet-Menu";
  static components = {};

  protected props = useProps({
    menuItems: types.ArrayOf<MenuItemOrSeparator>(),
    onClose: types.function(),
    onClickMenu: types.function<(menu: Action, ev: PointerEvent) => void>().optional(),
    onMouseEnter: types.function<(menu: Action, ev: PointerEvent) => void>().optional(),
    onMouseLeave: types.function<(menu: Action, ev: PointerEvent) => void>().optional(),
    width: types.number().optional(),
    hoveredMenuId: types.string().optional(),
    isHoveredMenuFocused: types.boolean().optional(),
    onScroll: types.function<(ev: CustomEvent) => void>().optional(),
    onKeyDown: types.function<(ev: KeyboardEvent) => void>().optional(),
    disableKeyboardNavigation: types.boolean().optional(),
  });

  private menuRef = signal.ref();

  setup(): void {
    useEffect(() => {
      const menuEl = this.menuRef();
      if (
        this.props.hoveredMenuId &&
        this.props.isHoveredMenuFocused &&
        menuEl &&
        !this.props.disableKeyboardNavigation
      ) {
        const selector = `[data-name='${this.props.hoveredMenuId}']`;
        const menuItemElement = menuEl.querySelector(selector) as HTMLElement;
        menuItemElement?.focus();
      }
    });
  }

  onWheel(ev: WheelEvent) {
    ev.stopPropagation();
    // ctrl+wheel over a menu zooms neither the page nor the spreadsheet
    if (isZoomWheelEvent(ev)) {
      ev.preventDefault();
    }
  }

  get childrenHaveIcon(): boolean {
    return this.props.menuItems.some(
      (menuItem) => menuItem !== "separator" && !!this.getIconName(menuItem)
    );
  }

  getIconName(menu: Action) {
    if (menu.icon(this.spEnv)) {
      return menu.icon(this.spEnv);
    }
    if (menu.isActive?.(this.spEnv)) {
      return "o-spreadsheet-Icon.CHECK";
    }

    return "";
  }

  getShortcut(menu: Action) {
    return adaptShortcutStringToMacOs(menu.shortcut);
  }

  getColor(menu: Action) {
    return cssPropertiesToCss({ color: menu.textColor });
  }

  getIconColor(menu: Action) {
    return cssPropertiesToCss({ color: menu.iconColor });
  }

  getName(menu: Action) {
    return menu.name(this.spEnv);
  }

  isRoot(menu: Action) {
    return isRootMenu(menu);
  }

  isEnabled(menu: Action) {
    return isMenuItemEnabled(this.spEnv, menu);
  }

  get menuStyle() {
    return this.props.width ? cssPropertiesToCss({ width: this.props.width + "px" }) : "";
  }

  onClickMenu(menu: Action, ev: PointerEvent) {
    if (!this.isEnabled(menu)) {
      return;
    }
    this.props.onClickMenu?.(menu, ev);
  }
}
