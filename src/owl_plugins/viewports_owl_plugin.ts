import { PluginInstance, signal, usePlugin } from "@odoo/owl";
import {
  CellPosition,
  FigureUI,
  HeaderDimensions,
  HeaderIndex,
  PaneDivision,
  Pixel,
  ReadonlyView,
  SheetViewDimensions,
  UID,
  ViewportsGetters,
  Zone,
} from "..";
import { invalidateEvaluationCommands } from "../command_registry";
import { FOOTER_HEIGHT, getDefaultSheetViewSize } from "../constants";
import { deepEquals } from "../helpers/misc";
import { ViewportCollection } from "../helpers/viewport_collection";
import { Command } from "../types/commands";
import {
  DOMCoordinates,
  DOMDimension,
  GridLayout,
  Rect,
  SheetDOMScrollInfo,
  Viewport,
} from "../types/rendering";
import { OwlPluginWithModel } from "./owl_plugin_with_model";
import { ZoomPlugin } from "./zoom_plugin";

type getHeaderDimensionsCallback = (
  sheetId: UID,
  dimension: "COL" | "ROW",
  index: number
) => HeaderDimensions;

export type ReadonlyViewportCollection = ReadonlyView<ViewportCollection>;

export type ViewportsPluginInstance = PluginInstance<typeof ViewportsPlugin>;

function getOffsetInGrid(
  clientPoint: DOMCoordinates,
  gridPosition: DOMCoordinates,
  zoom: number
): DOMCoordinates {
  return {
    x: (clientPoint.x - gridPosition.x) / zoom,
    y: (clientPoint.y - gridPosition.y) / zoom,
  };
}

/** Keeps the zoom point in place. `fixedSize` is the non-scrolling headers + frozen panes. */
function getScrollAfterZoom(
  scroll: Pixel,
  pointBeforeZoom: Pixel,
  pointAfterZoom: Pixel,
  fixedSize: Pixel
): Pixel {
  if (pointBeforeZoom <= fixedSize) {
    return scroll;
  }
  return scroll + pointBeforeZoom - pointAfterZoom;
}

/**
 * Viewports plugin.
 *
 * This plugin manages all things related to all viewport states.
 *
 */
export class ViewportsPlugin extends OwlPluginWithModel {
  private zoomPlugin = usePlugin(ZoomPlugin);
  private getHeaderDimensionsCallback = this.model().getters.getHeaderDimensions;
  private getFooterSizeCallback = this.getFooterSize.bind(this);
  private getZoomLevelCallback = () => this.zoomPlugin.zoomLevel();
  private zoneToDisplay: Zone | undefined = undefined;

  private collection: ViewportCollection = new ViewportCollection({
    getters: this.buildViewportGetters(this.getHeaderDimensionsCallback),
    paneDivision: this.getPaneDivisions(),
    sheetViewHeight: getDefaultSheetViewSize(),
    sheetViewWidth: getDefaultSheetViewSize(),
    getZoomLevel: this.getZoomLevelCallback,
    getFooterSize: this.getFooterSizeCallback,
  });
  private sheetsWithDirtyViewports: Set<UID> = new Set();

  displayedSheetId = signal(this.model().getters.getActiveSheetId());

  /**
   * Main viewport signal. Will be invalidated on each change affecting the viewports.
   *
   * Internal methods/mutators should call `this.collection` instead of this signal, otherwise an
   * effect changing the viewport would also be subscribed to this signal.
   */
  viewports = signal<ReadonlyViewportCollection>(this.collection);

  setup() {
    super.setup();
    this.collection.resetViewports(this.displayedSheetId());
  }

  private invalidate() {
    signal.trigger(this.viewports);
  }

