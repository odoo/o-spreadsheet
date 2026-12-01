import { onMounted, onPatched, proxy, signal, usePlugin, useProps } from "@odoo/owl";
import { ViewportsPlugin } from "../../owl_plugins/viewports_owl_plugin";
import { ComposerFocusType } from "../../types/misc";
import { PropsOf } from "../../types/props_of";
import { Rect } from "../../types/rendering";
import { Ripple } from "../animation/ripple";
import { BottomBar } from "../bottom_bar/bottom_bar";
import { CellComposerPlugin } from "../composer/composer/cell_composer_owl_plugin";
import { Composer } from "../composer/composer/composer";
import { ComposerFocusPlugin, ComposerInterface } from "../composer/composer_focus_owl_plugin";
import { cssPropertiesToCss } from "../helpers/css";
import { getElBoundingRect, isMobileOS } from "../helpers/dom_helpers";
import { OSComponent } from "../os_component";
import { types } from "../props_validation";
import { RibbonMenu } from "./ribbon_menu/ribbon_menu";

export class SmallBottomBar extends OSComponent {
  static components = { Composer, BottomBar, Ripple, RibbonMenu };
  static template = "o-spreadsheet-SmallBottomBar";

  protected props = useProps({
    onClick: types.function(),
  });

  private composerFocusPlugin = usePlugin(ComposerFocusPlugin);
  private composerPlugin = usePlugin(CellComposerPlugin);
  private viewPlugin = usePlugin(ViewportsPlugin);
  private composerInterface!: ComposerInterface;
  private composerRef = signal.ref();

  private menuState = proxy({
    isOpen: false,
  });

  setup(): void {
    this.composerInterface = {
      id: "bottombarComposer",
      editionMode: this.composerPlugin.editionMode.bind(this.composerPlugin),
      startEdition: this.composerPlugin.startEdition.bind(this.composerPlugin),
      setCurrentContent: this.composerPlugin.setCurrentContent.bind(this.composerPlugin),
      stopEdition: this.composerPlugin.stopEdition.bind(this.composerPlugin),
    };

    const autoFocusComposer = () => {
      if (
        // we hide the grid composer on mobile so we need to autofocus this composer
        isMobileOS() &&
        !this.menuState.isOpen &&
        this.composerPlugin.editionMode() !== "inactive" &&
        this.composerFocusPlugin.activeComposer() !== this.composerInterface
      ) {
        this.composerFocusPlugin.focusComposer(this.composerInterface, {
          focusMode: "contentFocus",
        });
      }
    };
    onMounted(autoFocusComposer);
    onPatched(autoFocusComposer);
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

  get rect(): Rect {
    return getElBoundingRect(this.composerRef());
  }

  get composerProps(): PropsOf<Composer> {
    const { width, height } = this.viewPlugin.sheetViewDimensionWithHeaders;
    return {
      rect: { ...this.rect },
      delimitation: {
        width,
        height,
      },
      focus: this.focus,
      onComposerContentFocused: (selection) =>
        this.composerFocusPlugin.focusComposer(this.composerInterface, {
          focusMode: "contentFocus",
          selection,
        }),
      isDefaultFocus: false,
      inputStyle: cssPropertiesToCss({
        height: this.focus === "inactive" ? "26px" : "fit-content",
        "max-height": `130px`,
      }),
      showAssistant: false, // Hide assistant in small composer as it gets cropped ATM
      placeholder: this.composerPlugin.placeholder,
    };
  }

  get symbols(): string[] {
    return ["=", "(", ")", ":", "-", "/", "*", ",", "+", "$", "."];
  }

  insertSymbol(symbol: string): void {
    this.composerPlugin.replaceComposerCursorSelection(symbol);
    this.composerFocusPlugin.focusComposer(this.composerInterface, {
      focusMode: "contentFocus",
    });
  }

  toggleRibbon(): void {
    this.composerPlugin.cancelEdition();
    this.menuState.isOpen = !this.menuState.isOpen;
  }
}
