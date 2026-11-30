import { onWillUpdateProps, proxy, signal, useProps } from "@odoo/owl";
import { ActionSpec } from "../../../actions/action";
import { DEFAULT_CAROUSEL_TITLE_STYLE } from "../../../constants";
import {
  getCarouselItemPreview,
  getCarouselItemTitle,
  getPoppedOutChartAnchor,
} from "../../../helpers/carousel_helpers";
import { SpreadsheetChart } from "../../../helpers/figures/chart";
import { deepEquals } from "../../../helpers/misc";
import { UuidGenerator } from "../../../helpers/uuid";
import { chartDataSourceRegistry } from "../../../registries/chart_data_source_registry";
import { chartTypeRegistry } from "../../../registries/chart_registry";
import { chartSubtypeRegistry } from "../../../registries/chart_subtype_registry";
import { useStore } from "../../../store_engine/store_hooks";
import { _t } from "../../../translation";
import { CHART_TYPES, ChartDefinition, TitleDesign } from "../../../types/chart/chart";
import { CarouselItem } from "../../../types/figure";
import { UID } from "../../../types/misc";
import { PropsOf } from "../../../types/props_of";
import { Store } from "../../../types/store_engine";
import { getBoundingRectAsPOJO } from "../../helpers/dom_helpers";
import { useDragAndDropListItems } from "../../helpers/drag_and_drop_dom_items_hook";
import { OSComponent } from "../../os_component";
import { Popover } from "../../popover/popover";
import { types } from "../../props_validation";
import { SelectionInput } from "../../selection_input/selection_input";
import { TextInput } from "../../text_input/text_input";
import { TextStyler } from "../chart/building_blocks/text_styler/text_styler";
import { ChartTypePickerPopover } from "../chart/chart_type_picker_popover/chart_type_picker_popover";
import { CogWheelMenu } from "../components/cog_wheel_menu/cog_wheel_menu";
import { Section } from "../components/section/section";
import { SidePanelStore } from "../side_panel/side_panel_plugin";

interface CarouselPanelState {
  popoverProps: PropsOf<Popover> | undefined;
  currentRanges: Record<number, string | undefined>;
}

export class CarouselPanel extends OSComponent {
  static template = "o-spreadsheet-CarouselPanel";
  static components = {
    Section,
    TextInput,
    TextStyler,
    CogWheelMenu,
    ChartTypePickerPopover,
    SelectionInput,
  };

  protected props = useProps({
    onCloseSidePanel: types.function(),
    figureId: types.UID(),
  });

  DEFAULT_CAROUSEL_TITLE_STYLE = DEFAULT_CAROUSEL_TITLE_STYLE;

  private dragAndDrop = useDragAndDropListItems();
  private previewListRef = signal.ref();
  addChartButton = signal.ref(HTMLButtonElement);

  private sidePanelStore!: Store<SidePanelStore>;
  state = proxy<CarouselPanelState>({ popoverProps: undefined, currentRanges: {} });

  setup() {
    this.sidePanelStore = useStore(SidePanelStore);
    let lastCarouselItems: CarouselItem[] = [...this.carouselItems];
    onWillUpdateProps(() => {
      if (!deepEquals(this.carouselItems, lastCarouselItems)) {
        this.dragAndDrop.cancel();
      }
      lastCarouselItems = [...this.carouselItems];
    });
  }

  get carouselItems(): CarouselItem[] {
    return this.model().getters.getCarousel(this.props.figureId).items;
  }

  get title(): TitleDesign | undefined {
    return this.model().getters.getCarousel(this.props.figureId).title;
  }

  get carousel() {
    return this.model().getters.getCarousel(this.props.figureId);
  }

  getPreviewDivStyle(index: number): string {
    return this.dragAndDrop.itemsStyle[index.toString()] || "";
  }

  addNewChartToCarousel(ev: MouseEvent) {
    if (this.state.popoverProps) {
      this.state.popoverProps = undefined;
      return;
    }
    const target = ev.currentTarget as HTMLElement;
    const { bottom, right } = target.getBoundingClientRect();
    this.state.popoverProps = {
      anchorRect: { x: right, y: bottom, width: 0, height: 0 },
      positioning: "top-right",
      verticalOffset: 0,
      maxWidth: target.parentElement?.getBoundingClientRect().width || 300,
    };
  }

  get supportedChartTypes() {
    return new Set(CHART_TYPES);
  }

  closePopover() {
    this.state.popoverProps = undefined;
  }

