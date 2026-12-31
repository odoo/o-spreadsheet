import {
  onWillUnmount,
  proxy,
  signal,
  useEffect,
  useListener,
  usePlugin,
  useProps,
} from "@odoo/owl";
import { Action, getMenuItemsAndSeparators, isMenuItemEnabled } from "../../actions/action";
import { DESKTOP_MENU_ITEM_HEIGHT, MENU_VERTICAL_PADDING, MENU_WIDTH } from "../../constants";
import { ElementFocusingPlugin } from "../../owl_plugins/element_focusing_plugin";
import { IsSmallPlugin } from "../../owl_plugins/is_small_plugin";
import { MenuMouseEvent, Pixel, UID } from "../../types/misc";
import { PropsOf } from "../../types/props_of";
import { Rect } from "../../types/rendering";
import { cssPropertiesToCss } from "../helpers/css";
import {
  getBoundingRectAsPOJO,
  getElBoundingRect,
  getOpenedMenus,
  isChildEvent,
  isMiddleClickOrCtrlClick,
} from "../helpers/dom_helpers";
import { useTimeOut } from "../helpers/time_hooks";
import { Menu } from "../menu/menu";
import { OSComponent } from "../os_component";
import { Popover } from "../popover/popover";
import { types } from "../props_validation";

//------------------------------------------------------------------------------
// Context MenuPopover Component
//------------------------------------------------------------------------------

const TIMEOUT_DELAY = 250;

export interface MenuState {
  isOpen: boolean;
  parentMenu?: Action;
  anchorRect: null | Rect;
  scrollOffset?: Pixel;
  menuItems: Action[];
  isHoveringChild?: boolean;
  autoSelectFirstItem?: boolean;
}

interface State {
  hoveredMenu?: Action;
}

interface SubMenuState {
  parentMenu?: Action;
  anchorRect: null | Rect;
  scrollOffset: Pixel;
  isHoveringChild: boolean;
  autoSelectFirstItem: boolean;
}

export class MenuPopover extends OSComponent {
  static template = "o-spreadsheet-Menu-Popover";
  static components = { MenuPopover, Menu, Popover };

  protected props = useProps({
    anchorRect: types.Rect(),
    popoverPositioning: types
      .or([types.literal("top-right"), types.literal("bottom-left")])
      .optional("top-right"),
    menuItems: types.ArrayOf<Action>(),
    depth: types.number().optional(0),
    maxHeight: types.Pixel().optional(),
    onClose: types.function(),
    onMenuClicked: types.function<(ev: CustomEvent) => void>().optional(),
    menuId: types.UID().optional(),
    onMouseOver: types.function().optional(),
    width: types.number().optional(),
    autoSelectFirstItem: types.boolean().optional(),
    disableKeyboardNavigation: types.boolean().optional(),
    onKeyboardNavigation: types.function<(ev: KeyboardEvent) => void>().optional(),
  });
  private subMenu: SubMenuState = proxy({
    anchorRect: null,
    scrollOffset: 0,
    isHoveringChild: false,
    autoSelectFirstItem: false,
  });
  private state: State = proxy({
    hoveredMenu: this.props.autoSelectFirstItem ? this.getNextEnabledMenuItem() : undefined,
  });
  private menuRef = signal.ref();
  private isSmallPlugin = usePlugin(IsSmallPlugin);

  private openingTimeOut = useTimeOut();

  setup() {
    const elementFocusingPlugin = usePlugin(ElementFocusingPlugin);
    useEffect(() => {
      if (!this.props.disableKeyboardNavigation && !this.state.hoveredMenu && !this.subMenuParent) {
        this.menuRef()?.focus();
      }
    });

    useListener(window, "click", this.onExternalClick.bind(this), { capture: true });
    useListener(window, "contextmenu", this.onExternalClick.bind(this), { capture: true });
    onWillUnmount(() => {
      this.state.hoveredMenu?.onStopHover?.(this.spEnv);
      if (this.menuRef()?.contains(document.activeElement)) {
        elementFocusingPlugin.focus("composer");
      }
    });
  }

  private get menuWidth(): Pixel | undefined {
    if (this.props.width) {
      return this.props.width;
    }
    return this.isSmallPlugin.isSmall() ? undefined : MENU_WIDTH;
  }

  get menuProps(): PropsOf<Menu> {
    const menItems = this.menuItems;
    const hoveredMenuId = menItems
      .filter((menuItem) => menuItem !== "separator")
      .find((menuItem) => this.isMenuHovered(menuItem))?.id;
    return {
      menuItems: this.menuItems,
      onClose: this.close.bind(this),
      onClickMenu: this.onClickMenu.bind(this),
      onMouseEnter: this.onMenuItemMouseEnter.bind(this),
      onMouseLeave: this.onMouseLeave.bind(this),
      width: this.menuWidth,
      onScroll: this.onScroll.bind(this),
      onKeyDown: this.onKeydown.bind(this),
      hoveredMenuId,
      isHoveredMenuFocused: !this.subMenuParent,
      disableKeyboardNavigation: this.props.disableKeyboardNavigation,
    };
  }