  protected handle(cmd: Command) {
    // changing the evaluation can hide/show rows because of data filters
    if (invalidateEvaluationCommands.has(cmd.type)) {
      for (const sheetId of this.model().getters.getSheetIds()) {
        this.sheetsWithDirtyViewports.add(sheetId);
      }
    }

    switch (cmd.type) {
      case "UNDO":
      case "REDO":
        this.collection.cleanViewports();
        for (const sheetId of this.model().getters.getSheetIds()) {
          this.sheetsWithDirtyViewports.add(sheetId);
          this.syncPaneDivision(sheetId);
        }
        break;
      case "UNFREEZE_ROWS":
      case "UNFREEZE_COLUMNS":
      case "FREEZE_COLUMNS":
      case "FREEZE_ROWS":
      case "UNFREEZE_COLUMNS_ROWS":
      case "REMOVE_COLUMNS_ROWS":
      case "ADD_COLUMNS_ROWS":
        this.sheetsWithDirtyViewports.add(cmd.sheetId);
        this.syncPaneDivision(cmd.sheetId);
        break;
      case "DUPLICATE_SHEET":
        this.sheetsWithDirtyViewports.add(cmd.sheetIdTo);
        this.syncPaneDivision(cmd.sheetIdTo);
        break;
      case "REMOVE_TABLE":
      case "UPDATE_TABLE":
      case "UPDATE_FILTER":
      case "RESIZE_COLUMNS_ROWS":
      case "HIDE_COLUMNS_ROWS":
      case "UNHIDE_COLUMNS_ROWS":
      case "UNGROUP_HEADERS":
      case "GROUP_HEADERS":
      case "FOLD_HEADER_GROUP":
      case "UNFOLD_HEADER_GROUP":
      case "FOLD_HEADER_GROUPS_IN_ZONE":
      case "UNFOLD_HEADER_GROUPS_IN_ZONE":
      case "UNFOLD_ALL_HEADER_GROUPS":
      case "FOLD_ALL_HEADER_GROUPS":
        this.sheetsWithDirtyViewports.add(cmd.sheetId);
        break;
      // Either the content, format or style can impact the header sizes of a sheet
      // As such, every command can have a potential effect on the viewport
      case "UPDATE_CELL":
      case "SET_FORMATTING":
        for (const sheetId of this.model().getters.getSheetIds()) {
          this.sheetsWithDirtyViewports.add(sheetId);
        }
        break;
      case "DELETE_SHEET":
        this.collection.cleanViewports();
        this.sheetsWithDirtyViewports.delete(cmd.sheetId);
        break;
    }
  }

  protected finalize() {
    let hasChanged = this.sheetsWithDirtyViewports.size > 0;
    for (const sheetId of this.sheetsWithDirtyViewports) {
      this.collection.resetViewports(sheetId);
    }
    this.sheetsWithDirtyViewports = new Set();

    for (const sheetId of this.model().getters.getSheetIds()) {
      if (!this.collection.viewports[sheetId]?.bottomRight) {
        this.collection.resetViewports(sheetId);
        hasChanged = true;
      }
    }

    if (hasChanged) {
      this.invalidate();
    }
  }

  private syncPaneDivision(sheetId: UID) {
    this.collection.setPaneDivision(sheetId, this.model().getters.getPaneDivisions(sheetId));
  }

  setDisplayedSheetId(sheetId: UID) {
    this.displayedSheetId.set(sheetId);
    this.collection.resetViewports(sheetId);
    this.invalidate();
  }

  setViewportOffset(offset: { offsetX: Pixel; offsetY: Pixel }) {
    const sheetId = this.displayedSheetId();
    if (
      !this.collection.checkScrollingDirection(sheetId, offset) ||
      !this.collection.checkIfViewportsWillChange(sheetId, offset)
    ) {
      return;
    }
    this.collection.setSheetViewOffset(sheetId, offset.offsetX, offset.offsetY);
    this.invalidate();
  }

  resizeSheetView(dimensions: SheetViewDimensions) {
    if (
      !this.collection.checkValuesAreDifferent(dimensions) ||
      !this.collection.checkPositiveDimension(dimensions)
    ) {
      return;
    }
    this.collection.resizeSheetView(dimensions);
    this.invalidate();
  }

  /**
   * Zoom while keeping the part of the sheet under `clientPoint` at the same place on the screen.
   *
   * @param getGridLayout the grid layout at any zoom, also before the page shows it
   */
  setZoomAroundPoint(
    zoom: number,
    clientPoint: DOMCoordinates,
    getGridLayout: (zoom: number) => GridLayout
  ) {
    const sheetId = this.displayedSheetId();
    const oldZoom = this.zoomPlugin.zoomLevel();
    const { scrollX, scrollY } = this.collection.getSheetScrollInfo(sheetId);
    const pointBefore = getOffsetInGrid(clientPoint, getGridLayout(oldZoom).position, oldZoom);

    this.zoomPlugin.setZoom(zoom);
    const newZoom = this.zoomPlugin.zoomLevel();
    if (newZoom === oldZoom) {
      return;
    }
    const { position, sheetView } = getGridLayout(newZoom);
    // the scroll is clipped to the sheet view size, which depends on the zoom
    this.resizeSheetView(sheetView);

    const pointAfter = getOffsetInGrid(clientPoint, position, newZoom);
    const gridOffset = this.collection.getGridOffset();
    const frozenPanesSize = this.collection.getMainViewportCoordinates(sheetId);
    const fixedWidth = gridOffset.x + frozenPanesSize.x;
    const fixedHeight = gridOffset.y + frozenPanesSize.y;
    // an axis can no longer scroll once its frozen panes fill the sheet view
    const { canScrollHorizontally, canScrollVertically } =
      this.collection.getMainInternalViewport(sheetId);
    this.setViewportOffset({
      offsetX: canScrollHorizontally
        ? getScrollAfterZoom(scrollX, pointBefore.x, pointAfter.x, fixedWidth)
        : 0,
      offsetY: canScrollVertically
        ? getScrollAfterZoom(scrollY, pointBefore.y, pointAfter.y, fixedHeight)
        : 0,
    });
  }