  onSelectChartType(type: string) {
    const newChartInfo = chartSubtypeRegistry.get(type);
    const ChartTypeBuilder = chartTypeRegistry.get(newChartInfo.chartType);
    const DataSourceBuilder = chartDataSourceRegistry.get("range");
    const definition = SpreadsheetChart.deleteInvalidKeys({
      ...ChartTypeBuilder.getDefinitionFromContextCreation({}, DataSourceBuilder),
      ...newChartInfo.subtypeDefinition,
    } as ChartDefinition);

    this.model().dispatch("ADD_NEW_CHART_TO_CAROUSEL", {
      carouselId: this.props.figureId,
      sheetId: this.carouselSheetId,
      newChartId: UuidGenerator.smallUuid(),
      chartDefinition: definition,
    });
    this.model().dispatch("SELECT_FIGURE", { figureId: this.props.figureId });
    this.sidePanelStore.open("ChartPanel");
  }

  isCarouselItemActive(itemIndex: number): boolean {
    return this.model().getters.getSelectedCarouselItemIndex(this.props.figureId) === itemIndex;
  }

  addDataViewToCarousel() {
    const carousel = this.model().getters.getCarousel(this.props.figureId);
    const selection = this.model().getters.getSelectedZone();
    const sheetId = this.model().getters.getActiveSheetId();
    this.updateItems([
      ...carousel.items,
      {
        type: "carouselDataView",
        range: this.model().getters.getRangeFromZone(sheetId, selection),
      },
    ]);
  }

  activateCarouselItem(itemIndex: number) {
    this.model().dispatch("UPDATE_CAROUSEL_ACTIVE_ITEM", {
      carouselId: this.props.figureId,
      sheetId: this.carouselSheetId,
      itemIndex,
    });
  }

  editCarouselItem(itemIndex: number) {
    const item = this.carouselItems[itemIndex];
    if (item.type === "chart") {
      this.activateCarouselItem(itemIndex);
      this.model().dispatch("SELECT_FIGURE", { figureId: this.props.figureId });
      this.sidePanelStore.open("ChartPanel", { chartId: item.chartId });
    }
  }

  renameCarouselItem(itemIndex: number, newName: string) {
    const item = this.carouselItems[itemIndex];
    const trimmedName = newName.trim();
    if (!item || !trimmedName || trimmedName === this.getItemTitle(item).toString()) {
      return;
    }
    const items = [...this.carouselItems];
    items[itemIndex] = { ...item, title: trimmedName };
    this.updateItems(items);
  }

  deleteCarouselItem(itemIndex: number) {
    const selectedItemIndex = this.model().getters.getSelectedCarouselItemIndex(
      this.props.figureId
    );
    const newItems = this.carouselItems.filter((_, i) => i !== itemIndex);
    this.updateItems(newItems);
    if (selectedItemIndex && itemIndex < selectedItemIndex) {
      this.model().dispatch("UPDATE_CAROUSEL_ACTIVE_ITEM", {
        carouselId: this.props.figureId,
        sheetId: this.carouselSheetId,
        itemIndex: selectedItemIndex - 1,
      });
    }
  }

  popOutCarouselItem(item: CarouselItem) {
    if (item.type !== "chart") {
      return;
    }
    const anchor = getPoppedOutChartAnchor(this.spEnv, this.carouselSheetId, this.props.figureId);
    this.model().dispatch("POPOUT_CHART_FROM_CAROUSEL", {
      sheetId: this.carouselSheetId,
      carouselId: this.props.figureId,
      chartId: item.chartId,
      ...anchor,
    });
  }

  duplicateCarouselChart(item: CarouselItem) {
    if (item.type !== "chart") {
      return;
    }
    this.model().dispatch("DUPLICATE_CAROUSEL_CHART", {
      sheetId: this.carouselSheetId,
      carouselId: this.props.figureId,
      chartId: item.chartId,
      duplicatedChartId: UuidGenerator.smallUuid(),
    });
  }

  onDragHandleMouseDown(index: number, event: MouseEvent) {
    if (event.button !== 0) {
      return;
    }
    const previewListEl = this.previewListRef();
    if (!previewListEl) {
      return;
    }
    const previewRects = Array.from(previewListEl.children).map((previewEl) =>
      getBoundingRectAsPOJO(previewEl)
    );
    const items = this.carouselItems.map((_, itemIndex) => ({
      id: itemIndex.toString(),
      size: previewRects[itemIndex].height,
      position: previewRects[itemIndex].y,
    }));
    this.dragAndDrop.start("vertical", {
      draggedItemId: index.toString(),
      initialMousePosition: event.clientY,
      items: items,
      scrollableContainerEl: previewListEl,
      onDragEnd: (itemId: string, finalIndex: number) => this.onDragEnd(index, finalIndex),
    });
  }

