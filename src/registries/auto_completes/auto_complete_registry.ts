import { Signal } from "@odoo/owl";
import { HtmlContent } from "../../components/composer/composer/composer";
import { EnrichedToken } from "../../formulas/composer_tokenizer";
import { Getters } from "../../types/getters";
import { CellPosition } from "../../types/misc";
import { Registry } from "../registry";

export interface AutoCompleteProposal {
  /**
   * Text to auto complete.
   */
  text: string;
  description?: string;
  /**
   * Version of the text but displayed using html to highlight part of it.
   */
  htmlContent?: HtmlContent[];
  /**
   * Key to use for fuzzy search.
   */
  fuzzySearchKey?: string;
  alwaysExpanded?: boolean;
  staticDescription?: boolean;
  icon?: string;
}

export interface AutoCompleteProvider {
  proposals: AutoCompleteProposal[];
  selectProposal(proposal: AutoCompleteProposal): void;
  autoSelectFirstProposal: boolean;
  canBeToggled?: boolean;
}

interface ComposerPluginInterface {
  currentEditedCell?: CellPosition;
  changeComposerCursorSelection(start: number, end: number): void;
  replaceComposerCursorSelection(text: string): void;
  setCurrentContent(content: string): void;
  stopEdition(): void;
  currentContent: string;
  currentTokens: Signal<EnrichedToken[]>;
}

/**
 * We declare the providers in the registry as an object (rather than a class)
 * to allow a type-safe way to declare the provider.
 * We still want to be able to use `this` for the getters and dispatch for simplicity.
 * Binding happens at runtime in the composer plugin.
 */
export interface AutoCompleteProviderDefinition {
  sequence?: number;
  /**
   * When getProposals returns a non-empty list, this provider owns the current
   * edition: providers with a higher sequence are not consulted, even if
   * filtering leaves no proposal to display.
   */
  exclusive?: boolean;
  autoSelectFirstProposal?: boolean;
  canBeToggled?: boolean;
  displayAllOnInitialContent?: boolean;
  maxDisplayedProposals?: number;
  getProposals(
    this: { composer: ComposerPluginInterface; getters: Getters },
    tokenAtCursor: EnrichedToken,
    content: string
  ): AutoCompleteProposal[] | Promise<AutoCompleteProposal[]> | undefined;
  selectProposal(
    this: { composer: ComposerPluginInterface },
    tokenAtCursor: EnrichedToken,
    proposal: AutoCompleteProposal
  ): void;
}

export const autoCompleteProviders = new Registry<AutoCompleteProviderDefinition>();
