import { onPatched, proxy, signal, usePlugin, useProps } from "@odoo/owl";
import { ActionSpec, createActions } from "../../../actions/action";
import { DEFAULT_CAROUSEL_TITLE_STYLE } from "../../../constants";
import {
  getCarouselDataViewKey,
  getCarouselItemTitle,
  getCarouselLayout,
} from "../../../helpers/carousel_helpers";
import { chartStyleToCellStyle } from "../../../helpers/misc";
import { cellPositions } from "../../../helpers/zones";
import { Component } from "../../../owl3_compatibility_layer";
import { chartComponentRegistry } from "../../../registries/chart_component_registry";
import { _t } from "../../../translation";
import { CellValueType } from "../../../types/cells";
import { Carousel, CarouselItem } from "../../../types/figure";
import { CSSProperties, MenuMouseEvent } from "../../../types/misc";
import { Range } from "../../../types/range";
import { Rect, SheetDOMScrollInfo } from "../../../types/rendering";
import { FullScreenFigurePlugin } from "../../full_screen_figure/full_screen_figure_owl_plugin";
import { cellTextStyleToCss, cssPropertiesToCss, rectToCss } from "../../helpers/css";
import { getBoundingRectAsPOJO, getElBoundingRect } from "../../helpers/dom_helpers";
import { MenuPopover, MenuState } from "../../menu_popover/menu_popover";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { SidePanelPlugin } from "../../side_panel/side_panel/side_panel_plugin";
import { StandaloneViewport } from "../../standalone_viewport/standalone_viewport";
import { ChartAnimationPlugin } from "../chart/chartJs/chartjs_animation_owl_plugin";
import { ChartMenu } from "../chart/chart_menu/chart_menu";
import { CarouselScrollPlugin } from "./carousel_scroll_owl_plugin";

export class CarouselFigure extends OSComponent {
  static template = "o-spreadsheet-CarouselFigure";
  static components = { ChartMenu, MenuPopover, StandaloneViewport };

  protected props = useProps({
    figureUI: types.FigureUI(),
    editFigureStyle: types.function<(properties: CSSProperties) => void>().optional(),
    isFullScreen: types.boolean().optional(),
    openContextMenu: types.function<(anchorRect: Rect, onClose?: () => void) => void>().optional(),
  });

  private carouselTabsRef = signal.ref();
  private carouselTabsDropdownRef = signal.ref();

  private menuState = proxy<MenuState>({ isOpen: false, anchorRect: null, menuItems: [] });
  private hiddenItems: CarouselItem[] = [];

  protected chartAnimationPlugin = usePlugin(ChartAnimationPlugin);
  private fullScreenFigurePlugin = usePlugin(FullScreenFigurePlugin);
  private sidePanelPlugin = usePlugin(SidePanelPlugin);
  private carouselScrollPlugin = usePlugin(CarouselScrollPlugin);

  setup(): void {
    onPatched(() => {
      this.updateTabsVisibility();
    });
  }

  get carousel(): Carousel {
    return this.model().getters.getCarousel(this.props.figureUI.id);
  }

  get selectedCarouselItemIndex(): number | undefined {
    return this.model().getters.getSelectedCarouselItemIndex(this.props.figureUI.id);
  }

  get selectedCarouselItem(): CarouselItem | undefined {
    return this.model().getters.getSelectedCarouselItem(this.props.figureUI.id);
  }

  get chartComponent(): new (...args: any) => Component {
    const selectedItem = this.selectedCarouselItem;
    if (selectedItem?.type !== "chart") {
      throw new Error("Selected item is not a chart");
    }
    const type = this.model().getters.getChartType(selectedItem.chartId);
    const component = chartComponentRegistry.get(type);
    if (!component) {
      throw new Error(`Component is not defined for type ${type}`);
    }
    return component;
  }

  onCarouselDoubleClick() {
    if (this.model().getters.isReadonly()) {
      return;
    }
    this.model().dispatch("SELECT_FIGURE", { figureId: this.props.figureUI.id });
    this.sidePanelPlugin.open("CarouselPanel", { figureId: this.props.figureUI.id });
  }