  shiftViewportDown() {
    const sheetId = this.displayedSheetId();
    const { top, viewportHeight, boundaryTopY } = this.collection.getMainInternalViewport(sheetId);
    const topRowDims = this.model().getters.getRowDimensions(sheetId, top);
    this.shiftVertically(topRowDims.start + viewportHeight - boundaryTopY);
    this.invalidate();
  }

  shiftViewportUp() {
    const sheetId = this.displayedSheetId();
    const { top, viewportHeight, boundaryTopY } = this.collection.getMainInternalViewport(sheetId);
    const topRowDims = this.model().getters.getRowDimensions(sheetId, top);
    this.shiftVertically(topRowDims.end - boundaryTopY - viewportHeight);
    this.invalidate();
  }

  scrollToCell(sheetId: UID, col: HeaderIndex, row: HeaderIndex) {
    if (this.sheetsWithDirtyViewports.has(sheetId)) {
      // we mark the viewports dirty when we cannot update them without waiting for finalize. Trying to refreshViewport would crash.
      return;
    }
    this.collection.refreshViewport(sheetId, { col, row });
    this.invalidate();
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  get sheetViewDimensionWithHeaders(): DOMDimension {
    return this.viewports().getSheetViewDimensionWithHeaders();
  }

  get sheetViewDimension(): DOMDimension {
    return this.viewports().getSheetViewDimension();
  }

  get gridOffset(): DOMCoordinates {
    return this.viewports().getGridOffset();
  }

  getCartesianCoordinates(x: Pixel, y: Pixel): [HeaderIndex, HeaderIndex] {
    return [
      this.viewports().getColIndex(this.displayedSheetId(), x),
      this.viewports().getRowIndex(this.displayedSheetId(), y),
    ];
  }

  /** type as pane, not viewport but basically pane extends viewport */
  get activeMainViewport(): Viewport {
    return this.viewports().getMainViewport(this.displayedSheetId());
  }

  /**
   * Return the DOM scroll info of the active sheet, ie. the offset between the viewport left/top side and
   * the grid left/top side, corresponding to the scroll of the scrollbars and not snapped to the grid.
   */
  get activeSheetScrollInfo(): SheetDOMScrollInfo {
    return this.viewports().getSheetScrollInfo(this.displayedSheetId());
  }

  get visibleCols(): HeaderIndex[] {
    return this.viewports().getSheetViewVisibleCols(this.displayedSheetId());
  }

  get visibleRows(): HeaderIndex[] {
    return this.viewports().getSheetViewVisibleRows(this.displayedSheetId());
  }

  /**
   * Get the positions of all the cells that are visible in the viewport, taking merges into account.
   */
  get visibleCellPositions(): CellPosition[] {
    return this.viewports().getVisibleCellPositions(this.displayedSheetId());
  }

  /**
   * Return the main viewport maximum size relative to the client size.
   */
  get mainViewportRect(): Rect {
    return this.viewports().getMainViewportRect(this.displayedSheetId());
  }

  get maximumSheetOffset(): { maxOffsetX: Pixel; maxOffsetY: Pixel } {
    return this.viewports().getMaximumSheetOffset(this.displayedSheetId());
  }

  /**
   * Returns the position of the MainViewport relatively to the start of the grid (without headers)
   * It corresponds to the summed dimensions of the visible cols/rows (in x/y respectively)
   * situated before the pane divisions.
   */
  get mainViewportCoordinates(): DOMCoordinates {
    return this.viewports().getMainViewportCoordinates(this.displayedSheetId());
  }

  get visibleFigures(): FigureUI[] {
    return this.viewports().getVisibleFigures(this.displayedSheetId());
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  /**
   * Shift the viewport vertically and move the selection anchor
   * such that it remains at the same place relative to the
   * viewport top.
   */
  private shiftVertically(offset: Pixel) {
    const sheetId = this.displayedSheetId();
    const { top } = this.collection.getMainInternalViewport(sheetId);
    const { scrollX } = this.collection.getSheetScrollInfo(sheetId);
    this.collection.setSheetViewOffset(sheetId, scrollX, offset);
    const { anchor } = this.model().getters.getSelection();
    if (anchor.cell.row >= this.model().getters.getPaneDivisions(sheetId).ySplit) {
      const deltaRow = this.collection.getMainInternalViewport(sheetId).top - top;
      this.model().selection.selectCell(anchor.cell.col, anchor.cell.row + deltaRow);
    }
  }

  private getPaneDivisions(): Record<UID, PaneDivision> {
    const paneDivisions: Record<UID, PaneDivision> = {};
    for (const sheetId of this.model().getters.getSheetIds()) {
      paneDivisions[sheetId] = this.model().getters.getPaneDivisions(sheetId);
    }
    return paneDivisions;
  }

  private getFooterSize() {
    return this.model().getters.isReadonly() ? 0 : FOOTER_HEIGHT;
  }

  setViewportArgs(args: {
    getHeaderDimensions?: getHeaderDimensionsCallback;
    getFooterSize?: () => Pixel;
    zoneToDisplay?: Zone;
  }) {
    let hasChanged = false;
    if (args.getHeaderDimensions && args.getHeaderDimensions !== this.getHeaderDimensionsCallback) {
      hasChanged = true;
      this.getHeaderDimensionsCallback = args.getHeaderDimensions;
    }
    if (args.getFooterSize && args.getFooterSize !== this.getFooterSizeCallback) {
      hasChanged = true;
      this.getFooterSizeCallback = args.getFooterSize;
    }
    if (args.zoneToDisplay && !deepEquals(args.zoneToDisplay, this.zoneToDisplay)) {
      hasChanged = true;
      this.zoneToDisplay = args.zoneToDisplay;
    }

    if (hasChanged) {
      this.rebuildViewports();
    }
  }

  rebuildViewports() {
    this.collection.changeViewportArgs({
      getters: this.buildViewportGetters(this.getHeaderDimensionsCallback),
      paneDivision: this.getPaneDivisions(),
      sheetViewHeight: this.collection.getSheetViewDimension().height,
      sheetViewWidth: this.collection.getSheetViewDimension().width,
      getZoomLevel: this.getZoomLevelCallback,
      getFooterSize: this.getFooterSizeCallback,
      zoneToDisplay: this.zoneToDisplay,
    });
    this.invalidate();
  }

  buildViewportGetters(
    getHeaderDimensions: (sheetId: UID, dimension: "COL" | "ROW", index: number) => HeaderDimensions
  ): ViewportsGetters {
    return {
      findLastVisibleColRowIndex: this.model().getters.findLastVisibleColRowIndex,
      isReadonly: this.model().getters.isReadonly,
      getMainCellPosition: this.model().getters.getMainCellPosition,
      getNextVisibleCellPosition: this.model().getters.getNextVisibleCellPosition,
      isColHidden: this.model().getters.isColHidden,
      isRowHidden: this.model().getters.isRowHidden,
      isHeaderHidden: this.model().getters.isHeaderHidden,
      getNumberHeaders: this.model().getters.getNumberHeaders,
      getSheetIds: this.model().getters.getSheetIds,
      tryGetSheet: this.model().getters.tryGetSheet,
      getNumberCols: this.model().getters.getNumberCols,
      getNumberRows: this.model().getters.getNumberRows,
      getSheetZone: this.model().getters.getSheetZone,
      getFigures: this.model().getters.getFigures,

      getColDimensions: (sheetId, index) => getHeaderDimensions(sheetId, "COL", index),
      getRowDimensions: (sheetId, index) => getHeaderDimensions(sheetId, "ROW", index),
      getHeaderSize: (sheetId, dim, index) =>
        dim === "COL"
          ? getHeaderDimensions(sheetId, "COL", index).size
          : getHeaderDimensions(sheetId, "ROW", index).size,
      getColSize: (sheetId, col) => getHeaderDimensions(sheetId, "COL", col).size,

      getRowSize: (sheetId, row) => getHeaderDimensions(sheetId, "ROW", row).size,
      getColRowOffset: (dim, refIndex, index, sheetId) =>
        getHeaderDimensions(sheetId, dim, index).start -
        getHeaderDimensions(sheetId, dim, refIndex).start,
    };
  }
}
