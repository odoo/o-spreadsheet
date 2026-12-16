import { onMounted, usePlugin, useProps } from "@odoo/owl";
import { Token } from "../../../formulas/tokenizer";
import { provideAndUsePlugin } from "../../../helpers/owl3_helpers";
import { SpreadsheetRectPlugin } from "../../../owl_plugins/spreadsheet_rect_plugin";
import { Color, ComposerFocusType } from "../../../types/misc";
import { cssPropertiesToCss } from "../../helpers/css";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { ComposerSelection } from "../composer/abstract_composer_owl_plugin";
import { Composer } from "../composer/composer";
import { ComposerFocusPlugin, ComposerInterface } from "../composer_focus_owl_plugin";
import { StandaloneComposerPlugin } from "./standalone_composer_owl_plugin";

export class StandaloneComposer extends OSComponent {
  static template = "o-spreadsheet-StandaloneComposer";
  static components = { Composer };

  protected props = useProps({
    onConfirm: types.function<(content: string) => void>(),
    composerContent: types.string().optional(""),
    defaultRangeSheetId: types.UID(),
    defaultStatic: types.boolean().optional(false),
    contextualAutocomplete: types.AutoCompleteProviderDefinition().optional(),
    placeholder: types.string().optional(),
    title: types.string().optional(),
    class: types.string().optional(),
    invalid: types.boolean().optional(),
    autofocus: types.boolean().optional(),
    getContextualColoredSymbolToken: types.function<(token: Token) => Color>().optional(),
    keepLiteralsAsTyped: types.boolean().optional(),
  });

  private composerFocusPlugin = usePlugin(ComposerFocusPlugin);
  private composerInterface!: ComposerInterface;
  spreadsheetRectPlugin = usePlugin(SpreadsheetRectPlugin);

  setup() {
    const standaloneComposerPlugin = provideAndUsePlugin(StandaloneComposerPlugin, {
      standaloneComposerArgs: () => ({
        onConfirm: this.props.onConfirm,
        content: this.props.composerContent,
        defaultStatic: this.props.defaultStatic ?? false,
        contextualAutocomplete: this.props.contextualAutocomplete,
        defaultRangeSheetId: this.props.defaultRangeSheetId,
        getContextualColoredSymbolToken: this.props.getContextualColoredSymbolToken,
        keepLiteralsAsTyped: this.props.keepLiteralsAsTyped,
      }),
    });
    this.composerInterface = {
      id: "standaloneComposer",
      editionMode: standaloneComposerPlugin.editionMode.bind(standaloneComposerPlugin),
      startEdition: standaloneComposerPlugin.startEdition.bind(standaloneComposerPlugin),
      setCurrentContent: standaloneComposerPlugin.setCurrentContent.bind(standaloneComposerPlugin),
      stopEdition: standaloneComposerPlugin.stopEdition.bind(standaloneComposerPlugin),
    };
    onMounted(() => {
      if (this.props.autofocus && this.focus === "inactive") {
        this.composerFocusPlugin.focusComposer(this.composerInterface, {});
      }
    });
  }

  get focus(): ComposerFocusType {
    return this.composerFocusPlugin.activeComposer() === this.composerInterface
      ? this.composerFocusPlugin.focusMode()
      : "inactive";
  }

  get composerStyle(): string {
    return this.props.invalid
      ? cssPropertiesToCss({ padding: "1px 0px 0px 0px" })
      : cssPropertiesToCss({ padding: "1px 0px" });
  }

  get containerClass(): string {
    const classes = [
      this.focus === "inactive" ? "" : "active",
      this.props.invalid ? "o-invalid" : "",
      this.props.class || "",
    ];
    return classes.join(" ");
  }

  onFocus(selection: ComposerSelection) {
    this.composerFocusPlugin.focusComposer(this.composerInterface, { selection });
  }
}