  onCarouselChartDoubleClick() {
    if (this.selectedCarouselItem?.type !== "chart") {
      return;
    }
    const chartId = this.selectedCarouselItem.chartId;
    this.model().dispatch("SELECT_FIGURE", { figureId: this.props.figureUI.id });
    this.sidePanelPlugin.open("ChartPanel", { chartId });
  }

  isItemSelected(itemIndex: number): boolean {
    return this.selectedCarouselItemIndex === itemIndex;
  }

  getItemTitle(item: CarouselItem): string {
    return getCarouselItemTitle(this.model().getters, item);
  }

  onCarouselTabClick(itemIndex: number) {
    this.model().dispatch("UPDATE_CAROUSEL_ACTIVE_ITEM", {
      carouselId: this.props.figureUI.id,
      sheetId: this.model().getters.getActiveSheetId(),
      itemIndex,
    });
    const item = this.carousel.items[itemIndex];
    if (item.type === "chart") {
      const animationChartId = item.chartId + (this.props.isFullScreen ? "-fullscreen" : "");
      this.chartAnimationPlugin.enableAnimationForChart(animationChartId);
    }
  }

  get carouselStyle(): string {
    const cssProperties: CSSProperties = {};
    const backgroundColor = this.model().getters.getSpreadsheetTheme().chartBackgroundColor;
    if (this.selectedCarouselItem?.type === "chart") {
      const chart = this.model().getters.getChartRuntime(this.selectedCarouselItem.chartId);
      if ("background" in chart && chart.background) {
        cssProperties["background-color"] = chart.background;
      } else if ("chartJsConfig" in chart) {
        cssProperties["background-color"] =
          chart.chartJsConfig.options?.plugins?.background?.color || backgroundColor;
      }
    } else {
      cssProperties["background-color"] = backgroundColor;
    }
    return cssPropertiesToCss(cssProperties);
  }

  get contentStyle(): string {
    return cssPropertiesToCss(rectToCss(this.carouselLayout.contentRect));
  }

  get headerStyle(): string {
    return cssPropertiesToCss({
      ...rectToCss(this.carouselLayout.headerRect),
      "line-height": String(this.carouselLayout.headerLineHeight),
    });
  }

  get separatorStyle(): string {
    const separatorRect = this.carouselLayout.separatorRect;
    return separatorRect ? cssPropertiesToCss(rectToCss(separatorRect)) : "";
  }

  get title(): string {
    return this.model().getters.dynamicTranslate(this.carousel.title?.text ?? "");
  }

  get titleStyle(): string {
    const style = { ...DEFAULT_CAROUSEL_TITLE_STYLE, ...this.carousel.title };
    return cssPropertiesToCss(cellTextStyleToCss(chartStyleToCellStyle(style)));
  }

  private updateTabsVisibility(): void {
    const tabsContainerEl = this.carouselTabsRef();
    const dropDownEl = this.carouselTabsDropdownRef();
    if (!tabsContainerEl || !dropDownEl) {
      return;
    }

    this.hiddenItems = [];

    const containerRect = getBoundingRectAsPOJO(tabsContainerEl);
    const tabs = Array.from(tabsContainerEl.children) as HTMLElement[];

    for (const tab of tabs) {
      tab.style.display = "block";
    }

    const tabWidths = tabs.map((tab) => getBoundingRectAsPOJO(tab).width);

    let currentWidth = 0;
    for (let i = 0; i < tabs.length; i++) {
      const shouldBeHidden = currentWidth + tabWidths[i] > containerRect.width;
      currentWidth += tabWidths[i];
      if (shouldBeHidden) {
        tabs[i].style.display = "none";
        this.hiddenItems.push(this.carousel.items[i]);
      }
    }

    dropDownEl.style.display = this.hiddenItems.length ? "block" : "none";
  }

  get menuId() {
    return "carousel-tabs-menu-";
  }

