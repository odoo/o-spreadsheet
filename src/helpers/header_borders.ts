import { defaultValue } from "../plugins/core/default";
import { BorderDescr, Color, Dimension, HeaderIndex } from "../types/misc";
import { deepEquals, range } from "./misc";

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
    return this.cells[col]?.[row] ?? this.getDefault(this.headerDefault[header], line);
  }

  set(header: HeaderIndex, line: Line, border: OptionalBorder) {
    if (line === "default") {
      setUnlessDefault(this.headerDefault, header, border, this.sheetDefault);
    } else {
      const [col, row] = this.dimension === "COL" ? [header, line] : [line, header];
      this.cells[col] ??= [];
      setUnlessDefault(
        this.cells[col],
        row,
        border,
        this.getDefault(this.headerDefault[header], line)
      );
    }
  }

  /** Border of the new headers on a line, when the headers around have different borders */
  getLineDefault(line: Line): OptionalBorder {
    // FIXME: in 20.0, the new columns had no border in this case. To get it back,
    // return undefined here if `this.dimension` is "COL".
    return (line === "default" ? undefined : this.lineDefault[line]) ?? this.sheetDefault;
  }

  insert(
    start: HeaderIndex,
    quantity: number,
    oldSize: number,
    newDefault: OptionalBorder,
    newBorders: OptionalBorder[]
  ) {
    const headerDefault = isSameBorder(newDefault, this.sheetDefault) ? undefined : newDefault;
    const newCells: OptionalBorder[] = [];
    newBorders.forEach((border, line) => {
      if (quantity > oldSize && !isSameBorder(border, this.getDefault(headerDefault, line))) {
        // Most of the line has this border: store it once rather than in each header
        this.setLineDefault(line, border, oldSize);
      }
      setUnlessDefault(newCells, line, border, this.getDefault(headerDefault, line));
    });

    if (this.dimension === "COL") {
      const newColumns = Array.from({ length: quantity }, () => newCells.slice());
      this.cells = insertItems(this.cells, start, newColumns);
      this.colDefault = insertItems(this.colDefault, start, repeat(headerDefault, quantity));
    } else {
      for (let col = 0; col < newBorders.length; col++) {
        const newRows = repeat(newCells[col], quantity);
        this.cells[col] = insertItems(this.cells[col] ?? [], start, newRows);
      }
      this.rowDefault = insertItems(this.rowDefault, start, repeat(headerDefault, quantity));
    }
  }

  private setLineDefault(line: HeaderIndex, border: OptionalBorder, size: number) {
    // One more header, for the right (or bottom) border of the sheet
    const currentBorders = range(0, size + 1).map((header) => this.get(header, line));
    this.lineDefault[line] = border ?? EMPTY_BORDER;
    currentBorders.forEach((current, header) => this.set(header, line, current));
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

  private get lineDefault() {
    return this.dimension === "COL" ? this.rowDefault : this.colDefault;
  }

  /**
   * Default border of a cell. The default of its row always comes first, then the
   * one of its column, then the one of the sheet.
   */
  private getDefault(headerDefault: OptionalBorder, line: HeaderIndex): OptionalBorder {
    let rowDefault = headerDefault;
    let colDefault = this.lineDefault[line];
    if (this.dimension === "COL") {
      // the headers are the columns, and the lines are the rows
      rowDefault = this.lineDefault[line];
      colDefault = headerDefault;
    }
    return rowDefault ?? colDefault ?? this.sheetDefault;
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

function insertItems<T>(items: T[], start: HeaderIndex, newItems: T[]): T[] {
  const result = items.slice(0, start);
  result.length = start;
  return result.concat(newItems, items.slice(start));
}

function repeat(border: OptionalBorder, quantity: number): OptionalBorder[] {
  const borders = new Array(quantity);
  return border ? borders.fill(border) : borders;
}
