import {
  computed,
  PluginInstance,
  providePlugins,
  proxy,
  signal,
  untrack,
  useOnChange,
  usePlugin,
  useProps,
} from "@odoo/owl";
import { deepEquals, sumArray } from "../../helpers/misc";
import { CellHoverOverlayPlugin } from "../../owl_plugins/cell_hover_overlay_owl_plugin";
import {
  DelayedHoveredCellPlugin,
  HoveredCellPlugin,
} from "../../owl_plugins/hovered_cell_owl_plugin";
import { HoveredIconPlugin } from "../../owl_plugins/hovered_icon_plugin";
import { RendererPlugin } from "../../owl_plugins/renderer_plugin";
import { ViewportsPlugin, ViewportsPluginInstance } from "../../owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { HeaderIndex } from "../../types/misc";
import { Range } from "../../types/range";
import { DOMDimension, Rect, SheetDOMScrollInfo } from "../../types/rendering";
import { ClickableCellsOverlay } from "../clickable_cells_overlay/clickable_cells_overlay";
import { ClickableCellsPlugin } from "../dashboard/clickable_cell_owl_plugin";
import { GridOverlay } from "../grid_overlay/grid_overlay";
import { GridPopover } from "../grid_popover/grid_popover";
import { cssPropertiesToCss } from "../helpers/css";
import { getElBoundingRect } from "../helpers/dom_helpers";
import { startDnd } from "../helpers/drag_and_drop";
import { useGridDrawing } from "../helpers/draw_grid_hook";
import { useWheelHandler } from "../helpers/wheel_hook";
import { OSComponent } from "../os_component";
import { CellPopoverPlugin } from "../popover/cell_popover_owl_plugin";
import { types } from "../props_validation";
import { VerticalScrollBar } from "../scrollbar/scrollbar_vertical";
import { StandaloneViewportPlugin } from "./standalone_viewport_owl_plugin";

interface ColResizer {
  col: HeaderIndex;
  style: string;
}

interface DnDResizeState {
  col: HeaderIndex | undefined;
}

export class StandaloneViewport extends OSComponent {
  static template = "o-spreadsheet-StandaloneViewport";
  static components = { VerticalScrollBar, GridOverlay, ClickableCellsOverlay, GridPopover };

  protected props = useProps({
    range: types.Range(),
    canResizeColumns: types.boolean().optional(true),
    onResizeColumns: types.function<(columnWeights: number[] | undefined) => void>().optional(),
    columnWeights: types.array<number>().optional(),
    size: types.object<DOMDimension>(),
    initialScroll: types.function<() => SheetDOMScrollInfo | undefined>().optional(),
    onScroll: types.function<(scroll: SheetDOMScrollInfo) => void>().optional(),
  });

  private canvasRef = signal.ref(HTMLCanvasElement);
  private containerRef = signal.ref();

  private standaloneViewportPlugin!: PluginInstance<typeof StandaloneViewportPlugin>;

  dndState = proxy<DnDResizeState>({
    col: undefined,
  });

  onMouseWheel!: (ev: WheelEvent) => void;

  viewPlugin!: ViewportsPluginInstance;
  zoomPlugin = usePlugin(ZoomPlugin);
  cellPopovers!: PluginInstance<typeof CellPopoverPlugin>;

  setup() {
    providePlugins(
      [
        ViewportsPlugin,
        HoveredCellPlugin,
        DelayedHoveredCellPlugin,
        CellHoverOverlayPlugin,
        ClickableCellsPlugin,
        HoveredIconPlugin,
        CellPopoverPlugin,
        StandaloneViewportPlugin,
      ],
      {
        viewedRange: this.props.range,
        customColWeights: this.props.columnWeights,
      }
    );
    this.viewPlugin = usePlugin(ViewportsPlugin);
    this.standaloneViewportPlugin = usePlugin(StandaloneViewportPlugin);
    this.cellPopovers = usePlugin(CellPopoverPlugin);
    providePlugins([RendererPlugin], { layers: ["Background", "Chart"] });
    const rendererPlugin = usePlugin(RendererPlugin);

    // Use computed on the props instead of the props themselves to not trigger the effect on object reference changes
    const range = computed<Range>(() => this.props.range, { equals: deepEquals });
    const columnsWeights = computed<number[] | undefined>(() => this.props.columnWeights, {
      equals: deepEquals,
    });
    const size = computed<DOMDimension>(() => this.props.size, { equals: deepEquals });

    // Only run the effect when any of the dependencies change, the content of the effect is untracked to avoid registering
    // the effect to the signals it writes to
    useOnChange(
      () => [
        range(),
        columnsWeights(),
        size(),
        this.zoomPlugin.scrollBarWidth(),
        this.dndState.col,
        this.hasVerticalScrollBar,
      ],
      (range, columnsWeights, size, scrollBarWidth, dndCol, hasVerticalScrollBar) => {
        this.standaloneViewportPlugin.setRange(range);
        if (dndCol === undefined) {
          this.standaloneViewportPlugin.setCustomColWeights(columnsWeights);
        }
        const { width, height } = size;
        const contentWidth = hasVerticalScrollBar ? width - scrollBarWidth : width;
        this.standaloneViewportPlugin.setContainerSize(contentWidth, height);
      }
    );

    // Container already sized by the effect above: offset is clamped and set before first draw.
    const initialScroll = this.props.initialScroll?.();
    if (initialScroll) {
      this.viewPlugin.setViewportOffset({
        offsetX: initialScroll.scrollX,
        offsetY: initialScroll.scrollY,
      });
    }
    // Deep-compared to ignore unrelated viewport updates; undefined once the sheet is deleted.
    const scroll = computed(
      () =>
        untrack(() => this.model().getters.tryGetSheet(this.props.range.sheetId))
          ? this.viewPlugin.activeSheetScrollInfo
          : undefined,
      { equals: deepEquals }
    );
    // Saved on change: on drag & drop the new copy mounts before the old unmounts.
    useOnChange(
      () => [scroll()],
      (value) => value && this.props.onScroll?.(value),
      { initialRun: false }
    );

    useGridDrawing({
      canvasRef: this.canvasRef,
      renderingCtx: () => this.standaloneViewportPlugin.renderingContext,
      rendererPlugin,
    });

    this.onMouseWheel = useWheelHandler((deltaX, deltaY, ev) => {
      if (this.hasVerticalScrollBar) {
        ev.stopPropagation();
        ev.preventDefault();

        const scroll = this.viewPlugin.activeSheetScrollInfo;
        this.viewPlugin.setViewportOffset({
          offsetX: scroll.scrollX + deltaX,
          offsetY: scroll.scrollY + deltaY,
        });
      }
    });
  }