  private onDragEnd(originalIndex: number, finalIndex: number) {
    const selectedItemIndex = this.model().getters.getSelectedCarouselItemIndex(
      this.props.figureId
    );
    const item = this.carouselItems[originalIndex];
    if (!item || originalIndex === finalIndex || selectedItemIndex === undefined) {
      return;
    }
    const items = [...this.carouselItems];
    items.splice(originalIndex, 1);
    items.splice(finalIndex, 0, item);
    this.updateItems(items);
    if (originalIndex === selectedItemIndex) {
      this.activateCarouselItem(finalIndex);
    } else if (originalIndex < selectedItemIndex && finalIndex >= selectedItemIndex) {
      this.activateCarouselItem(selectedItemIndex - 1);
    } else if (originalIndex > selectedItemIndex && finalIndex <= selectedItemIndex) {
      this.activateCarouselItem(selectedItemIndex + 1);
    }
  }

  getItemTitle(item: CarouselItem): string {
    return getCarouselItemTitle(this.model().getters, item);
  }

  getItemPreview(item: CarouselItem): string {
    return getCarouselItemPreview(this.model().getters, item);
  }

  updateItems(items: CarouselItem[]) {
    this.model().dispatch("UPDATE_CAROUSEL", {
      figureId: this.props.figureId,
      sheetId: this.carouselSheetId,
      definition: this.model().getters.carouselToCarouselData({ ...this.carousel, items }),
    });
  }

  updateTitleText(title: string) {
    const carousel = this.model().getters.getCarousel(this.props.figureId);
    this.model().dispatch("UPDATE_CAROUSEL", {
      figureId: this.props.figureId,
      sheetId: this.carouselSheetId,
      definition: this.model().getters.carouselToCarouselData({
        ...carousel,
        title: {
          ...carousel.title,
          text: title,
        },
      }),
    });
  }

  updateTitleStyle(style: TitleDesign) {
    const carousel = this.model().getters.getCarousel(this.props.figureId);
    this.model().dispatch("UPDATE_CAROUSEL", {
      figureId: this.props.figureId,
      sheetId: this.carouselSheetId,
      definition: this.model().getters.carouselToCarouselData({
        ...carousel,
        title: {
          ...carousel.title,
          ...style,
        },
      }),
    });
  }

  get carouselAddChartInfoMessage(): string {
    return _t(
      "Add a chart to the carousel. You can also add a chart by dragging and dropping it over the carousel figure."
    );
  }

  getCogWheelMenuItems(itemIndex: number): ActionSpec[] {
    const item = this.carouselItems[itemIndex];
    const actions: ActionSpec[] = [];
    if (item.type === "chart") {
      actions.push({
        name: _t("Edit chart"),
        execute: () => this.editCarouselItem(itemIndex),
        icon: "o-spreadsheet-Icon.EDIT",
      });
      actions.push({
        name: _t("Pop out chart"),
        execute: () => this.popOutCarouselItem(item),
        icon: "o-spreadsheet-Icon.EXTERNAL",
      });
      actions.push({
        name: _t("Duplicate chart"),
        execute: () => this.duplicateCarouselChart(item),
        icon: "o-spreadsheet-Icon.COPY",
      });
    }
    actions.push({
      name: _t("Delete item"),
      execute: () => this.deleteCarouselItem(itemIndex),
      icon: "o-spreadsheet-Icon.TRASH",
    });
    return actions;
  }

  get carouselSheetId(): UID {
    const sheetId = this.model().getters.getFigureSheetId(this.props.figureId);
    if (!sheetId) {
      throw new Error("Could not find the sheetId of the carousel figure");
    }
    return sheetId;
  }

  getItemRangeString(item: CarouselItem): string {
    if (item.type !== "carouselDataView" || !item.range) {
      return "";
    }
    return this.model().getters.getRangeString(item.range);
  }

  onSelectionInputChanged(index: number, ranges: string[]) {
    this.state.currentRanges[index] = ranges[0];
  }

  onSelectionInputConfirmed(index: number) {
    const currentRange = this.state.currentRanges[index];
    if (this.carouselItems[index]?.type !== "carouselDataView" || !currentRange) {
      return;
    }
    const items = [...this.carouselItems];
    items[index] = {
      ...(items[index] as Extract<CarouselItem, { type: "carouselDataView" }>),
      range: this.model().getters.getRangeFromSheetXC(
        this.model().getters.getActiveSheetId(),
        currentRange
      ),
    };
    this.updateItems(items);
  }
}