  /**
   * The sub menu is only open as long as the menu item it was opened from is still displayed.
   */
  get subMenuParent(): Action | undefined {
    const parentMenu = this.subMenu.parentMenu;
    if (!parentMenu) {
      return undefined;
    }
    // Ids of dynamically generated items change on every call of `children`, fallback on the name.
    return (
      this.props.menuItems.find((item) => item.id === parentMenu.id) ||
      this.props.menuItems.find((item) => item.name(this.spEnv) === parentMenu.name(this.spEnv))
    );
  }

  get subMenuItems(): Action[] {
    return this.subMenuParent?.children(this.spEnv) || [];
  }

  get subMenuAnchorRect(): Rect {
    const anchorRect = Object.assign({}, this.subMenu.anchorRect);
    anchorRect.y -= this.subMenu.scrollOffset || 0;
    return anchorRect;
  }

  get popoverProps(): PropsOf<Popover> {
    const isRoot = this.props.depth === 0;
    return {
      anchorRect: {
        x: this.props.anchorRect.x,
        y: this.props.anchorRect.y,
        width: this.props.anchorRect.width,
        height: isRoot ? this.props.anchorRect.height : DESKTOP_MENU_ITEM_HEIGHT,
      },
      positioning: this.props.popoverPositioning,
      verticalOffset: isRoot ? 0 : MENU_VERTICAL_PADDING,
      onPopoverHidden: () => this.closeSubMenu(),
      onPopoverMoved: () => this.closeSubMenu(),
      maxHeight: this.props.maxHeight,
    };
  }

