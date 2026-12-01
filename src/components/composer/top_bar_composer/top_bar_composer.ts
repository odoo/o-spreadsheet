import { usePlugin } from "@odoo/owl";
import { DESKTOP_TOPBAR_TOOLBAR_HEIGHT } from "../../../constants";
import { CSSProperties, ComposerFocusType } from "../../../types/misc";
import { cssPropertiesToCss } from "../../helpers/css";
import { OSComponent } from "../../os_component";
import { ComposerSelection } from "../composer/abstract_composer_owl_plugin";
import { CellComposerPlugin } from "../composer/cell_composer_owl_plugin";
import { Composer } from "../composer/composer";
import { ComposerFocusPlugin, ComposerInterface } from "../composer_focus_owl_plugin";

const COMPOSER_MAX_HEIGHT = 300;

export class TopBarComposer extends OSComponent {
  static template = "o-spreadsheet-TopBarComposer";
  static components = { Composer };

  private composerFocusPlugin = usePlugin(ComposerFocusPlugin);
  private composerPlugin = usePlugin(CellComposerPlugin);
  private composerInterface!: ComposerInterface;

  setup() {
    this.composerInterface = {
      id: "topbarComposer",
      editionMode: this.composerPlugin.editionMode.bind(this.composerPlugin),
      startEdition: this.composerPlugin.startEdition.bind(this.composerPlugin),
      setCurrentContent: this.composerPlugin.setCurrentContent.bind(this.composerPlugin),
      stopEdition: this.composerPlugin.stopEdition.bind(this.composerPlugin),
    };
  }

  get focus(): ComposerFocusType {
    return this.composerFocusPlugin.activeComposer() === this.composerInterface
      ? this.composerFocusPlugin.focusMode()
      : "inactive";
  }

  get showFxIcon(): boolean {
    return (
      this.focus === "inactive" &&
      !this.composerPlugin.currentContent &&
      !this.composerPlugin.placeholder
    );
  }

  get composerStyle(): string {
    const style: CSSProperties = {
      padding: "5px 0px 5px 8px",
      "max-height": `${COMPOSER_MAX_HEIGHT}px`,
      "line-height": "24px",
    };
    if (this.model().getters.isCurrentSheetLocked()) {
      style["pointer-events"] = "none";
    }
    style.height = this.focus === "inactive" ? `${DESKTOP_TOPBAR_TOOLBAR_HEIGHT}px` : "fit-content";
    return cssPropertiesToCss(style);
  }

  onFocus(selection: ComposerSelection) {
    this.composerFocusPlugin.focusComposer(this.composerInterface, { selection });
  }
}
