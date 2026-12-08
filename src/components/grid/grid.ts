import {
  onMounted,
  PluginInstance,
  providePlugins,
  proxy,
  signal,
  useListener,
  useOnChange,
  usePlugin,
  useProps,
} from "@odoo/owl";
import { Action, createAction } from "../../actions/action";
import { insertSheet, insertTable } from "../../actions/insert_actions";
import {
  CREATE_IMAGE,
  INSERT_COLUMNS_BEFORE_ACTION,
  INSERT_LINK,
  INSERT_ROWS_BEFORE_ACTION,
  PASTE_AS_VALUE_ACTION,
} from "../../actions/menu_items_actions";
import { canUngroupHeaders } from "../../actions/view_actions";
import {
  AUTOFILL_EDGE_LENGTH,
  HEADER_HEIGHT,
  HEADER_WIDTH,
  MAX_ZOOM,
  MIN_ZOOM,
} from "../../constants";
import {
  getOSheetClipboardIdFromHTML,
  parseOSClipboardContent,
} from "../../helpers/clipboard/clipboard_helpers";
import { openLink } from "../../helpers/links";
import { clip } from "../../helpers/misc";
import { isStaticTable } from "../../helpers/table_helpers";
import { interactiveCut } from "../../helpers/ui/cut_interactive";
import {
  handleCopyPasteResult,
  interactivePaste,
  interactivePasteFromOS,
} from "../../helpers/ui/paste_interactive";
import { isInside, positionToZone } from "../../helpers/zones";
import { useLayoutEffect } from "../../owl3_compatibility_layer";
import { ArrayFormulaHighlightPlugin } from "../../owl_plugins/array_formula_highlight";
import { AutomaticSumPlugin } from "../../owl_plugins/automatic_sum_plugin";
import { CheckboxTogglePlugin } from "../../owl_plugins/checkbox_toggle_plugin";
import { ClientFocusPlugin } from "../../owl_plugins/client_focus_plugin";
import { ClipboardPlugin } from "../../owl_plugins/clipboard_owl_plugin";
import { DevicePixelRatioPlugin } from "../../owl_plugins/device_pixel_ratio_owl_plugin";
import { DOMFocusableElementPlugin } from "../../owl_plugins/dom_focusable_element_plugin";
import { HighlightPlugin } from "../../owl_plugins/highlight_plugin";
import { DelayedHoveredCellPlugin } from "../../owl_plugins/hovered_cell_owl_plugin";
import { NavigatorClipboardPlugin } from "../../owl_plugins/navigator_clipboard_plugin";
import { SelectionRendererPlugin } from "../../owl_plugins/selection_renderer_owl_plugin";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { ZoomPlugin } from "../../owl_plugins/zoom_plugin";
import { cellMenuRegistry } from "../../registries/menus/cell_menu_registry";
import { colMenuRegistry } from "../../registries/menus/col_menu_registry";
import {
  groupHeadersMenuRegistry,
  unGroupHeadersMenuRegistry,
} from "../../registries/menus/header_group_registry";
import { rowMenuRegistry } from "../../registries/menus/row_menu_registry";
import { _t } from "../../translation";
import { CellValueType } from "../../types/cells";
import { ClipboardMIMEType } from "../../types/clipboard";
import { Client } from "../../types/collaborative/session";
import { AllowedImageMimeTypes } from "../../types/image";
import {
  Align,
  Dimension,
  Direction,
  GridClickModifiers,
  HeaderIndex,
  Pixel,
} from "../../types/misc";
import { DOMCoordinates, DOMDimension, Rect } from "../../types/rendering";
import { Table } from "../../types/table";
import { Autofill } from "../autofill/autofill";
import { AutofillPlugin } from "../autofill/autofill_owl_plugin";
import { TableAutofillPlugin } from "../autofill/table_autofill_plugin";
import { ClientTag } from "../collaborative_client_tag/collaborative_client_tag";
import { ComposerSelection } from "../composer/composer/abstract_composer_owl_plugin";
import { ComposerFocusPlugin } from "../composer/composer_focus_owl_plugin";
import { GridComposer } from "../composer/grid_composer/grid_composer";
import { FiguresContainer } from "../figures/figure_container/figure_container";
import { GridOverlay } from "../grid_overlay/grid_overlay";
import { GridPopover } from "../grid_popover/grid_popover";
import {
  HeaderResizeEditor,
  HeaderResizeEditorTarget,
} from "../header_resize_editor/header_resize_editor";
import { HeadersOverlay } from "../headers_overlay/headers_overlay";
import { cssPropertiesToCss } from "../helpers/css";
import {
  getElBoundingRect,
  isMobileOS,
  keyboardEventToShortcutString,
  zoomCorrectedElementRect,
} from "../helpers/dom_helpers";
import { useDragAndDropBeyondTheViewport } from "../helpers/drag_and_drop_grid_hook";
import { useGridDrawing } from "../helpers/draw_grid_hook";
import { useElementRect } from "../helpers/position_hook";
import {
  moveAnchorWithinSelection,
  updateSelectionWithArrowKeys,
} from "../helpers/selection_helpers";
import { useTouchHandlers } from "../helpers/touch_handlers_hook";
import { useWheelHandler, useWheelZoom } from "../helpers/wheel_hook";
import { ZoomedMouseEvent } from "../helpers/zoom";
import { Highlight } from "../highlight/highlight/highlight";
import { MenuPopover, MenuState } from "../menu_popover/menu_popover";
import { OSComponent } from "../os_component";
import { PaintFormatPlugin } from "../paint_format_button/paint_format_plugin";
import { CellPopoverPlugin } from "../popover/cell_popover_owl_plugin";
import { Popover } from "../popover/popover";
import { PopoverContainerPlugin } from "../popover/popover_container_owl_plugin";
import { types } from "../props_validation";
import { HorizontalScrollBar } from "../scrollbar/scrollbar_horizontal";
import { VerticalScrollBar } from "../scrollbar/scrollbar_vertical";
import { Selection } from "../selection/selection";
import { SidePanelPlugin } from "../side_panel/side_panel/side_panel_plugin";
import { TableResizer } from "../tables/table_resizer/table_resizer";

