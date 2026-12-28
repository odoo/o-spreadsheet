import { onMounted, proxy, signal, usePlugin, useProps } from "@odoo/owl";
import { ViewportsPlugin } from "../../../owl_plugins/viewports_owl_plugin";
import { CellPopoverComponent, PopoverBuilders } from "../../../types/cell_popovers";
import { MenuPopover } from "../../menu_popover/menu_popover";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";

interface CommentState {
  comment: string;
}

export class CommentEditor extends OSComponent {
  static template = "o-spreadsheet-CommentEditor";
  static component = { MenuPopover };

  protected props = useProps({
    cellPosition: types.CellPosition(),
    onClosed: types.function().optional(),
  });
  static size = { maxHeight: 200 };

  commentTextArea = signal.ref(HTMLTextAreaElement);

  private state!: CommentState;
  private viewPlugin = usePlugin(ViewportsPlugin);

  setup() {
    this.state = proxy(this.defaultState);
    onMounted(() => {
      this.commentTextArea()?.focus();
    });
  }

  save() {
    const { col, row } = this.props.cellPosition;

    this.props.onClosed?.();
  }

  cancel() {
    console.log("test");
    this.props.onClosed?.();
  }

  get defaultState(): CommentState {
    const { col, row } = this.props.cellPosition;
    const sheetId = this.viewPlugin.displayedSheetId();
    const cell = this.model().getters.getEvaluatedCell({ sheetId, col, row });
    if (cell.comment) {
      return {
        comment: cell.comment.comment,
      };
    }
    return {
      comment: "",
    };
  }
}

export const CommentEditorPopoverBuilder: PopoverBuilders = {
  onOpen: (position, getters): CellPopoverComponent<typeof CommentEditor> => {
    return {
      isOpen: true,
      props: { cellPosition: position },
      Component: CommentEditor,
      cellCorner: "top-right",
    };
  },
};
