import { Component, onMounted } from "@odoo/owl";
import { Token } from "../../../formulas/tokenizer";
import { AutoCompleteProviderDefinition } from "../../../registries/auto_completes";
import { Store, useLocalStore, useStore } from "../../../store_engine";
import { Color, ComposerFocusType, UID } from "../../../types/index";
import { SpreadsheetChildEnv } from "../../../types/spreadsheet_env";
import { cssPropertiesToCss } from "../../helpers/css";
import { useSpreadsheetRect } from "../../helpers/position_hook";
import { ComposerSelection } from "../composer/abstract_composer_store";
import { Composer } from "../composer/composer";
import { ComposerFocusStore, ComposerInterface } from "../composer_focus_store";
import { StandaloneComposerStore } from "./standalone_composer_store";

interface Props {
  onConfirm: (content: string) => void;
  composerContent: string;
  defaultRangeSheetId: UID;
  defaultStatic?: boolean;
  contextualAutocomplete?: AutoCompleteProviderDefinition;
  placeholder?: string;
  title?: string;
  class?: string;
  invalid?: boolean;
  autofocus?: boolean;
  getContextualColoredSymbolToken?: (token: Token) => Color;
  keepLiteralsAsTyped?: boolean;
}

export class StandaloneComposer extends Component<Props, SpreadsheetChildEnv> {
  static template = "o-spreadsheet-StandaloneComposer";
  static props = {
    composerContent: { type: String, optional: true },
    defaultRangeSheetId: { type: String, optional: true },
    defaultStatic: { type: Boolean, optional: true },
    onConfirm: Function,
    contextualAutocomplete: { type: Object, optional: true },
    placeholder: { type: String, optional: true },
    title: { type: String, optional: true },
    class: { type: String, optional: true },
    invalid: { type: Boolean, optional: true },
    autofocus: { type: Boolean, optional: true },
    getContextualColoredSymbolToken: { type: Function, optional: true },
    keepLiteralsAsTyped: { type: Boolean, optional: true },
  };
  static components = { Composer };
  static defaultProps = {
    composerContent: "",
    defaultStatic: false,
  };

  private composerFocusStore!: Store<ComposerFocusStore>;
  private standaloneComposerStore!: Store<StandaloneComposerStore>;
  private composerInterface!: ComposerInterface;
  readonly spreadsheetRect = useSpreadsheetRect();

  setup() {
    this.composerFocusStore = useStore(ComposerFocusStore);
    const standaloneComposerStore = useLocalStore(StandaloneComposerStore, () => ({
      onConfirm: this.props.onConfirm,
      content: this.props.composerContent,
      defaultStatic: this.props.defaultStatic ?? false,
      contextualAutocomplete: this.props.contextualAutocomplete,
      defaultRangeSheetId: this.props.defaultRangeSheetId,
      getContextualColoredSymbolToken: this.props.getContextualColoredSymbolToken,
      keepLiteralsAsTyped: this.props.keepLiteralsAsTyped,
    }));
    this.standaloneComposerStore = standaloneComposerStore;
    this.composerInterface = {
      id: "standaloneComposer",
      get editionMode() {
        return standaloneComposerStore.editionMode;
      },
      startEdition: this.standaloneComposerStore.startEdition,
      setCurrentContent: this.standaloneComposerStore.setCurrentContent,
      stopEdition: this.standaloneComposerStore.stopEdition,
    };
    onMounted(() => {
      if (this.props.autofocus && this.focus === "inactive") {
        this.composerFocusStore.focusComposer(this.composerInterface, {});
        this.composerFocusStore.activeComposer.editionMode;
      }
    });
  }

  get focus(): ComposerFocusType {
    return this.composerFocusStore.activeComposer === this.composerInterface
      ? this.composerFocusStore.focusMode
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
    this.composerFocusStore.focusComposer(this.composerInterface, { selection });
  }
}