  toggleMenu(ev: MenuMouseEvent) {
    if (ev.closedMenuId === this.menuId) {
      this.menuState.isOpen = false;
      return;
    }
    const rect = getElBoundingRect(this.carouselTabsDropdownRef());
    const numberOfShownItems = this.carousel.items.length - this.hiddenItems.length;
    const menuItems: ActionSpec[] = this.hiddenItems.map((item, i) => {
      const itemIndex = numberOfShownItems + i;
      return {
        name: this.getItemTitle(item),
        execute: () => this.onCarouselTabClick(itemIndex),
        isActive: () => this.isItemSelected(itemIndex),
        isReadonlyAllowed: true,
      };
    });
    this.menuState.isOpen = true;
    this.menuState.anchorRect = rect;
    this.menuState.menuItems = createActions(menuItems);
  }

  toggleFullScreen() {
    this.fullScreenFigurePlugin.toggleFullScreenFigure(this.props.figureUI.id);
  }

  get fullScreenButtonTitle(): string {
    return this.props.isFullScreen ? _t("Exit Full Screen") : _t("Full Screen");
  }

  openContextMenu(event: MenuMouseEvent) {
    if (event.closedMenuId === "figure-context-menu") {
      return;
    }
    const target = event.currentTarget as HTMLElement;
    if (target) {
      this.props.openContextMenu?.(getBoundingRectAsPOJO(target));
    }
  }

  removeEmptyHeadersFromRange(range: Range): Range {
    if (range.invalidXc || range.invalidSheetName) {
      const id = this.props.figureUI.id;
      throw new Error(
        `Invalid range provided to carousel ${id} data view ${JSON.stringify(this.carousel)}`
      );
    }
    const zone = range.zone;
    let lastUsedRow = zone.top;
    const sheetId = range.sheetId;

    for (const position of cellPositions(sheetId, zone)) {
      if (this.model().getters.getEvaluatedCell(position).type === CellValueType.empty) {
        continue;
      }
      lastUsedRow = Math.max(lastUsedRow, position.row);
    }

    const newZone = { ...range.zone, bottom: lastUsedRow };
    return this.model().getters.getRangeFromZone(sheetId, newZone);
  }

  onResizeColumns(columnWeights: number[]) {
    const selectedItem = this.selectedCarouselItem;
    if (selectedItem?.type !== "carouselDataView") {
      return;
    }
    const carousel = this.model().getters.getCarousel(this.props.figureUI.id);
    const index = this.selectedCarouselItemIndex;
    if (index === undefined) {
      return;
    }
    const newItems = [...carousel.items];
    newItems[index] = { ...selectedItem, columnWeights };
    this.model().dispatch("UPDATE_CAROUSEL", {
      figureId: this.props.figureUI.id,
      sheetId: this.model().getters.getActiveSheetId(),
      definition: this.model().getters.carouselToCarouselData({ ...carousel, items: newItems }),
    });
  }

  get canResizeDataViewColumns() {
    return (
      !this.model().getters.isReadonly() &&
      !this.model().getters.isSheetLocked(this.model().getters.getActiveSheetId())
    );
  }

  get carouselLayout() {
    const rect: Rect = { ...this.props.figureUI, x: 0, y: 0 }; // {0, 0} to have positions relative to the figure
    return getCarouselLayout(rect, this.carousel, this.selectedCarouselItem);
  }

  get selectedDataViewKey(): string | undefined {
    const index = this.selectedCarouselItemIndex;
    if (index === undefined) {
      return undefined;
    }
    return getCarouselDataViewKey(this.carousel.items, index);
  }

  getDataViewScroll(dataViewKey: string): SheetDOMScrollInfo | undefined {
    return this.carouselScrollPlugin.getScroll(this.props.figureUI.id, dataViewKey);
  }

  saveDataViewScroll(dataViewKey: string, scroll: SheetDOMScrollInfo) {
    // Full screen shares the figure id: don't overwrite the inline scroll.
    if (!this.props.isFullScreen) {
      this.carouselScrollPlugin.saveScroll(this.props.figureUI.id, dataViewKey, scroll);
    }
  }
}
