import { memoize } from "../helpers/misc";
import { ReadonlyViewportCollection } from "../owl_plugins/viewports_owl_plugin";
import { SelectionState } from "../plugins/ui_stateful/selection";
import { GridIcon } from "../registries/icons_on_cell_registry";
import { ImageSVG } from "./image";
import {
  Alias,
  Align,
  BorderDescr,
  Color,
  DataBarFill,
  Pixel,
  SheetViewDimensions,
  Style,
  Zone,
} from "./misc";

/**
 * Coordinate in pixels
 */
export interface DOMCoordinates {
  x: Pixel;
  y: Pixel;
}

export interface DOMDimension {
  width: Pixel;
  height: Pixel;
}

export type Rect = DOMCoordinates & DOMDimension;

/** Where the grid is on the screen and which part of the sheet it can show, at a given zoom */
export interface GridLayout {
  /** Screen position of the top left corner of the grid, headers included */
  position: DOMCoordinates;
  sheetView: SheetViewDimensions;
}

export interface BoxTextContent {
  textLines: string[];
  width: Pixel;
  textHeight: Pixel;
  textWidth: Pixel;
  align: Align;
  fontSizePx: number;
  x: Pixel;
  y: Pixel;
}

export type BorderDescrWithOpacity = BorderDescr & { opacity?: number };

export type RenderingBorder = {
  top?: BorderDescrWithOpacity;
  right?: BorderDescrWithOpacity;
  bottom?: BorderDescrWithOpacity;
  left?: BorderDescrWithOpacity;
};

export type RenderingGridIcon = GridIcon & { clipRect?: Rect; opacity?: number };

export interface RenderingBox {
  id: string;
  content?: BoxTextContent;
  style: Style;
  chip?: {
    x: number;
    y: number;
    width: Pixel;
    height: Pixel;
    color: Color;
  };
  dataBarFill?: DataBarFill;
  border?: RenderingBorder;
  clipRect?: Rect;
  isError?: boolean;
  isMerge?: boolean;
  isOverflow?: boolean;
  overlayColor?: Color;
  icons: { left?: RenderingGridIcon; right?: RenderingGridIcon; center?: RenderingGridIcon };
  textOpacity?: number;
  disabledAnimation?: boolean;
}

export type Box = RenderingBox & Rect;

export interface Image {
  clipIcon: Rect | null;
  size: Pixel;
  type: "icon"; //| "Picture"
  svg: ImageSVG;
}

/**
 * The viewport is the visible area of a sheet.
 * Column and row headers are not included in the viewport.
 */

export type Viewport = Zone & Alias;

export interface SheetDOMScrollInfo {
  /**
   * The scrollBar offset in the X coordinate
   */
  scrollX: Pixel;

  /**
   * The scrollBar offset in the Y coordinate
   */
  scrollY: Pixel;
}

export type ColorThemeName = "light" | "dark";

export interface GridRenderingTheme {
  colorThemeName: ColorThemeName;
  /**
   * Default background of a chart. Deliberately NOT the background of the grid: the grid canvas is
   * transparent where no cell colour is drawn, and its background comes from the
   * `--os-canvas-background-color` CSS variable so integrators can override it. Painting this on the
   * grid would ignore that override, so no such field exists here.
   */
  chartBackgroundColor: string;
  /**
   * Base colour of the grid lines. Blended with the sheet background at draw time so the lines pick
   * up its tint while staying opaque — they are drawn opaque because adjacent boxes stroke their
   * shared border twice, which a translucent stroke would darken.
   */
  gridBorderColor: string;
  /**
   * Used instead when the sheet has no background: the canvas is transparent there and the colour
   * behind it lives outside the dark mode filter, so there is nothing to blend against. This is
   * `gridBorderColor` already blended with the default background.
   */
  gridBorderColorOnDefaultBackground: string;
  headerBackgroundColor: string;
  headerActiveBackgroundColor: string;
  headerSelectedBackgroundColor: string;
  headerTextColor: string;
  headerBorderColor: string;
  frozenPaneBorderColor: string;
  frozenPaneHeaderBorderColor: string;
  selectionBackgroundColor: string;
}

export type GridRenderingContext = {
  ctx: CanvasRenderingContext2D;
  dpr: number;
  thinLineWidth: number;
  viewports: ReadonlyViewportCollection;
  hideGridLines?: boolean;
  hideFrozenPaneBorder?: boolean;
} & SelectionState;

const LAYERS = {
  Background: 0,
  Highlights: 1,
  Clipboard: 2,
  Chart: 4,
  Autofill: 5,
  Selection: 6,
  Headers: 100, // ensure that we end up on  top
} as const;

export type LayerName = keyof typeof LAYERS;

export const OrderedLayers = memoize(
  () => Object.keys(LAYERS).sort((a, b) => LAYERS[a] - LAYERS[b]) as LayerName[]
);

/**
 *
 * @param layer New layer name
 * @param priority The lower priorities are rendered first
 */
export function addRenderingLayer(layer: string, priority: number) {
  if (LAYERS[layer]) {
    throw new Error(`Layer ${layer} already exists`);
  }
  LAYERS[layer] = priority;
}

export interface EdgeScrollInfo {
  canEdgeScroll: boolean;
  direction: ScrollDirection;
  delay: number;
}

export type ScrollDirection = 1 | 0 | -1 | "reset";
