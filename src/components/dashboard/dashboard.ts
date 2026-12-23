import { providePlugins, signal, usePlugin } from "@odoo/owl";
import { getVisibleSheetSize } from "../../helpers/rectangle";
import { DevicePixelRatioPlugin } from "../../owl_plugins/device_pixel_ratio_owl_plugin";
import { RendererPlugin } from "../../owl_plugins/renderer_plugin";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { Pixel } from "../../types/misc";
import { DOMCoordinates, GridLayout, OrderedLayers, Rect } from "../../types/rendering";
import { ClickableCellsOverlay } from "../clickable_cells_overlay/clickable_cells_overlay";
import { FiguresContainer } from "../figures/figure_container/figure_container";
import { GridOverlay } from "../grid_overlay/grid_overlay";
import { GridPopover } from "../grid_popover/grid_popover";
import { cssPropertiesToCss } from "../helpers/css";
import { getCssZoomedElementRect, getElBoundingRect } from "../helpers/dom_helpers";
import { useGridDrawing } from "../helpers/draw_grid_hook";
import { useTouchHandlers } from "../helpers/touch_handlers_hook";
import { useWheelHandler } from "../helpers/wheel_hook";
import { OSComponent } from "../os_component";
import { CellPopoverPlugin } from "../popover/cell_popover_owl_plugin";
import { Popover } from "../popover/popover";
import { HorizontalScrollBar } from "../scrollbar/scrollbar_horizontal";
import { VerticalScrollBar } from "../scrollbar/scrollbar_vertical";
import { HoveredTablePlugin } from "../tables/hovered_table_plugin";

export class SpreadsheetDashboard extends OSComponent {
  static template = "o-spreadsheet-SpreadsheetDashboard";
  static components = {
    GridOverlay,
    GridPopover,
    Popover,
    VerticalScrollBar,
    HorizontalScrollBar,
    ClickableCellsOverlay,
    FiguresContainer,
  };

  protected cellPopovers = usePlugin(CellPopoverPlugin);

  onMouseWheel!: (ev: WheelEvent) => void;
  canvasPosition!: DOMCoordinates;
  private viewPlugin = usePlugin(ViewportsPlugin);
  private zoomPlugin = usePlugin(ZoomPlugin);
  private devicePixelRatioPlugin = usePlugin(DevicePixelRatioPlugin);

  private dashboardRef = signal.ref();
  private gridRef = signal.ref();
  private canvasRef = signal.ref(HTMLCanvasElement);

  setup() {
    const layers = OrderedLayers().filter((layer) => layer !== "Headers");
    providePlugins([HoveredTablePlugin, RendererPlugin], { layers });
    const rendererPlugin = usePlugin(RendererPlugin);

    useGridDrawing({
      canvasRef: this.canvasRef,
      renderingCtx: () => ({
        dpr: this.devicePixelRatioPlugin.devicePixelRatio() || 1,
        viewports: this.viewPlugin.viewports(),
        ...this.model().getters.getSelectionState(),
        hideGridLines: true,
      }),
      rendererPlugin,
    });
    this.onMouseWheel = useWheelHandler({
      onScroll: this.moveCanvas.bind(this),
      onZoom: this.zoomAroundPoint.bind(this),
    });

    useTouchHandlers(this.gridRef, {
      updateScroll: this.moveCanvas.bind(this),
      canMoveUp: () => {
        const { scrollY } = this.viewPlugin.activeSheetScrollInfo;
        return scrollY > 0;
      },
      canMoveDown: () => {
        const { maxOffsetY } = this.viewPlugin.maximumSheetOffset;
        const { scrollY } = this.viewPlugin.activeSheetScrollInfo;
        return scrollY < maxOffsetY;
      },
      updateZoom: (factor, center) =>
        this.zoomAroundPoint(this.zoomPlugin.zoomLevel() * factor, center),
    });
  }

  get gridContainer() {
    const maxWidth = this.getMaxSheetWidth();
    return cssPropertiesToCss({ "max-width": `${maxWidth}px` });
  }

  get gridOverlayDimensions() {
    return cssPropertiesToCss({
      height: "100%",
      width: "100%",
    });
  }

  onClosePopover() {
    this.cellPopovers.close();
  }

  onGridResized() {
    const zoom = this.zoomPlugin.zoomLevel();
    this.viewPlugin.resizeSheetView(this.getGridLayout(zoom).sheetView);
  }

  private zoomAroundPoint(zoom: number, clientPoint: DOMCoordinates) {
    this.viewPlugin.setZoomAroundPoint(zoom, clientPoint, (zoom) => this.getGridLayout(zoom));
  }

  private moveCanvas(deltaX: Pixel, deltaY: Pixel) {
    const { scrollX, scrollY } = this.viewPlugin.activeSheetScrollInfo;
    this.viewPlugin.setViewportOffset({ offsetX: scrollX + deltaX, offsetY: scrollY + deltaY });
  }

  getGridRect(): Rect {
    return {
      ...getElBoundingRect(this.gridRef()),
      ...this.viewPlugin.sheetViewDimensionWithHeaders,
    };
  }

  /**
   * Computed from the zoom argument rather than measured, because the page
   * still shows the previous zoom while zooming.
   */
  private getGridLayout(zoom: number): GridLayout {
    const dashboard = getCssZoomedElementRect(this.dashboardRef());
    const maxSheetWidth = this.getMaxSheetWidth();
    const centeringOffset = Math.max(0, (dashboard.width - maxSheetWidth * zoom) / 2);
    return {
      position: { x: dashboard.x + centeringOffset, y: dashboard.y },
      sheetView: {
        width: Math.min(maxSheetWidth, getVisibleSheetSize(dashboard.width, zoom)),
        height: getVisibleSheetSize(dashboard.height, zoom),
        gridOffsetX: 0,
        gridOffsetY: 0,
      },
    };
  }

  private getMaxSheetWidth(): Pixel {
    const sheetId = this.viewPlugin.displayedSheetId();
    const { right } = this.model().getters.getSheetZone(sheetId);
    return this.model().getters.getColDimensions(sheetId, right).end;
  }

  get dashboardStyle() {
    const style = { zoom: this.zoomPlugin.zoomLevel().toString() };
    return cssPropertiesToCss(style);
  }

  get backgroundStyle() {
    const sheet = this.model().getters.getActiveSheet();
    return cssPropertiesToCss({ "background-color": sheet.backgroundColor });
  }
}
