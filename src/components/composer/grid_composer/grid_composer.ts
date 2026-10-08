import { useOnChange, usePlugin, useProps } from "@odoo/owl";
import { SELECTION_BORDER_COLOR } from "../../../constants";
import { toXC } from "../../../helpers/coordinates";
import { isFormula } from "../../../helpers/misc";
import { getFullReference } from "../../../helpers/references";
import { fontSizeInPixels } from "../../../helpers/text_helper";
import { ViewportsPlugin } from "../../../owl_plugins/viewports_owl_plugin";
import { ComposerFocusType } from "../../../types/misc";
import { PropsOf } from "../../../types/props_of";
import { cssPropertiesToCss, getTextDecoration } from "../../helpers/css";
import { isMobileOS } from "../../helpers/dom_helpers";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { CellComposerPlugin } from "../composer/cell_composer_owl_plugin";
import { Composer } from "../composer/composer";
import { ComposerFocusPlugin, ComposerInterface } from "../composer_focus_owl_plugin";

const GRID_CELL_REFERENCE_TOP_OFFSET = 28;

/**
 * This component is a composer which positions itself on the grid at the anchor cell.
 * It also applies the style of the cell to the composer input.
 */
export class GridComposer extends OSComponent {
  static template = "o-spreadsheet-GridComposer";
  static components = { Composer };

  protected props = useProps({
    gridDims: types.DOMDimension(),
    onInputContextMenu: types.function<(event: MouseEvent) => void>(),
  });

  private composerPlugin = usePlugin(CellComposerPlugin);
  composerFocusPlugin = usePlugin(ComposerFocusPlugin);
  private viewPlugin = usePlugin(ViewportsPlugin);

  private composerInterface!: ComposerInterface;

  private get rect() {
    return this.composerPlugin.editedCellRect();
  }

  get composerBorderWidth() {
    return 3 * 0.4 * globalThis.devicePixelRatio || 1;
  }

  setup() {
    this.composerInterface = {
      id: "gridComposer",
      editionMode: this.composerPlugin.editionMode.bind(this.composerPlugin),
      startEdition: this.composerPlugin.startEdition.bind(this.composerPlugin),
      setCurrentContent: this.composerPlugin.setCurrentContent.bind(this.composerPlugin),
      stopEdition: this.composerPlugin.stopEdition.bind(this.composerPlugin),
    };
    this.composerFocusPlugin.focusComposer(this.composerInterface, { focusMode: "inactive" });
    useOnChange(
      () => [
        this.composerFocusPlugin.activeComposer(),
        this.composerFocusPlugin.activeComposer().editionMode(),
      ],
      (_composer, editionMode) => {
        if (editionMode === "inactive") {
          this.composerFocusPlugin.focusComposer(this.composerInterface, { focusMode: "inactive" });
        }
      },
      { initialRun: false }
    );
  }

  get shouldDisplayCellReference(): boolean {
    return !isMobileOS() && this.composerPlugin.isEditedCellReferenceVisible();
  }

  get cellReference(): string {
    const { col, row, sheetId } = this.composerPlugin.currentEditedCell;
    const prefixSheet = sheetId !== this.model().getters.getActiveSheetId();
    return getFullReference(
      prefixSheet ? this.model().getters.getSheetName(sheetId) : undefined,
      toXC(col, row)
    );
  }

  get cellReferenceStyle(): string {
    const { x: left, y: top } = this.rect;
    return cssPropertiesToCss({
      left: `${left - this.composerBorderWidth}px`,
      top: `${top - GRID_CELL_REFERENCE_TOP_OFFSET}px`,
    });
  }

  get focus(): ComposerFocusType {
    return this.composerFocusPlugin.activeComposer() === this.composerInterface
      ? this.composerFocusPlugin.focusMode()
      : "inactive";
  }

  get composerProps(): PropsOf<Composer> {
    const { width, height } = this.viewPlugin.sheetViewDimensionWithHeaders;
    // Remove the wrapper border width
    const maxHeight = this.props.gridDims.height - this.rect.y - 2 * this.composerBorderWidth;
    return {
      rect: { ...this.rect },
      delimitation: {
        width,
        height,
      },
      focus: this.focus,
      isDefaultFocus: true,
      onComposerContentFocused: (selection) =>
        this.composerFocusPlugin.focusComposer(this.composerInterface, {
          focusMode: "contentFocus",
          selection,
        }),
      onComposerCellFocused: (content: string) =>
        this.composerFocusPlugin.focusComposer(this.composerInterface, {
          focusMode: "cellFocus",
          content,
        }),
      onInputContextMenu: this.props.onInputContextMenu,
      inputStyle: `max-height: ${maxHeight}px;`,
      inputMode: this.composerPlugin.editionMode() === "inactive" ? "none" : undefined,
    };
  }

  get containerStyle(): string {
    if (this.composerPlugin.editionMode() === "inactive" || isMobileOS()) {
      return `z-index: -1000; opacity: 0;`; // opacity 0 for safari on ios
    }
    const _isFormula = isFormula(this.composerPlugin.currentContent);
    const cell = this.model().getters.getActiveCell();
    const position = this.model().getters.getActivePosition();
    const style = this.model().getters.getCellComputedStyle(position);

    // position style
    const { x: left, y: top, width, height } = this.rect;

    // color style
    const background = (!_isFormula && style.fillColor) || "";
    const color = (!_isFormula && style.textColor) || "";

    // font style
    const fontSize = (!_isFormula && style.fontSize) || 10;
    const fontWeight = !_isFormula && style.bold ? "bold" : undefined;
    const fontStyle = !_isFormula && style.italic ? "italic" : "normal";
    const textDecoration = !_isFormula ? getTextDecoration(style) : "none";

    // align style
    let textAlign = "left";

    if (!_isFormula) {
      if (style.align === "default" || !style.align) {
        textAlign = cell.defaultAlign;
      } else {
        textAlign = style.align;
      }
    }

    const maxHeight = this.props.gridDims.height - this.rect.y;
    const maxWidth = this.props.gridDims.width - this.rect.x;

    /**
     * min-size is on the container, not the composer element, because we want to have the same size as the cell by default,
     * including all the paddings/margins of the composer
     *
     * The +-1 are there to include cell borders in the composer sizing/positioning
     */
    const minHeight = Math.min(height + 1, maxHeight);
    const minWidth = Math.min(width + 1, maxWidth);
    return cssPropertiesToCss({
      left: `${left - 1}px`,
      top: `${top}px`,
      border: `${this.composerBorderWidth}px solid ${SELECTION_BORDER_COLOR}`,

      "min-width": `${minWidth}px`,
      "min-height": `${minHeight}px`,
      "max-width": `${maxWidth}px`,
      "max-height": `${maxHeight}px`,

      background,
      color,
      "font-size": `${fontSizeInPixels(fontSize)}px`,
      "font-weight": fontWeight,
      "font-style": fontStyle,
      "text-decoration": textDecoration,
      "text-align": textAlign,
    });
  }

  onFocus() {
    this.composerFocusPlugin.focusComposer(this.composerInterface, { focusMode: "contentFocus" });
  }
}
