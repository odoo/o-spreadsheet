import { positionToZone } from "../../../helpers/zones";
import { CellPosition, Dimension, HeaderIndex, Span, UID, Zone } from "../../../types/misc";
import { BoundedRange, Range } from "../../../types/range";
import { Interval, IntervalTree } from "./interval_tree";
import { RangeSet } from "./range_set";

const DEFAULT_DIMENSION = "COL";

/**
 * Implementation of a dependency Graph.
 * The graph is used to evaluate the cells in the correct
 * order, and should be updated each time a cell's content is modified
 *
 * It uses a collection of interval trees to efficiently find dependent cells.
 * There is one interval tree per col/row.
 */
export class FormulaDependencyGraph {
  // One interval tree per header of the DEFAULT_DIMENSION, grouped by sheetId
  private forest: Record<UID, Record<HeaderIndex, IntervalTree>> = {};
  private dependenciesDimensions: Record<UID, Dimension> = {};

  constructor(sheetUsedZones: Record<UID, Zone> = {}) {
    for (const sheetId of Object.keys(sheetUsedZones)) {
      const zone = sheetUsedZones[sheetId];
      // This is the rule to choose how the dependency graph is oriented.
      if (zone.right - zone.left > (zone.bottom - zone.top) * 2) {
        this.dependenciesDimensions[sheetId] = "ROW";
      } else {
        this.dependenciesDimensions[sheetId] = "COL";
      }
    }
  }

  removeAllDependencies(formulaPosition: CellPosition) {
    // Not implemented.
    // For simplicity, we do not have a self-rebalancing tree algorithm which is required
    // to delete intervals efficiently.
    // We accumulate stale intervals in the tree, but we did not find any real-world scenario
    // where this would cause a significant performance issue.
  }

  getTreeSpan(range: BoundedRange) {
    const dim = this.dependenciesDimensions[range.sheetId] ?? DEFAULT_DIMENSION;
    let tree: Span, interval: Interval;
    if (dim === "COL") {
      tree = { start: range.zone.left, end: range.zone.right };
      interval = { start: range.zone.top, end: range.zone.bottom, dim };
    } else {
      tree = { start: range.zone.top, end: range.zone.bottom };
      interval = { start: range.zone.left, end: range.zone.right, dim };
    }
    return { tree, interval };
  }

  addDependencies(formulaPosition: CellPosition, dependencies: Iterable<Range>) {
    const dependentsRange = {
      zone: positionToZone(formulaPosition),
      sheetId: formulaPosition.sheetId,
    };
    // Dependents are compacted following the layout of the formula sheet
    const dependentsDim = this.dependenciesDimensions[formulaPosition.sheetId] ?? DEFAULT_DIMENSION;
    for (const range of dependencies) {
      if (range.invalidSheetName || range.invalidXc) {
        continue;
      }
      const { tree, interval } = this.getTreeSpan(range);
      for (let headerIndex = tree.start; headerIndex <= tree.end; headerIndex++) {
        const headerTree = this.getOrCreateIntervalTree(range.sheetId, headerIndex);
        headerTree.insert({
          start: interval.start,
          end: interval.end,
          dim: dependentsDim,
          dependents: dependentsRange,
        });
      }
    }
  }

  getCellsDependingOn(ranges: Iterable<BoundedRange>, visited = new RangeSet()): RangeSet {
    visited = visited.copy();

    // At the end we want to remove from the visited set all the initial range positions, except the ones we're actually depending on
    // Some of the cells of the initial ranges might be depending on other cells of the initial ranges, and we want to keep those in the visited set
    const initialRangesToRemove = visited.copy();
    const hasInitialRanges = !initialRangesToRemove.isEmpty();

    const queue: BoundedRange[] = Array.from(ranges).reverse();
    while (queue.length > 0) {
      const range = queue.pop()!;
      visited.add(range);
      const sheetForest = this.forest[range.sheetId];
      if (!sheetForest) {
        continue;
      }
      const impactedRanges = new RangeSet();

      const { tree, interval } = this.getTreeSpan(range);

      for (let headerIndex = tree.start; headerIndex <= tree.end; headerIndex++) {
        const headerTree = sheetForest[headerIndex];
        if (!headerTree) {
          continue;
        }
        const overlappingIntervals = headerTree.query(interval);
        for (const interval of overlappingIntervals) {
          impactedRanges.add(interval.dependents);
        }
      }
      for (const impactedRange of impactedRanges) {
        if (!visited.has(impactedRange)) {
          queue.push(impactedRange);
        }
        if (hasInitialRanges) {
          initialRangesToRemove.delete(impactedRange);
        }
      }
    }

    // remove initial ranges
    for (const range of initialRangesToRemove) {
      visited.delete(range);
    }

    return visited;
  }

  private getOrCreateIntervalTree(sheetId: UID, header: HeaderIndex): IntervalTree {
    let tree = this.forest[sheetId]?.[header];
    if (!tree) {
      if (!this.forest[sheetId]) {
        this.forest[sheetId] = {};
      }
      tree = new IntervalTree();
      this.forest[sheetId][header] = tree;
    }
    return tree;
  }
}