/**
 * The Grid component is the main part of the spreadsheet UI. It is responsible
 * for displaying the actual grid, rendering it, managing events, ...
 *
 * The grid is rendered on a canvas. 3 sub components are (sometimes) displayed
 * on top of the canvas:
 * - a composer (to edit the cell content)
 * - a horizontal resizer (to resize columns)
 * - a vertical resizer (same, for rows)
 */

export type ContextMenuType =
  | "ROW"
  | "COL"
  | "CELL"
  | "FILTER"
  | "GROUP_HEADERS"
  | "UNGROUP_HEADERS";

const registries = {
  ROW: rowMenuRegistry,
  COL: colMenuRegistry,
  CELL: cellMenuRegistry,
  GROUP_HEADERS: groupHeadersMenuRegistry,
  UNGROUP_HEADERS: unGroupHeadersMenuRegistry,
};

// -----------------------------------------------------------------------------
// JS
// -----------------------------------------------------------------------------
export class Grid extends OSComponent {
  static template = "o-spreadsheet-Grid";
  static components = {
    GridComposer,
    GridOverlay,
    GridPopover,
    HeaderResizeEditor,
    HeadersOverlay,
    MenuPopover,
    Autofill,
    ClientTag,
    Highlight,
    Popover,
    VerticalScrollBar,
    HorizontalScrollBar,
    TableResizer,
    Selection,
    FiguresContainer,
  };

  protected props = useProps({
    exposeFocus: types.function<(focus: () => void) => void>(),
    getGridSize: types.function<() => DOMDimension>(),
  });

  readonly HEADER_HEIGHT = HEADER_HEIGHT;
  readonly HEADER_WIDTH = HEADER_WIDTH;
  private menuState!: MenuState;
  private headerResizeEditorTarget = signal<HeaderResizeEditorTarget | null>(null);
  private gridRef = signal.ref();
  private canvasRef = signal.ref(HTMLCanvasElement);
  viewPlugin = usePlugin(ViewportsPlugin);
  private zoomPlugin = usePlugin(ZoomPlugin);
  private highlightPlugin = usePlugin(HighlightPlugin);
  private cellPopovers = usePlugin(CellPopoverPlugin);
  private domFocusableElementPlugin = usePlugin(DOMFocusableElementPlugin);
  private composerFocusPlugin = usePlugin(ComposerFocusPlugin);
  private paintFormatPlugin = usePlugin(PaintFormatPlugin);
  private clientFocusPlugin = usePlugin(ClientFocusPlugin);
  private clipboardPlugin = usePlugin(ClipboardPlugin);
  private navigatorClipboardPlugin = usePlugin(NavigatorClipboardPlugin);
  private checkboxTogglePlugin!: PluginInstance<typeof CheckboxTogglePlugin>;

  dragNDropGrid = useDragAndDropBeyondTheViewport(this.spEnv);

  onMouseWheel!: (ev: WheelEvent) => void;
  private hoveredCell = usePlugin(DelayedHoveredCellPlugin);
  sidePanelPlugin = usePlugin(SidePanelPlugin);
  private automaticSumPlugin!: PluginInstance<typeof AutomaticSumPlugin>;
  private devicePixelRatioPlugin = usePlugin(DevicePixelRatioPlugin);

