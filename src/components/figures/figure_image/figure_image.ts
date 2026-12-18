import { UID } from "../../../types/misc";
import { Rect } from "../../../types/rendering";
import { OSComponent } from "../../os_component";

import { signal, useProps } from "@odoo/owl";
import { getElBoundingRect, isCtrlKey } from "../../helpers/dom_helpers";
import { types } from "../../props_validation";

export class ImageFigure extends OSComponent {
  static template = "o-spreadsheet-ImageFigure";

  protected props = useProps({
    figureUI: types.FigureUI(),
    openContextMenu: types.function<(anchorRect: Rect, onClose?: () => void) => void>(),
  });

  private menuButtonRef = signal.ref();

  showMenu(ev: MouseEvent) {
    if (!this.model().getters.getSelectedFigureIds().includes(this.props.figureUI.id)) {
      this.model().dispatch("SELECT_FIGURE", {
        figureId: this.props.figureUI.id,
        selectMultiple: ev.shiftKey || isCtrlKey(ev),
      });
    }
    this.props.openContextMenu(getElBoundingRect(this.menuButtonRef()));
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  get figureId(): UID {
    return this.props.figureUI.id;
  }

  get getImagePath(): string {
    return this.model().getters.getImagePath(this.figureId);
  }

  get shouldShowMenuButton(): boolean {
<<<<<<< 1c584115314315810f828b3fe3ed17d578443c44
    return !this.model().getters.isReadonly() && !this.model().getters.isDashboard();
||||||| 5737aa46f8c238307b5f714b82e44e8491442b3c
    return !this.env.model.getters.isReadonly() && !this.env.model.getters.isDashboard();
=======
    return !this.env.model.getters.isDashboard();
>>>>>>> 0c9395f223989dd5062c11e5e6bed59b8820430f
  }
}
