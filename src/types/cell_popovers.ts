import { Getters } from "./getters";
import { CellPosition } from "./misc";
import { PropsOf } from "./props_of";

import { Rect } from "./rendering";

import { ComponentConstructor } from "../owl3_compatibility_layer";
export type CellPopoverType =
  | "ErrorToolTip"
  | "LinkDisplay"
  | "FilterMenu"
  | "LinkEditor"
  | "CommentEditor";
export type PopoverPropsPosition = "top-right" | "bottom-left";

type MaxSizedComponentConstructor = ComponentConstructor & {
  maxSize?: { maxWidth?: number; maxHeight?: number };
};

/**
 * If the cell at the given position have an associated component (linkDisplay, errorTooltip, ...),
 * returns the parameters to display the component
 */
type CellPopoverBuilder = (
  position: CellPosition,
  getters: Getters
) => CellPopoverComponent<MaxSizedComponentConstructor>;

export interface PopoverBuilders {
  onOpen?: CellPopoverBuilder;
  onHover?: CellPopoverBuilder;
}

export interface ClosedCellPopover {
  isOpen: false;
}

export interface OpenCellPopover {
  isOpen: true;
  type: CellPopoverType;
  col: number;
  row: number;
}

/**
 * Description of a cell component.
 * i.e. which component class, which props and where to
 * display it relative to the cell
 */
type OpenCellPopoverComponent<C extends ComponentConstructor> = {
  isOpen: true;
  Component: C;
  props: PropsOf<InstanceType<C>>;
  cellCorner: PopoverPropsPosition;
  /** The component is recreated when the key changes */
  key?: string;
};

export type CellPopoverComponent<
  C extends MaxSizedComponentConstructor = MaxSizedComponentConstructor
> = ClosedCellPopover | OpenCellPopoverComponent<C>;

export type PositionedCellPopoverComponent<
  C extends MaxSizedComponentConstructor = MaxSizedComponentConstructor
> = {
  isOpen: true;
  Component: C;
  props: PropsOf<InstanceType<C>>;
  anchorRect: Rect;
  cellCorner: PopoverPropsPosition;
  key?: string;
};