  setup() {
    this.menuState = proxy({
      isOpen: false,
      anchorRect: null,
      menuItems: [],
    });

    providePlugins(
      [
        PopoverContainerPlugin,
        CheckboxTogglePlugin,
        AutomaticSumPlugin,
        SelectionRendererPlugin,
        ArrayFormulaHighlightPlugin,
        TableAutofillPlugin,
        AutofillPlugin,
      ],
      {
        popoverContainerRectSignal: useElementRect(this.gridRef),
      }
    );
    this.checkboxTogglePlugin = usePlugin(CheckboxTogglePlugin);
    this.automaticSumPlugin = usePlugin(AutomaticSumPlugin);
    useListener(document.body, "cut", this.copy.bind(this, true));
    useListener(document.body, "copy", this.copy.bind(this, false));
    useListener(document.body, "paste", this.paste.bind(this));
    onMounted(() => this.focusDefaultElement());
    this.props.exposeFocus(() => this.focusDefaultElement());
    useGridDrawing({
      canvasRef: this.canvasRef,
      renderingCtx: () => ({
        dpr: this.devicePixelRatioPlugin.devicePixelRatio() || 1,
        viewports: this.viewPlugin.viewports(),
        ...this.model().getters.getSelectionState(),
      }),
    });
    const scrollOnWheel = useWheelHandler((deltaX, deltaY) => {
      this.moveCanvas(deltaX, deltaY);
      this.hoveredCell.clear();
    });
    const zoomOnWheel = useWheelZoom((zoomRatio, ev) => {
      this.zoomAroundMouse(this.zoomPlugin.zoomLevel() * zoomRatio, ev);
      this.hoveredCell.clear();
    });
    // Browsers also send trackpad pinches as wheel events with the ctrl key pressed
    this.onMouseWheel = (ev: WheelEvent) => (ev.ctrlKey ? zoomOnWheel(ev) : scrollOnWheel(ev));
    // Resize the sheet view before the next render instead of waiting for the resize observer,
    // otherwise the grid is drawn once with the size of the previous zoom.
    useOnChange(() => [this.zoomPlugin.zoomLevel()], this.onGridResized.bind(this), {
      initialRun: false,
    });

    useLayoutEffect(
      (isMainPanelOpen, isSecondaryPanelOpen) => {
        if (!isMainPanelOpen && !isSecondaryPanelOpen) {
          this.domFocusableElementPlugin.focus();
        }
      },
      () => [this.sidePanelPlugin.isMainPanelOpen(), this.sidePanelPlugin.isSecondaryPanelOpen()]
    );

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
      getZoom: () => this.zoomPlugin.zoomLevel(),
      setZoom: (zoom: number) => this.zoomPlugin.setZoom(zoom),
    });
  }

  get highlights() {
    return this.highlightPlugin.highlights;
  }

  get gridOverlayDimensions() {
    const scrollbarWidth = this.zoomPlugin.scrollBarWidth();
    return cssPropertiesToCss({
      top: `${HEADER_HEIGHT}px`,
      left: `${HEADER_WIDTH}px`,
      height: `calc(100% - ${HEADER_HEIGHT + scrollbarWidth}px)`,
      width: `calc(100% - ${HEADER_WIDTH + scrollbarWidth}px)`,
    });
  }

  get canvasContainerStyle() {
    const { height, width } = this.viewPlugin.sheetViewDimensionWithHeaders;
    return cssPropertiesToCss({
      width: `${width}px`,
      height: `${height}px`,
    });
  }

  onClosePopover() {
    if (this.cellPopovers.isOpen()) {
      this.cellPopovers.close();
    }
    this.focusDefaultElement();
  }

  // this map will handle most of the actions that should happen on key down. The arrow keys are managed in the key
  // down itself
  private keyDownMapping: { [key: string]: { fn: () => void; allowInReadonly: boolean } } = {
    Enter: { fn: () => this.editOrMoveInSelection("down"), allowInReadonly: false },
    "Shift+Enter": { fn: () => this.editOrMoveInSelection("up"), allowInReadonly: false },
    Tab: { fn: () => this.moveInSelection("right"), allowInReadonly: true },
    "Shift+Tab": { fn: () => this.moveInSelection("left"), allowInReadonly: true },
    F2: {
      fn: () => {
        this.focusComposerFromActiveCell();
      },
      allowInReadonly: false,
    },
    Delete: {
      fn: () => {
        this.model().dispatch("DELETE_UNFILTERED_CONTENT", {
          sheetId: this.model().getters.getActiveSheetId(),
          target: this.model().getters.getSelectedZones(),
        });
      },
      allowInReadonly: false,
    },
    Backspace: {
      fn: () => {
        this.model().dispatch("DELETE_UNFILTERED_CONTENT", {
          sheetId: this.model().getters.getActiveSheetId(),
          target: this.model().getters.getSelectedZones(),
        });
      },
      allowInReadonly: false,
    },
    Escape: {
      fn: () => {
        /** TODO: Clean once we introduce proper focus on sub components. Grid should not have to handle all this logic */
        if (this.cellPopovers.isOpen()) {
          this.cellPopovers.close();
        } else if (this.menuState.isOpen) {
          this.closeMenu();
        } else if (this.paintFormatPlugin.isActive()) {
          this.paintFormatPlugin.cancel();
        } else {
          this.clipboardPlugin.clearClipboardHighlight();
        }
      },
      allowInReadonly: true,
    },
    "Ctrl+A": { fn: () => this.model().selection.loopSelection(), allowInReadonly: true },
    "Ctrl+Z": { fn: () => this.model().dispatch("REQUEST_UNDO"), allowInReadonly: false },
    "Ctrl+Y": { fn: () => this.model().dispatch("REQUEST_REDO"), allowInReadonly: false },
    F4: { fn: () => this.model().dispatch("REQUEST_REDO"), allowInReadonly: false },
    F9: { fn: () => this.model().dispatch("EVALUATE_CELLS"), allowInReadonly: true },
    "Ctrl+B": {
      fn: () =>
        this.model().dispatch("SET_FORMATTING", {
          sheetId: this.model().getters.getActiveSheetId(),
          target: this.model().getters.getSelectedZones(),
          style: { bold: !this.model().getters.getCurrentStyle().bold },
        }),
      allowInReadonly: false,
    },
    "Ctrl+I": {
      fn: () =>
        this.model().dispatch("SET_FORMATTING", {
          sheetId: this.model().getters.getActiveSheetId(),
          target: this.model().getters.getSelectedZones(),
          style: { italic: !this.model().getters.getCurrentStyle().italic },
        }),
      allowInReadonly: false,
    },
    "Ctrl+U": {
      fn: () =>
        this.model().dispatch("SET_FORMATTING", {
          sheetId: this.model().getters.getActiveSheetId(),
          target: this.model().getters.getSelectedZones(),
          style: { underline: !this.model().getters.getCurrentStyle().underline },
        }),
      allowInReadonly: false,
    },
    "Ctrl+O": { fn: () => CREATE_IMAGE(this.spEnv), allowInReadonly: false },
    "Alt+=": {
      fn: () => {
        const sheetId = this.model().getters.getActiveSheetId();

        const mainSelectedZone = this.model().getters.getSelectedZone();
        const sums = this.automaticSumPlugin.automaticSumsOnMainSelectedZone();
        if (
          this.model().getters.isSingleCellOrMerge(sheetId, mainSelectedZone) ||
          (this.model().getters.isEmpty(sheetId, mainSelectedZone) && sums.length <= 1)
        ) {
          const zone = sums[0]?.zone;
          const zoneXc = zone ? this.model().getters.zoneToXC(sheetId, sums[0].zone) : "";
          const formula = `=SUM(${zoneXc})`;
          this.onComposerCellFocused(formula, { start: 5, end: 5 + zoneXc.length });
        } else {
          this.model().dispatch("SUM_SELECTION");
        }
      },
      allowInReadonly: false,
    },
    "Alt+Enter": {
      fn: () => {
        const cell = this.model().getters.getActiveCell();
        if (cell.link) {
          openLink(cell.link, this.spEnv);
        }
      },
      allowInReadonly: true,
    },
    "Ctrl+Home": {
      fn: () => {
        const sheetId = this.model().getters.getActiveSheetId();
        const { col, row } = this.model().getters.getNextVisibleCellPosition({
          sheetId,
          col: 0,
          row: 0,
        });
        this.model().selection.selectCell(col, row);
      },
      allowInReadonly: true,
    },
    "Ctrl+End": {
      fn: () => {
        const sheetId = this.model().getters.getActiveSheetId();
        const col = this.model().getters.findVisibleHeader(
          sheetId,
          "COL",
          this.model().getters.getNumberCols(sheetId) - 1,
          0
        )!;
        const row = this.model().getters.findVisibleHeader(
          sheetId,
          "ROW",
          this.model().getters.getNumberRows(sheetId) - 1,
          0
        )!;
        this.model().selection.selectCell(col, row);
      },
      allowInReadonly: true,
    },
    "Shift+ ": {
      fn: () => {
        const sheetId = this.model().getters.getActiveSheetId();
        const newZone = {
          ...this.model().getters.getSelectedZone(),
          left: 0,
          right: this.model().getters.getNumberCols(sheetId) - 1,
        };
        const position = this.model().getters.getActivePosition();
        this.model().selection.selectZone({ cell: position, zone: newZone });
      },
      allowInReadonly: true,
    },
    "Ctrl+ ": {
      fn: () => {
        const sheetId = this.model().getters.getActiveSheetId();
        const newZone = {
          ...this.model().getters.getSelectedZone(),
          top: 0,
          bottom: this.model().getters.getNumberRows(sheetId) - 1,
        };
        const position = this.model().getters.getActivePosition();
        this.model().selection.selectZone({ cell: position, zone: newZone });
      },
      allowInReadonly: true,
    },
    "Ctrl+D": {
      fn: () => {
        handleCopyPasteResult(this.spEnv, { type: "COPY_PASTE_CELLS_ABOVE" });
      },
      allowInReadonly: false,
    },
    "Ctrl+R": {
      fn: () => {
        handleCopyPasteResult(this.spEnv, { type: "COPY_PASTE_CELLS_ON_LEFT" });
      },
      allowInReadonly: false,
    },
    "Ctrl+Enter": {
      fn: () => {
        handleCopyPasteResult(this.spEnv, { type: "COPY_PASTE_CELLS_ON_ZONE" });
      },
      allowInReadonly: false,
    },
    "Ctrl+H": { fn: () => this.sidePanelPlugin.open("FindAndReplace", {}), allowInReadonly: true },
    "Ctrl+F": { fn: () => this.sidePanelPlugin.open("FindAndReplace", {}), allowInReadonly: true },
    "Ctrl+Shift+E": { fn: () => this.setHorizontalAlign("center"), allowInReadonly: false },
    "Ctrl+Shift+L": { fn: () => this.setHorizontalAlign("left"), allowInReadonly: false },
    "Ctrl+Shift+R": { fn: () => this.setHorizontalAlign("right"), allowInReadonly: false },
    "Ctrl+Shift+V": { fn: () => PASTE_AS_VALUE_ACTION(this.spEnv), allowInReadonly: false },
    "Ctrl+Shift+<": { fn: () => this.clearFormatting(), allowInReadonly: false }, // for qwerty
    "Ctrl+<": { fn: () => this.clearFormatting(), allowInReadonly: false }, // for azerty
    "Ctrl+Shift+ ": {
      fn: () => {
        this.model().selection.selectAll();
      },
      allowInReadonly: true,
    },
    "Ctrl+Alt+=": {
      fn: () => {
        const activeCols = this.model().getters.getActiveCols();
        const activeRows = this.model().getters.getActiveRows();
        const isSingleSelection = this.model().getters.getSelectedZones().length === 1;
        const areFullCols = activeCols.size > 0 && isSingleSelection;
        const areFullRows = activeRows.size > 0 && isSingleSelection;
        if (areFullCols && !areFullRows) {
          INSERT_COLUMNS_BEFORE_ACTION(this.spEnv);
        } else if (areFullRows && !areFullCols) {
          INSERT_ROWS_BEFORE_ACTION(this.spEnv);
        }
      },
      allowInReadonly: false,
    },
    "Ctrl+Alt+-": {
      fn: () => {
        const columns = [...this.model().getters.getActiveCols()];
        const rows = [...this.model().getters.getActiveRows()];
        if (columns.length > 0 && rows.length === 0) {
          this.model().dispatch("REMOVE_COLUMNS_ROWS", {
            sheetId: this.model().getters.getActiveSheetId(),
            sheetName: this.model().getters.getActiveSheetName(),
            dimension: "COL",
            elements: columns,
          });
        } else if (rows.length > 0 && columns.length === 0) {
          this.model().dispatch("REMOVE_COLUMNS_ROWS", {
            sheetId: this.model().getters.getActiveSheetId(),
            sheetName: this.model().getters.getActiveSheetName(),
            dimension: "ROW",
            elements: rows,
          });
        }
      },
      allowInReadonly: false,
    },
    "Shift+PageDown": {
      fn: () => {
        this.model().dispatch("ACTIVATE_NEXT_SHEET");
      },
      allowInReadonly: false,
    },
    "Shift+PageUp": {
      fn: () => {
        this.model().dispatch("ACTIVATE_PREVIOUS_SHEET");
      },
      allowInReadonly: false,
    },
    "Shift+F11": {
      fn: () => {
        insertSheet.execute?.(this.spEnv);
      },
      allowInReadonly: false,
    },
    "Alt+T": {
      fn: () => {
        insertTable.execute?.(this.spEnv);
      },
      allowInReadonly: false,
    },
    PageDown: { fn: () => this.viewPlugin.shiftViewportDown(), allowInReadonly: false },
    PageUp: { fn: () => this.viewPlugin.shiftViewportUp(), allowInReadonly: false },
    "Ctrl+Shift+K": {
      fn: () => {
        this.closeMenu();
        INSERT_LINK(this.spEnv);
      },
      allowInReadonly: false,
    },
    "Alt+Shift+ArrowRight": {
      fn: () => this.processHeaderGroupingKey("right"),
      allowInReadonly: false,
    },
    "Alt+Shift+ArrowLeft": {
      fn: () => this.processHeaderGroupingKey("left"),
      allowInReadonly: false,
    },
    "Alt+Shift+ArrowUp": {
      fn: () => this.processHeaderGroupingKey("up"),
      allowInReadonly: false,
    },
    "Alt+Shift+ArrowDown": {
      fn: () => this.processHeaderGroupingKey("down"),
      allowInReadonly: false,
    },
  };

  private focusComposerFromActiveCell() {
    const cell = this.model().getters.getActiveCell();
    cell.type === CellValueType.empty
      ? this.onComposerCellFocused()
      : this.onComposerContentFocused();
  }

  private editOrMoveInSelection(direction: "up" | "down") {
    if (this.isSingleCellOrMergeSelection()) {
      this.focusComposerFromActiveCell();
      return;
    }
    moveAnchorWithinSelection(this.model().getters, this.model().selection, direction);
  }

  private moveInSelection(direction: "left" | "right") {
    if (this.isSingleCellOrMergeSelection()) {
      this.model().selection.moveAnchorCell(direction, 1);
      return;
    }
    moveAnchorWithinSelection(this.model().getters, this.model().selection, direction);
  }

  private isSingleCellOrMergeSelection(): boolean {
    const sheetId = this.model().getters.getActiveSheetId();
    const selectedZone = this.model().getters.getSelectedZone();
    return this.model().getters.isSingleCellOrMerge(sheetId, selectedZone);
  }

  focusDefaultElement() {
    if (
      !this.model().getters.getSelectedFigureIds().length &&
      this.composerFocusPlugin.activeComposer().editionMode() === "inactive"
    ) {
      this.domFocusableElementPlugin.focus();
    }
  }

  get gridEl(): HTMLElement {
    const el = this.gridRef();
    if (!el) {
      throw new Error("Grid el is not defined.");
    }
    return el;
  }

  getAutofillPosition() {
    const zone = this.model().getters.getSelectedZone();
    const rect = this.viewPlugin
      .viewports()
      .getVisibleRect(this.model().getters.getActiveSheetId(), zone);
    return {
      x: rect.x + rect.width - AUTOFILL_EDGE_LENGTH / 2,
      y: rect.y + rect.height - AUTOFILL_EDGE_LENGTH / 2,
    };
  }

  onGridResized() {
    const { height, width } = this.props.getGridSize();
    this.viewPlugin.resizeSheetView({
      height: height - HEADER_HEIGHT,
      width: width - HEADER_WIDTH,
      gridOffsetX: HEADER_WIDTH,
      gridOffsetY: HEADER_HEIGHT,
    });
  }

  private moveCanvas(deltaX: number, deltaY: number) {
    const { scrollX, scrollY } = this.viewPlugin.activeSheetScrollInfo;
    this.viewPlugin.setViewportOffset({ offsetX: scrollX + deltaX, offsetY: scrollY + deltaY });
  }

  /**
   * Zoom while keeping the part of the sheet under the mouse at the same place on the screen.
   * Frozen panes and headers cannot scroll, so the scroll is kept on the axes where the mouse
   * is over them.
   */
  private zoomAroundMouse(zoom: number, ev: MouseEvent) {
    const previousZoom = this.zoomPlugin.zoomLevel();
    zoom = clip(zoom, MIN_ZOOM, MAX_ZOOM);
    if (zoom === previousZoom) {
      return;
    }
    const gridPosition = zoomCorrectedElementRect(this.gridRef()!, previousZoom);
    const mouse = this.zoomPlugin.getZoomedEvent(ev, gridPosition);
    const { x: headerWidth, y: headerHeight } = this.viewPlugin.gridOffset;
    const { x: frozenWidth, y: frozenHeight } = this.viewPlugin.mainViewportCoordinates;
    const { scrollX, scrollY } = this.viewPlugin.activeSheetScrollInfo;
    const scrollRatio = 1 - previousZoom / zoom;
    const isOverScrollableCols = mouse.offsetX > headerWidth + frozenWidth;
    const isOverScrollableRows = mouse.offsetY > headerHeight + frozenHeight;

    this.zoomPlugin.setZoom(zoom);
    this.onGridResized();
    this.viewPlugin.setViewportOffset({
      offsetX: isOverScrollableCols ? scrollX + mouse.offsetX * scrollRatio : scrollX,
      offsetY: isOverScrollableRows ? scrollY + mouse.offsetY * scrollRatio : scrollY,
    });
  }

  private processSpaceKey(ev: KeyboardEvent) {
    if (this.model().getters.isReadonly()) {
      return;
    }
    if (this.checkboxTogglePlugin.selectedZonesContainsBooleanValidation()) {
      ev.preventDefault();
      ev.stopPropagation();
      this.model().dispatch("TOGGLE_CHECKBOX", {
        sheetId: this.model().getters.getActiveSheetId(),
        target: this.model().getters.getSelectedZones(),
      });
    }
  }

  getClientPositionKey(client: Client) {
    return `${client.id}-${client.position?.sheetId}-${client.position?.col}-${client.position?.row}`;
  }

  isCellHovered(col: HeaderIndex, row: HeaderIndex): boolean {
    const hoveredPosition = this.hoveredCell.position();
    return (
      hoveredPosition?.col === col &&
      hoveredPosition?.row === row &&
      hoveredPosition?.sheetId === this.viewPlugin.displayedSheetId()
    );
  }

  get focusedClients() {
    return this.clientFocusPlugin.focusedClients();
  }

  private getGridRect(): Rect {
    const zoom = this.zoomPlugin.zoomLevel();
    const { width, height } = this.viewPlugin.sheetViewDimensionWithHeaders;
    return {
      ...getElBoundingRect(this.gridRef()),
      width: width * zoom,
      height: height * zoom,
    };
  }

  // ---------------------------------------------------------------------------
  // Zone selection with mouse
  // ---------------------------------------------------------------------------

  onCellClicked(
    col: HeaderIndex,
    row: HeaderIndex,
    modifiers: GridClickModifiers,
    zoomedMouseEvent: ZoomedMouseEvent<PointerEvent>
  ) {
    zoomedMouseEvent.ev.preventDefault();
    if (this.composerFocusPlugin.activeComposer().editionMode() === "editing") {
      this.composerFocusPlugin.activeComposer().stopEdition();
    }
    if (modifiers.expandZone) {
      this.model().selection.setAnchorCorner(col, row);
    } else if (modifiers.addZone) {
      this.model().selection.addCellToSelection(col, row);
    } else {
      this.model().selection.selectCell(col, row);
    }

    if (this.isMobile) {
      return;
    }

    let prevCol = col;
    let prevRow = row;

    const onMouseMove = (col: HeaderIndex, row: HeaderIndex, ev: MouseEvent) => {
      // When selecting cells during the edition, we don't want to avoid the default
      // browser behaviour that will select the text inside the composer
      // (see related commit msg for more information)
      ev.preventDefault();
      if ((col !== prevCol && col !== -1) || (row !== prevRow && row !== -1)) {
        prevCol = col === -1 ? prevCol : col;
        prevRow = row === -1 ? prevRow : row;
        this.model().selection.setAnchorCorner(prevCol, prevRow);
      }
    };
    const onMouseUp = () => {
      this.model().selection.commitSelection();
      if (this.paintFormatPlugin.isActive()) {
        this.paintFormatPlugin.pasteFormat(this.model().getters.getSelectedZones());
      }
    };
    this.dragNDropGrid.start(zoomedMouseEvent, onMouseMove, onMouseUp);
  }

  onCellDoubleClicked(col: HeaderIndex, row: HeaderIndex) {
    const sheetId = this.model().getters.getActiveSheetId();
    ({ col, row } = this.model().getters.getMainCellPosition({ sheetId, col, row }));
    const cell = this.model().getters.getEvaluatedCell({ sheetId, col, row });
    if (cell.type === CellValueType.empty) {
      this.onComposerCellFocused();
    } else {
      this.onComposerContentFocused();
    }
  }

  // ---------------------------------------------------------------------------
  // Keyboard interactions
  // ---------------------------------------------------------------------------

  processArrows(ev: KeyboardEvent) {
    ev.preventDefault();
    ev.stopPropagation();
    if (this.cellPopovers.isOpen()) {
      this.cellPopovers.close();
    }

    updateSelectionWithArrowKeys(ev, this.model().selection);

    if (this.paintFormatPlugin.isActive() && !this.model().getters.isReadonly()) {
      this.paintFormatPlugin.pasteFormat(this.model().getters.getSelectedZones());
    }
  }

  onKeydown(ev: KeyboardEvent) {
    const keyDownString = keyboardEventToShortcutString(ev);
    const handler = this.keyDownMapping[keyDownString];
    if (handler) {
      if (this.model().getters.isReadonly() && !handler.allowInReadonly) {
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      handler.fn();
      return;
    }
    // Space key is handled separately because the default and the propagation
    // of the event should be stopped conditionally (presence of a validation rule)
    if (keyDownString === " ") {
      this.processSpaceKey(ev);
      return;
    }

    if (ev.key.startsWith("Arrow")) {
      this.processArrows(ev);
      return;
    }
  }

  // ---------------------------------------------------------------------------
  // Context Menu
  // ---------------------------------------------------------------------------

  onInputContextMenu(ev: MouseEvent) {
    ev.preventDefault();
    const position = this.model().getters.getActivePosition();
    const { col, row, sheetId } = position;
    let type: ContextMenuType = "CELL";
    this.composerFocusPlugin.activeComposer().stopEdition();
    if (this.model().getters.getActiveCols().has(col)) {
      type = "COL";
    } else if (this.model().getters.getActiveRows().has(row)) {
      type = "ROW";
    }

    let anchorZone = positionToZone(position);
    const sheetZone = this.model().getters.getSheetZone(sheetId);
    // Full-height/full-width header zones remain visible when the active cell is offscreen.
    if (type === "COL") {
      anchorZone = { ...sheetZone, left: col, right: col };
    } else if (type === "ROW") {
      anchorZone = { ...sheetZone, top: row, bottom: row };
    }
    const { x, y } = this.viewPlugin.viewports().getVisibleRectWithZoom(sheetId, anchorZone);
    const gridRect = this.getGridRect();
    this.toggleContextMenu(type, gridRect.x + x, gridRect.y + y);
  }

  onCellRightClicked(col: HeaderIndex, row: HeaderIndex, { x, y }: DOMCoordinates) {
    const zones = this.model().getters.getSelectedZones();
    const lastZone = zones[zones.length - 1];
    let type: ContextMenuType = "CELL";
    if (!isInside(col, row, lastZone)) {
      this.model().selection.getBackToDefault();
      this.model().selection.selectCell(col, row);
    } else {
      if (this.model().getters.getActiveCols().has(col)) {
        type = "COL";
      } else if (this.model().getters.getActiveRows().has(row)) {
        type = "ROW";
      }
    }
    this.toggleContextMenu(type, x, y);
  }

  private getMenuItems(type: ContextMenuType, col: HeaderIndex, row: HeaderIndex): Action[] {
    const menuItems = registries[type].getMenuItems();
    const headerIndex = type === "COL" ? col : type === "ROW" ? row : -1;
    if (headerIndex === -1) {
      return menuItems;
    }

    // Build the resize action on demand so it captures the target header index.
    const isColumn = type === "COL";
    const unhideAction = menuItems.find(
      ({ id }) => id === (isColumn ? "unhide_columns" : "unhide_rows")
    );
    if (!unhideAction) {
      throw new Error("Missing unhide action in the header menu");
    }
    menuItems.push(
      createAction({
        id: isColumn ? "resize_columns" : "resize_rows",
        name: isColumn ? _t("Resize column") : _t("Resize row"),
        sequence: unhideAction.sequence + 1,
        separator: true,
        icon: isColumn
          ? "o-spreadsheet-Icon.RESIZE_HORIZONTAL"
          : "o-spreadsheet-Icon.RESIZE_VERTICAL",
        children: [
          {
            name: _t("Fit to data"),
            execute: (env) => {
              const sheetId = env.model().getters.getActiveSheetId();
              return isColumn
                ? env.model().dispatch("AUTORESIZE_COLUMNS", {
                    sheetId,
                    cols: [...env.model().getters.getActiveCols()],
                  })
                : env.model().dispatch("AUTORESIZE_ROWS", {
                    sheetId,
                    rows: [...env.model().getters.getActiveRows()],
                  });
            },
          },
          {
            name: _t("Custom size"),
            execute: () =>
              this.headerResizeEditorTarget.set({
                dimension: isColumn ? "COL" : "ROW",
                index: headerIndex,
              }),
          },
        ],
      })
    );
    return menuItems.sort((a, b) => a.sequence - b.sequence);
  }

  /**
   * expects x and y coordinates in true pixels (not zoomed)
   */
  toggleContextMenu(type: ContextMenuType, x: Pixel, y: Pixel) {
    if (this.cellPopovers.isOpen()) {
      this.cellPopovers.close();
    }
    const gridRect = this.getGridRect();
    const zoom = this.zoomPlugin.zoomLevel();
    const gridOffset = this.viewPlugin.gridOffset;
    // x/y are client coords; getCartesianCoordinates expects unzoomed offsets
    // relative to the top-left of the cell grid.
    const [col, row] = this.viewPlugin.getCartesianCoordinates(
      (x - gridRect.x) / zoom - gridOffset.x,
      (y - gridRect.y) / zoom - gridOffset.y
    );
    this.menuState.isOpen = true;
    this.menuState.anchorRect = { x, y, width: 0, height: 0 };
    this.menuState.menuItems = this.getMenuItems(type, col, row);
  }

  async copy(cut: boolean, ev: ClipboardEvent) {
    if (!this.gridEl.contains(document.activeElement)) {
      return;
    }

    /* If we are currently editing a cell, let the default behavior */
    if (this.composerFocusPlugin.activeComposer().editionMode() !== "inactive") {
      return;
    }
    if (cut) {
      interactiveCut(this.spEnv);
    } else {
      this.model().dispatch("COPY");
    }
    const osContent = await this.clipboardPlugin.getClipboardTextAndImageContent();
    await this.navigatorClipboardPlugin.write(osContent);
    ev.preventDefault();
  }

  async paste(ev: ClipboardEvent) {
    if (!this.gridEl.contains(document.activeElement) || this.model().getters.isReadonly()) {
      return;
    }

    ev.preventDefault();

    const clipboardData = ev.clipboardData;
    if (!clipboardData) {
      return;
    }
    const image = [...clipboardData.files]?.find((file) =>
      AllowedImageMimeTypes.includes(file.type as (typeof AllowedImageMimeTypes)[number])
    );
    const osClipboard = {
      content: {
        [ClipboardMIMEType.PlainText]: clipboardData?.getData(ClipboardMIMEType.PlainText),
        [ClipboardMIMEType.Html]: clipboardData?.getData(ClipboardMIMEType.Html),
      },
    };
    if (image) {
      // TODO: support import of multiple images
      osClipboard.content[image.type] = image;
    }

    const target = this.model().getters.getSelectedZones();
    const isCutOperation = this.clipboardPlugin.isCutOperation();

    const clipboardId = this.clipboardPlugin.getClipboardId();
    const htmlClipboardId = getOSheetClipboardIdFromHTML(
      osClipboard.content[ClipboardMIMEType.Html]
    );
    if (clipboardId === htmlClipboardId) {
      interactivePaste(this.spEnv, target);
    } else {
      const osClipboardContent = parseOSClipboardContent(osClipboard.content);
      await interactivePasteFromOS(this.spEnv, target, osClipboardContent);
    }
    if (isCutOperation) {
      await this.navigatorClipboardPlugin.write({ [ClipboardMIMEType.PlainText]: "" });
    }
  }

  private clearFormatting() {
    this.model().dispatch("CLEAR_ALL_STYLING", {
      sheetId: this.model().getters.getActiveSheetId(),
      target: this.model().getters.getSelectedZones(),
    });
  }

  private setHorizontalAlign(align: Align) {
    this.model().dispatch("SET_FORMATTING", {
      sheetId: this.model().getters.getActiveSheetId(),
      target: this.model().getters.getSelectedZones(),
      style: { align },
    });
  }

  closeMenu() {
    this.menuState.isOpen = false;
    this.focusDefaultElement();
  }

  private processHeaderGroupingKey(direction: Direction) {
    if (this.model().getters.getSelectedZones().length !== 1) {
      return;
    }

    const selectingRows = this.model().getters.getActiveRows().size > 0;
    const selectingCols = this.model().getters.getActiveCols().size > 0;

    if (selectingCols && selectingRows) {
      this.processHeaderGroupingEventOnWholeSheet(direction);
    } else if (selectingCols) {
      this.processHeaderGroupingEventOnHeaders(direction, "COL");
    } else if (selectingRows) {
      this.processHeaderGroupingEventOnHeaders(direction, "ROW");
    } else {
      this.processHeaderGroupingEventOnGrid(direction);
    }
  }

  private processHeaderGroupingEventOnHeaders(direction: Direction, dimension: Dimension) {
    const sheetId = this.model().getters.getActiveSheetId();

    const zone = this.model().getters.getSelectedZone();
    const start = dimension === "COL" ? zone.left : zone.top;
    const end = dimension === "COL" ? zone.right : zone.bottom;

    switch (direction) {
      case "right":
        this.model().dispatch("GROUP_HEADERS", { sheetId, dimension: dimension, start, end });
        break;
      case "left":
        this.model().dispatch("UNGROUP_HEADERS", { sheetId, dimension: dimension, start, end });
        break;
      case "down":
        this.model().dispatch("UNFOLD_HEADER_GROUPS_IN_ZONE", { sheetId, dimension, zone });
        break;
      case "up":
        this.model().dispatch("FOLD_HEADER_GROUPS_IN_ZONE", { sheetId, dimension, zone });
        break;
    }
  }

  private processHeaderGroupingEventOnWholeSheet(direction: Direction) {
    const sheetId = this.model().getters.getActiveSheetId();
    if (direction === "up") {
      this.model().dispatch("FOLD_ALL_HEADER_GROUPS", { sheetId, dimension: "ROW" });
      this.model().dispatch("FOLD_ALL_HEADER_GROUPS", { sheetId, dimension: "COL" });
    } else if (direction === "down") {
      this.model().dispatch("UNFOLD_ALL_HEADER_GROUPS", { sheetId, dimension: "ROW" });
      this.model().dispatch("UNFOLD_ALL_HEADER_GROUPS", { sheetId, dimension: "COL" });
    }
  }

  private processHeaderGroupingEventOnGrid(direction: Direction) {
    const sheetId = this.model().getters.getActiveSheetId();
    const zone = this.model().getters.getSelectedZone();
    switch (direction) {
      case "down":
        this.model().dispatch("UNFOLD_HEADER_GROUPS_IN_ZONE", {
          sheetId,
          dimension: "ROW",
          zone: zone,
        });
        this.model().dispatch("UNFOLD_HEADER_GROUPS_IN_ZONE", {
          sheetId,
          dimension: "COL",
          zone: zone,
        });
        break;
      case "up":
        this.model().dispatch("FOLD_HEADER_GROUPS_IN_ZONE", {
          sheetId,
          dimension: "ROW",
          zone: zone,
        });
        this.model().dispatch("FOLD_HEADER_GROUPS_IN_ZONE", {
          sheetId,
          dimension: "COL",
          zone: zone,
        });
        break;
      case "right": {
        const { x, y, width } = this.viewPlugin.viewports().getVisibleRectWithZoom(sheetId, zone);
        const gridRect = this.getGridRect();
        this.toggleContextMenu("GROUP_HEADERS", x + width + gridRect.x, y + gridRect.y);
        break;
      }
      case "left": {
        if (!canUngroupHeaders(this.spEnv, "COL") && !canUngroupHeaders(this.spEnv, "ROW")) {
          return;
        }
        const { x, y, width } = this.viewPlugin.viewports().getVisibleRectWithZoom(sheetId, zone);
        const gridRect = this.getGridRect();
        this.toggleContextMenu("UNGROUP_HEADERS", x + width + gridRect.x, y + gridRect.y);
        break;
      }
    }
  }

  onComposerCellFocused(content?: string, selection?: ComposerSelection) {
    this.composerFocusPlugin.focusActiveComposer({ content, selection, focusMode: "cellFocus" });
  }

  onComposerContentFocused() {
    this.composerFocusPlugin.focusActiveComposer({ focusMode: "contentFocus" });
  }

  get staticTables(): Table[] {
    const sheetId = this.model().getters.getActiveSheetId();
    return this.model().getters.getCoreTables(sheetId).filter(isStaticTable);
  }

  get displaySelectionHandler() {
    return this.isMobile && this.composerFocusPlugin.activeComposer().editionMode() === "inactive";
  }

  get clientsToDisplay(): Required<Client>[] {
    const sheetId = this.model().getters.getActiveSheetId();
    return this.model().getters.getClientsToDisplay(sheetId);
  }

  get displayTableResizer() {
    return (
      this.model().getters.isGridSelectionActive() &&
      !this.model().getters.isReadonly() &&
      !this.model().getters.isSheetLocked(this.model().getters.getActiveSheetId())
    );
  }

  get isMobile() {
    return isMobileOS();
  }
}
