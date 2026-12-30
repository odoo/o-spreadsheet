import { defaultValue } from "../plugins/core/default";
import { BorderDescr, Color, Dimension, HeaderIndex } from "../types/misc";
import { deepEquals } from "./misc";

type BorderDescrEmpty = BorderDescr | { style: "empty"; color: Color };
export type BorderDescrInternal = { internal: "internal" | "external" | "both" } & BorderDescrEmpty;

type OptionalBorder = BorderDescrInternal | undefined;

/** Index of a line, or "default" for the default borders of the headers */
type Line = HeaderIndex | "default";

export const EMPTY_BORDER: BorderDescrInternal = Object.freeze({
  style: "empty",
  color: "",
  internal: "both",
});

export function isEmptyBorder(border: OptionalBorder): boolean {
  return !border || border.style === "empty";
}

export function isSameBorder(border1: OptionalBorder, border2: OptionalBorder): boolean {
  if (isEmptyBorder(border1) || isEmptyBorder(border2)) {
    return isEmptyBorder(border1) && isEmptyBorder(border2);
  }
  return border1 === border2 || deepEquals(border1, border2);
}

/**
 * Copy of the left (or top) borders of a sheet, used to add or remove headers.
 *
 * A border is found with two indexes:
 * - `header`: a column when columns are added or removed, a row otherwise
 * - `line`: a row when columns are added or removed, a column otherwise
 */
export class HeaderBorders {
  cells: OptionalBorder[][];
  colDefault: OptionalBorder[];
  rowDefault: OptionalBorder[];
  sheetDefault: OptionalBorder;

  constructor(
    private dimension: Dimension,
    cells: (OptionalBorder[] | undefined)[] = [],
    defaults: defaultValue<BorderDescrInternal> = {}
  ) {
    this.cells = Array.from(cells, (column) => column?.slice() ?? []);
    this.colDefault = defaults.colDefault?.slice() ?? [];
    this.rowDefault = defaults.rowDefault?.slice() ?? [];
    this.sheetDefault = defaults.sheetDefault;
  }

  get(header: HeaderIndex, line: Line): OptionalBorder {
    if (line === "default") {
      return this.headerDefault[header] ?? this.sheetDefault;
    }
    const [col, row] = this.dimension === "COL" ? [header, line] : [line, header];
    return this.cells[col]?.[row] ?? this.getCellDefault(col, row);
  }

  set(header: HeaderIndex, line: Line, border: OptionalBorder) {
    if (line === "default") {
      setUnlessDefault(this.headerDefault, header, border, this.sheetDefault);
    } else {
      const [col, row] = this.dimension === "COL" ? [header, line] : [line, header];
      this.cells[col] ??= [];
      setUnlessDefault(this.cells[col], row, border, this.getCellDefault(col, row));
    }
  }

  remove(start: HeaderIndex, quantity: number) {
    if (this.dimension === "COL") {
      this.cells.splice(start, quantity);
      this.colDefault.splice(start, quantity);
    } else {
      this.cells.forEach((column) => column.splice(start, quantity));
      this.rowDefault.splice(start, quantity);
    }
  }

  private get headerDefault() {
    return this.dimension === "COL" ? this.colDefault : this.rowDefault;
  }

  private getCellDefault(col: HeaderIndex, row: HeaderIndex): OptionalBorder {
    return this.rowDefault[row] ?? this.colDefault[col] ?? this.sheetDefault;
  }
}

/** Store a border, or nothing if the default border is already the same */
function setUnlessDefault(
  borders: OptionalBorder[],
  index: HeaderIndex,
  border: OptionalBorder,
  defaultBorder: OptionalBorder
) {
  if (isSameBorder(border, defaultBorder)) {
    delete borders[index];
  } else {
    borders[index] = border ?? EMPTY_BORDER;
  }
}