  get childrenHaveIcon(): boolean {
    return this.props.menuItems.some((menuItem) => !!this.getIconName(menuItem));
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

  getColor(menu: Action) {
    return cssPropertiesToCss({ color: menu.textColor });
  }

  getIconColor(menu: Action) {
    return cssPropertiesToCss({ color: menu.iconColor });
  }

  async activateMenu(menu: Action, isMiddleClick?: boolean) {
    const result = await menu.execute?.(this.spEnv, isMiddleClick);
    this.close();
    this.props.onMenuClicked?.({ detail: result } as CustomEvent);
  }

  private close() {
    this.closeSubMenu();
    this.props.onClose();
  }

  private onExternalClick(ev: MenuMouseEvent) {
    // Don't close a root menu when clicked to open the submenus.
    const el = this.menuRef();
    if (el && getOpenedMenus().some((el) => isChildEvent(el, ev))) {
      return;
    }
    ev.closedMenuId = this.props.menuId;
    this.close();
  }

  get menuItems() {
    return getMenuItemsAndSeparators(this.spEnv, this.props.menuItems);
  }

  getName(menu: Action) {
    return menu.name(this.spEnv);
  }

  isRoot(menu: Action) {
    return !menu.execute;
  }

  isMenuHovered(menuItem: Action): boolean {
    return (
      (this.subMenu.isHoveringChild && this.isParentMenu(menuItem)) ||
      this.state.hoveredMenu?.id === menuItem.id
    );
  }

  onScroll(ev) {
    this.subMenu.scrollOffset = ev.target.scrollTop;
  }

  /**
   * If the given menu is not disabled, open it's submenu at the
   * correct position according to available surrounding space.
   */
  private openSubMenu(menu: Action, y: number, autoSelectFirstItem = false) {
    const menuRect = getElBoundingRect(this.menuRef());
    this.subMenu.anchorRect = {
      x: menuRect.x,
      y: y - (this.subMenu.scrollOffset || 0),
      width: this.menuWidth ?? menuRect.width,
      height: DESKTOP_MENU_ITEM_HEIGHT,
    };
    this.subMenu.parentMenu = menu;
    this.subMenu.autoSelectFirstItem = autoSelectFirstItem;
  }

  private isParentMenu(menuItem: Action) {
    return this.subMenuParent?.id === menuItem.id;
  }

  private closeSubMenu() {
    this.subMenu.parentMenu = undefined;
  }

  async onClickMenu(menu: Action, ev: PointerEvent) {
    if (this.isRoot(menu)) {
      this.openSubMenu(menu, (ev.target as HTMLElement).getBoundingClientRect().top);
    } else {
      await this.activateMenu(menu, isMiddleClickOrCtrlClick(ev));
    }
  }

  onMenuItemMouseEnter(menu: Action, ev: PointerEvent) {
    this.state.hoveredMenu = menu;
    menu.onStartHover?.(this.spEnv);

    if (this.isParentMenu(menu)) {
      this.openingTimeOut.clear();
      return;
    }
    const currentTarget = ev.currentTarget as HTMLElement;
    if (this.isRoot(menu)) {
      this.openingTimeOut.schedule(() => {
        this.openSubMenu(menu, currentTarget.getBoundingClientRect().top);
      }, TIMEOUT_DELAY);
    }
  }

  onMouseOverMainMenu() {
    this.props.onMouseOver?.();
    this.subMenu.isHoveringChild = false;
  }

  onMouseOverChildMenu() {
    this.subMenu.isHoveringChild = true;
    this.openingTimeOut.clear();
  }

  onMouseLeave(menu: Action) {
    this.state.hoveredMenu = undefined;
    menu.onStopHover?.(this.spEnv);

    this.openingTimeOut.schedule(this.closeSubMenu.bind(this), TIMEOUT_DELAY);
  }

  get menuStyle() {
    return this.props.width ? cssPropertiesToCss({ width: this.props.width + "px" }) : "";
  }

  onKeydown(ev: KeyboardEvent) {
    ev.stopPropagation();
    ev.preventDefault();
    if (this.navigateMenu(ev.key) !== "eventHandled") {
      this.props.onKeyboardNavigation?.(ev);
    }
  }

  private navigateMenu(key: string): "eventHandled" | "notHandled" {
    const selectedMenuItem = this.state.hoveredMenu;
    switch (key) {
      case "Enter":
        if (selectedMenuItem && this.isRoot(selectedMenuItem)) {
          const rect = this.getMenuItemRect(selectedMenuItem.id);
          if (rect) {
            this.openSubMenu(selectedMenuItem, rect.y, true);
            return "eventHandled";
          }
        } else if (selectedMenuItem && isMenuItemEnabled(this.spEnv, selectedMenuItem)) {
          void this.activateMenu(selectedMenuItem);
          return "eventHandled";
        }
        return "notHandled";
      case "Escape":
        if (this.subMenuParent) {
          this.closeSubMenu();
          return "eventHandled";
        } else if (this.props.depth === 0) {
          this.close();
          return "eventHandled";
        }
        return "notHandled";
      case "ArrowLeft":
        if (this.subMenuParent) {
          this.state.hoveredMenu = this.subMenuParent;
          this.closeSubMenu();
          return "eventHandled";
        }
        return "notHandled";
      case "ArrowDown": {
        this.state.hoveredMenu = this.getNextEnabledMenuItem(this.state.hoveredMenu);
        return "eventHandled";
      }
      case "ArrowUp": {
        this.state.hoveredMenu = this.getPreviousEnabledMenuItem(this.state.hoveredMenu);
        return "eventHandled";
      }
      case "ArrowRight": {
        if (
          selectedMenuItem &&
          this.isRoot(selectedMenuItem) &&
          this.subMenuParent?.id !== selectedMenuItem.id
        ) {
          const rect = this.getMenuItemRect(selectedMenuItem.id);
          if (rect) {
            this.openSubMenu(selectedMenuItem, rect.y, true);
          }
          return "eventHandled";
        }
        return "notHandled";
      }
    }

    return "notHandled";
  }

  private getMenuItemRect(menuItemId: UID): Rect | undefined {
    const menuEl = this.menuRef()?.querySelector<HTMLElement>(`[data-name="${menuItemId}"]`);
    return menuEl ? getBoundingRectAsPOJO(menuEl) : undefined;
  }

  getNextEnabledMenuItem(currentHoveredMenu?: Action): Action | undefined {
    const menuItems = this.menuItems.filter((i) => i !== "separator");
    const start = menuItems.findIndex((i) => i.id === currentHoveredMenu?.id);

    for (let offset = 1; offset <= menuItems.length; offset++) {
      const item = menuItems[(start + offset) % menuItems.length];
      if (isMenuItemEnabled(this.spEnv, item)) {
        return item;
      }
    }

    return undefined;
  }

  getPreviousEnabledMenuItem(currentHoveredMenu?: Action): Action | undefined {
    const menuItems = this.menuItems.filter((i) => i !== "separator");
    let start = menuItems.findIndex((i) => i.id === currentHoveredMenu?.id);
    if (start === -1) {
      start = menuItems.length;
    }

    for (let offset = 1; offset <= menuItems.length; offset++) {
      const item = menuItems[(start - offset + menuItems.length) % menuItems.length];
      if (isMenuItemEnabled(this.spEnv, item)) {
        return item;
      }
    }

    return undefined;
  }
}
