import { Component, proxy, xml } from "@odoo/owl";
import { Model } from "../../src";
import { Action, createActions } from "../../src/actions/action";
import { Menu } from "../../src/components/menu/menu";
import { MenuPopover } from "../../src/components/menu_popover/menu_popover";
import { simulateClick } from "../test_helpers/dom_helper";
import { mountComponent, mountSpreadsheet, nextTick, setMobileMode } from "../test_helpers/helpers";

function createMenuItemsWithSubMenu() {
  return createActions([
    { id: "parent", name: "Parent", children: [{ id: "child", name: "Child", execute: () => {} }] },
    { id: "other", name: "Other", execute: () => {} },
  ]);
}

async function mountMenuPopoverWithItems(menuItems: Action[]) {
  const state = proxy({ menuItems });
  class MenuPopoverWrapper extends Component {
    static template = xml/*xml*/ `
      <MenuPopover
        menuItems="this.state.menuItems"
        onClose="() => {}"
        anchorRect="{ x: 0, y: 0, width: 0, height: 0 }"
        popoverPositioning="'bottom-left'"
        depth="0"
      />`;
    static components = { MenuPopover };
    state = state;
  }
  await mountComponent(MenuPopoverWrapper);
  return state;
}

describe("Menu component", () => {
  test("Execute is not called when menu item is disabled", async () => {
    const callback = jest.fn();
    const menuItems = createActions([
      {
        id: "test_menu",
        name: "Test Menu",
        isEnabled: () => false,
        execute: () => {},
      },
    ]);

    const selector = ".o-menu div[data-name='test_menu']";
    const { fixture } = await mountComponent(Menu, {
      props: { menuItems, onClose: () => {}, onClickMenu: () => callback() },
    });

    expect(fixture.querySelector(selector)!.classList).toContain("disabled");
    await simulateClick(selector);
    expect(callback).not.toHaveBeenCalled();
  });

  test("Execute is not called when menu item is ont readonly allowed", async () => {
    const callback = jest.fn();
    const menuItems = createActions([
      {
        id: "test_menu",
        name: "Test Menu",
        isEnabled: () => true,
        execute: () => {},
      },
    ]);

    const selector = ".o-menu div[data-name='test_menu']";
    const model = new Model();
    model.updateMode("readonly");
    const { fixture } = await mountComponent(Menu, {
      props: { menuItems, onClose: () => {}, onClickMenu: () => callback() },
      model,
    });

    expect(fixture.querySelector(selector)!.classList).toContain("disabled");
    await simulateClick(selector);
    expect(callback).not.toHaveBeenCalled();
  });

  test("Keyboard shortcuts are hidden on mobile, descriptions are kept", async () => {
    setMobileMode();
    const menuItems = createActions([
      { id: "copy", name: "Copy", shortcut: "Ctrl+C", execute: () => {} },
      { id: "number", name: "Number", description: "1,000.12", execute: () => {} },
    ]);
    await mountComponent(Menu, { props: { menuItems, onClose: () => {} } });

    expect("[data-name='copy'] .o-menu-item-description").toHaveCount(0);
    expect("[data-name='number'] .o-menu-item-description").toHaveText("1,000.12");
  });

  test("Opening a menu popover with no visible menu items does not open a popover", async () => {
    const menuItems = createActions([
      { name: "Test Menu", id: "test_menu", isVisible: () => false },
    ]);

    await mountComponent(MenuPopover, {
      props: {
        menuItems,
        onClose: () => {},
        anchorRect: { x: 0, y: 0, width: 0, height: 0 },
        popoverPositioning: "bottom-left",
        depth: 0,
      },
    });

    expect(".o-popover").toHaveCount(0);
  });

  test("The sub menu is closed when its menu item is no longer in the menu", async () => {
    const state = await mountMenuPopoverWithItems(createMenuItemsWithSubMenu());
    await simulateClick(".o-menu div[data-name='parent']");
    expect(".o-menu div[data-name='child']").toHaveCount(1);

    state.menuItems = createActions([{ id: "other", name: "Other", execute: () => {} }]);
    await nextTick();
    expect(".o-menu div[data-name='child']").toHaveCount(0);
  });

  test("The sub menu stays open when the menu items are replaced by equivalent ones", async () => {
    const state = await mountMenuPopoverWithItems(createMenuItemsWithSubMenu());
    await simulateClick(".o-menu div[data-name='parent']");

    state.menuItems = createMenuItemsWithSubMenu();
    await nextTick();
    expect(".o-menu div[data-name='child']").toHaveCount(1);
  });

  test("The sub menu stays open with auto-generated ids when clicking a stale menu item", async () => {
    // no explicit ids: every call to the builder (and to createActions) generates new ids
    const createDynamicItems = () =>
      createActions([
        {
          name: "Parent",
          children: [() => [{ name: "Child", execute: () => {} }]],
        },
      ]);
    const state = await mountMenuPopoverWithItems(createDynamicItems());

    state.menuItems = createDynamicItems();
    // click before Owl renders: the handler is the one of the previous render
    await simulateClick(".o-menu div[title='Parent']");
    await nextTick();
    expect(".o-menu div[title='Child']").toHaveCount(1);
  });

  test("Can open Insert > Functions > a category > a function", async () => {
    await mountSpreadsheet();
    await simulateClick(".o-topbar-menu[data-id='insert']");
    await simulateClick(".o-menu div[data-name='insert_function']");
    await simulateClick(".o-menu div[title='Math']");
    expect(".o-menu-item[title='SUMIF']").toHaveCount(1);
  });
});
