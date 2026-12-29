import { CellPosition, Direction, HeaderIndex } from "../types/misc";
import { OwlPluginWithModel } from "./owl_plugin_with_model";

interface TabSequence {
  startCol: HeaderIndex;
  expectedCellPosition: CellPosition;
}

export class TabNavigationPlugin extends OwlPluginWithModel {
  private tabSequence: TabSequence | undefined = undefined;

  moveAnchorCell(position: CellPosition, direction: Direction) {
    const tabSequence = this.isContinuingTabSequence(position) ? this.tabSequence : undefined;
    this.tabSequence = undefined;
    const col =
      (direction === "down" || direction === "up") && tabSequence
        ? tabSequence.startCol
        : position.col;
    this.model().selection.selectCell(col, position.row);
    this.model().selection.moveAnchorCell(direction, 1);
    if (direction === "right") {
      this.tabSequence = {
        startCol: tabSequence?.startCol ?? position.col,
        expectedCellPosition: this.model().getters.getActivePosition(),
      };
    }
    if (direction === "left") {
      if (tabSequence && position.col > tabSequence.startCol) {
        this.tabSequence = {
          startCol: tabSequence.startCol,
          expectedCellPosition: this.model().getters.getActivePosition(),
        };
      } else {
        this.resetTabSequence();
      }
    }
  }

  resetTabSequence() {
    this.tabSequence = undefined;
  }

  private isContinuingTabSequence(position: CellPosition): boolean {
    if (!this.tabSequence) {
      return false;
    }
    const { sheetId, col, row } = this.tabSequence.expectedCellPosition;
    return position.sheetId === sheetId && position.col === col && position.row === row;
  }
}
