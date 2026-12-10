import { PivotTableGroup } from "../../types/pivot";

interface AxisOptions {
  /** Shape of the axis, either compact (a single line with subtotals) or matrix (one line per groupBy, no subtotals) */
  shape: "matrix" | "compact";
  axisHasMeasures: boolean;
  repeatedHeaders: boolean;
  /** Whether the grand total is displayed with the deepest or top-level group-by line */
  grandTotalPosition: "topLevel" | "bottomLevel";
  hasGrandTotal: boolean;
}

export class PivotAxis {
  readonly measures: string[];
  readonly headers: (PivotTableGroup | undefined)[][];

  readonly groups: PivotTableGroup[];
  readonly options: AxisOptions;

  constructor(
    groups: PivotTableGroup[],
    measures: string[],
    depthCount: number,
    options: AxisOptions
  ) {
    this.measures = measures;
    this.groups =
      options.hasGrandTotal || groups.length === 1
        ? groups
        : groups.filter((group) => group.fields.length > 0);
    this.options = options;
    this.headers =
      this.options.shape === "matrix"
        ? this.buildHeadersMatrix(depthCount)
        : this.buildCompactHeadersMatrix();
  }

  get size() {
    return this.headers.at(-1)?.length ?? this.groups.length * this.leafWidth;
  }

  private get leafWidth() {
    return this.options.axisHasMeasures ? this.measures.length : 1;
  }

  /**
   * A leaf is a group with no deeper group below it. Only leaves occupy a data
   * column (or row): the other groups are only displayed as spanning headers,
   * and as subtotals in a compact axis.
   */
  private isLeaf(index: number) {
    const group = this.groups[index];
    const next = this.groups[index + 1];
    return !next || next.fields.length <= group.fields.length;
  }

  private buildHeadersMatrix(depthCount: number): (PivotTableGroup | undefined)[][] {
    const leaves = this.groups.filter((_, i) => this.isLeaf(i));

    const leafWidth = this.leafWidth;
    const width = leaves.length * leafWidth;
    const grandTotalDepth = this.options.grandTotalPosition === "topLevel" ? 0 : depthCount - 1;

    const matrix: (PivotTableGroup | undefined)[][] = [];
    for (let depth = 0; depth < depthCount; depth++) {
      const headers: (PivotTableGroup | undefined)[] = new Array(width).fill(undefined);
      // with no measure to display there is no data line, hence no header
      for (let i = 0; leafWidth && i < leaves.length; i++) {
        const leaf = leaves[i];
        if (leaf.fields.length === 0) {
          if (depth === grandTotalDepth) {
            const grandTotal = { fields: [], values: [] };
            const repeat = this.options.repeatedHeaders ? leafWidth : 1;
            for (let j = 0; j < repeat; j++) {
              headers[i * leafWidth + j] = grandTotal;
            }
          }
          continue;
        }
        if (depth >= leaf.fields.length) {
          continue; // no header at that depth, below a collapsed group
        }
        if (!this.options.repeatedHeaders && this.sharesPrefix(leaves[i - 1], leaf, depth + 1)) {
          continue; // covered by the header of the previous leaf
        }
        const header = {
          fields: leaf.fields.slice(0, depth + 1),
          values: leaf.values.slice(0, depth + 1),
        };
        // a header sits on the first cell it covers, unless it is repeated on
        // each of them
        const repeat = this.options.repeatedHeaders ? leafWidth : 1;
        for (let j = 0; j < repeat; j++) {
          headers[i * leafWidth + j] = header;
        }
      }
      matrix.push(headers);
    }

    if (this.options.axisHasMeasures) {
      const measureHeaders: PivotTableGroup[] = [];
      for (const leaf of leaves) {
        for (const measure of this.measures) {
          measureHeaders.push({
            fields: [...leaf.fields, "measure"],
            values: [...leaf.values, measure],
          });
        }
      }
      matrix.push(measureHeaders);
    }

    return matrix;
  }

  /**
   * A compact axis holds every group on a single line, subtotals included. With
   * measures on this axis, each group carrying values becomes a header without
   * values of its own, followed by one line per measure. Subtotals and the grand
   * total only carry values when the totals are displayed.
   */
  private buildCompactHeadersMatrix(): (PivotTableGroup | undefined)[][] {
    if (!this.options.axisHasMeasures) {
      return [[...this.groups]];
    }
    if (this.measures.length === 0) {
      return [[]];
    }

    const groupsWithMeasures: PivotTableGroup[] = [];
    for (let i = 0; i < this.groups.length; i++) {
      const group = this.groups[i];
      groupsWithMeasures.push(group);
      if (!this.isLeaf(i) && !this.options.hasGrandTotal) {
        continue; // a subtotal without any value to display
      }
      for (const measure of this.measures) {
        groupsWithMeasures.push({
          fields: [...group.fields, "measure"],
          values: [...group.values, measure],
        });
      }
    }
    return [groupsWithMeasures];
  }

  /**
   * Check that both groups are defined and share the same `length` first fields
   * and values, i.e. that they belong to the same group at that depth.
   */
  private sharesPrefix(
    group1: PivotTableGroup | undefined,
    group2: PivotTableGroup,
    length: number
  ) {
    if (!group1 || group1.fields.length < length || group2.fields.length < length) {
      return false;
    }
    for (let i = 0; i < length; i++) {
      if (group1.fields[i] !== group2.fields[i] || group1.values[i] !== group2.values[i]) {
        return false;
      }
    }
    return true;
  }
}
