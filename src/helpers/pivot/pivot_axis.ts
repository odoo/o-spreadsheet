import { PivotDomain, PivotTableGroup } from "../../types/pivot";
import { getDomainWithMeasures } from "./pivot_helpers";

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
  readonly fieldsType: Record<string, string | undefined>;

  readonly domainCache: Map<number, PivotDomain> = new Map();

  constructor(
    groups: PivotTableGroup[],
    measures: string[],
    depthCount: number,
    fieldsType: Record<string, string | undefined>,
    options: AxisOptions
  ) {
    this.measures = measures;
    this.fieldsType = fieldsType;
    this.groups =
      options.hasGrandTotal || groups.length === 1
        ? groups
        : groups.filter((group) => group.fields.length > 0);
    this.options = options;
    this.headers =
      this.options.shape === "matrix"
        ? this.buildHeadersMatrix(depthCount, options.repeatedHeaders)
        : this.buildCompactHeadersMatrix(depthCount);
  }

  get size() {
    return this.headers.at(-1)?.length ?? this.groups.length * this.leafWidth;
  }

  private get leafWidth() {
    return this.options.axisHasMeasures ? this.measures.length : 1;
  }

  /**
   * Index of the headers line dedicated to the measures, if there is measure on this axis.
   */
  get measureHeadersIndex(): number | undefined {
    return this.options.shape === "matrix" && this.options.axisHasMeasures
      ? this.headers.length - 1
      : undefined;
  }

  private buildHeadersMatrix(
    depthCount: number,
    repeatedHeaders: boolean
  ): (PivotTableGroup | undefined)[][] {
    // a leaf is a group that is not followed by a deeper one
    const leaves = this.groups.filter(
      (group, i) => !this.groups[i + 1] || this.groups[i + 1].fields.length <= group.fields.length
    );

    const matrix: (PivotTableGroup | undefined)[][] = Array.from({ length: depthCount }, () => []);

    /**
     * Build the headers above the given leaf. If the headers are not repeated, we can skip the headers shared with
     * the previous leaf.
     */
    const headersAboveLeaf = (
      leaf: PivotTableGroup,
      previousLeaf: PivotTableGroup | undefined
    ): (PivotTableGroup | undefined)[] => {
      const headers: (PivotTableGroup | undefined)[] = new Array(depthCount).fill(undefined);

      // Grand total header
      if (leaf.fields.length === 0) {
        const depth = this.options.grandTotalPosition === "topLevel" ? 0 : depthCount - 1;
        headers[depth] = { fields: [], values: [] };
        return headers;
      }

      const sharedDepth = repeatedHeaders ? 0 : this.commonPrefixLength(leaf, previousLeaf);
      for (let depth = sharedDepth; depth < leaf.fields.length; depth++) {
        headers[depth] = {
          fields: leaf.fields.slice(0, depth + 1),
          values: leaf.values.slice(0, depth + 1),
        };
      }
      return headers;
    };

    let previousLeaf: PivotTableGroup | undefined;
    for (const leaf of leaves) {
      const headers = headersAboveLeaf(leaf, previousLeaf);

      // Add an entry in the matrix for each measure (leafWidth). If we don't repeat headers, only the first line of the measure has headers
      for (let line = 0; line < this.leafWidth; line++) {
        const hasHeaders = line === 0 || repeatedHeaders;
        for (let depth = 0; depth < depthCount; depth++) {
          matrix[depth].push(hasHeaders ? headers[depth] : undefined);
        }
      }
      previousLeaf = leaf;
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

  private buildCompactHeadersMatrix(depthCount: number): (PivotTableGroup | undefined)[][] {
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
      if (group.fields.length !== depthCount && !this.options.hasGrandTotal) {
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
   * Number of leading fields and values two groups share, i.e. the level at which they
   * diverge.
   */
  private commonPrefixLength(group: PivotTableGroup, other: PivotTableGroup | undefined) {
    if (!other) {
      return 0;
    }
    const maxLength = Math.min(group.fields.length, other.fields.length);
    let depth = 0;
    while (
      depth < maxLength &&
      group.fields[depth] === other.fields[depth] &&
      group.values[depth] === other.values[depth]
    ) {
      depth++;
    }
    return depth;
  }

  get hasMeasures() {
    return this.options.axisHasMeasures;
  }

  getDomain(headerIndex: number): PivotDomain {
    if (this.domainCache.has(headerIndex)) {
      return this.domainCache.get(headerIndex)!;
    }
    // If some headers are collapsed, the bottom-most header will be empty. We need to find the last non-empty header for this index.
    const header = this.headers.findLast((h) => h[headerIndex])?.[headerIndex];
    const sliceIndex = this.hasMeasures ? -1 : undefined;
    const domain = header
      ? getDomainWithMeasures(header, this.fieldsType).slice(0, sliceIndex)
      : []; // slice to drop the measure
    this.domainCache.set(headerIndex, domain);
    return domain;
  }

  getMeasureAtIndex(headerIndex: number) {
    const group = this.headers.at(-1)?.[headerIndex];
    if (group?.fields.at(-1) === "measure") {
      return group?.values.at(-1) as string;
    }
    return undefined;
  }
}