  /**
   * Whether the rows of the displayed range are taller than the space given to the component.
   *
   * This is deliberately computed from the model and not from the viewport: the viewport height is
   * an *output* of this component (`setContainerSize` resizes it), so reading it here would make
   * the effect computing the container width depend on its own writes.
   */
  get hasVerticalScrollBar() {
    const { sheetId, zone } = this.props.range;
    const getters = this.model().getters;
    if (!getters.tryGetSheet(sheetId)) {
      return false;
    }
    const lastRow = Math.min(zone.bottom, getters.getNumberRows(sheetId) - 1);
    const firstRow = Math.min(zone.top, lastRow);
    const displayedRowsHeight =
      getters.getRowDimensions(sheetId, lastRow).end -
      getters.getRowDimensions(sheetId, firstRow).start;
    return displayedRowsHeight > this.props.size.height;
  }

  get scrollBarContainerStyle() {
    return cssPropertiesToCss({
      width: `${this.zoomPlugin.scrollBarWidth()}px`,
    });
  }

  onCellDoubleClicked(col: HeaderIndex, row: HeaderIndex, ev: MouseEvent) {
    if (!this.model().getters.isDashboard()) {
      ev.stopPropagation();
      const activeSheetId = this.model().getters.getActiveSheetId();
      if (this.props.range.sheetId !== activeSheetId) {
        this.model().dispatch("ACTIVATE_SHEET", {
          sheetIdFrom: activeSheetId,
          sheetIdTo: this.props.range.sheetId,
        });
      }
      this.model().selection.selectCell(col, row);
      return;
    }
  }

  get gridOverlayDimensions() {
    const { sheetId, zone } = this.props.range;
    const rect = this.viewPlugin.viewports().getVisibleRect(sheetId, zone);
    return cssPropertiesToCss({ height: `${rect.height}px`, width: `${rect.width}px` });
  }

  get colResizers(): ColResizer[] {
    const resizers: ColResizer[] = [];
    const zone = this.props.range.zone;
    const sheetId = this.props.range.sheetId;
    for (let col = zone.left; col < zone.right; col++) {
      if (this.model().getters.isColHidden(sheetId, col)) {
        continue;
      }
      const colDimensions = this.viewPlugin.viewports().getColDimensionsInViewport(sheetId, col);
      const style = cssPropertiesToCss({ left: `${colDimensions.end}px` });
      resizers.push({ style, col });
    }
    return resizers;
  }

  onResizerPointerDown(ev: MouseEvent, resizer: ColResizer) {
    if (ev.button !== 0) {
      return;
    }
    this.dndState.col = resizer.col;

    const initialX = this.zoomPlugin.getZoomedEvent(ev).clientX;
    const startingColWeights = this.standaloneViewportPlugin.columnWeights;
    const totalWeight = sumArray(startingColWeights);
    let deltaX = 0;

    const onMouseUp = (ev: MouseEvent) => {
      this.dndState.col = undefined;
      if (deltaX) {
        this.props.onResizeColumns?.(this.standaloneViewportPlugin.columnWeights);
      }
    };
    const onMouseMove = (ev: MouseEvent) => {
      deltaX = this.zoomPlugin.getZoomedEvent(ev).clientX - initialX;

      const weightDelta = (deltaX / this.props.size.width) * totalWeight;
      this.standaloneViewportPlugin.resizeColumn(resizer.col, weightDelta, startingColWeights);
    };
    startDnd(onMouseMove, onMouseUp);
  }

  onResizerDoubleClick() {
    this.props.onResizeColumns?.(undefined);
  }

  getGridRect(): Rect {
    return {
      ...getElBoundingRect(this.containerRef()),
      ...this.viewPlugin.sheetViewDimensionWithHeaders,
    };
  }
}
