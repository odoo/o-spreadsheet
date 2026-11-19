import { onWillDestroy, signal, usePlugin } from "@odoo/owl";
import { DEFAULT_TOKEN_COLOR, tokenColors } from "../../../constants";
import { composerTokenize, EnrichedToken } from "../../../formulas/composer_tokenizer";
import { AST, iterateAstNodes, parseTokens } from "../../../formulas/parser";
import { POSTFIX_UNARY_OPERATORS } from "../../../formulas/tokenizer";
import { functionRegistry } from "../../../functions/function_registry";
import { colors } from "../../../helpers/color";
import { KeepLast } from "../../../helpers/concurrency";
import { canonicalizeNumberContent } from "../../../helpers/locale";
import { evaluationResultToDisplayString } from "../../../helpers/matrix";
import { clip, concat, isFormula } from "../../../helpers/misc";
import { isNumber } from "../../../helpers/numbers";
import { cycleFixedReference } from "../../../helpers/reference_type";
import { splitReference } from "../../../helpers/references";
import { fuzzyLookup } from "../../../helpers/search";
import { isSheetNameEqual } from "../../../helpers/sheet";
import { getZoneArea, isEqual, positionToZone, zoneToDimension } from "../../../helpers/zones";
import { HighlightPlugin } from "../../../owl_plugins/highlight_plugin";
import { NotificationPlugin } from "../../../owl_plugins/notification_owl_plugin";
import { OwlPluginWithModel } from "../../../owl_plugins/owl_plugin_with_model";
import { ViewportsPlugin } from "../../../owl_plugins/viewports_owl_plugin";
import {
  AutoCompleteProposal,
  AutoCompleteProvider,
  AutoCompleteProviderDefinition,
  autoCompleteProviders,
} from "../../../registries/auto_completes/auto_complete_registry";
import { _t } from "../../../translation";
import { Command } from "../../../types/commands";
import { EvaluationError } from "../../../types/errors";
import { SelectionEvent } from "../../../types/event_stream/selection_events";
import {
  CellPosition,
  Color,
  Direction,
  EditionMode,
  HeaderIndex,
  Highlight,
  UID,
  UnboundedZone,
  Zone,
} from "../../../types/misc";
import { Range, RangePart } from "../../../types/range";
import { AutoCompletePlugin } from "../autocomplete_dropdown/autocomplete_dropdown_plugin";

export interface ComposerSelection {
  start: number;
  end: number;
}

interface TypedRange {
  type: "reference" | "named_range";
  range: Range;
}

/**
 * Base class used for the composer plugin. Not a real abstract class, as abstract classes cannot be used in `usePlugin`.
 */
export class AbstractComposerPlugin extends OwlPluginWithModel {
  static id = "ComposerPlugin";
  protected col = signal<HeaderIndex>(0);
  protected row = signal<HeaderIndex>(0);
  editionMode = signal<EditionMode>("inactive");
  sheetId = signal<UID>("");
  protected _currentContent = signal<string>("");
  currentTokens = signal<EnrichedToken[]>([]);
  protected selectionStart = signal<number>(0);
  protected selectionEnd = signal<number>(0);
  protected initialContent = signal<string | undefined>("");
  private colorIndexByRange = signal<{ [xc: string]: number }>({});
  private autoCompletePlugin = usePlugin(AutoCompletePlugin);
  private hasSelectedAProposal = signal<boolean>(false);

  hoveredTokens = signal<EnrichedToken[]>([]);
  hoveredContentEvaluation = signal<string>("");
  blurredTokens = signal<Set<EnrichedToken>>(new Set());
  linkedParenthesisTokens = signal<Set<EnrichedToken>>(new Set());
  tokenColors = signal<Map<EnrichedToken, Color>>(new Map());

  private autoCompleteKeepLast = new KeepLast<AutoCompleteProvider | undefined>();
  protected notificationPlugin = usePlugin(NotificationPlugin);
  private highlightPlugin = usePlugin(HighlightPlugin);
  private viewPlugin = usePlugin(ViewportsPlugin);

  setup() {
    super.setup();
    this.highlightPlugin.register(this);
    onWillDestroy(() => {
      this.highlightPlugin.unRegister(this);
      this._cancelEdition();
    });
  }
  protected confirmEdition(content: string): void {
    throw new Error("Implement this method in the subclass");
  }
  protected getComposerContent(
    position: CellPosition,
    selection?: ComposerSelection
  ): { text: string; adjustedSelection?: ComposerSelection } {
    throw new Error("Implement this method in the subclass");
  }
  // We need to use different canonicalize method in the standalone composer and the cell composer where dates should not be converted (they are not canonicals on UPDATE_CELL)
  protected getCurrentCanonicalContent(): string {
    throw new Error("Implement this method in the subclass");
  }

  stopEdition(direction?: Direction): void {
    throw new Error("Implement this method in the subclass");
  }

  private handleEvent(event: SelectionEvent) {
    const sheetId = this.model().getters.getActiveSheetId();
    let unboundedZone: UnboundedZone;
    if (event.options.unbounded) {
      unboundedZone = this.model().getters.getUnboundedZone(sheetId, event.anchor.zone);
    } else {
      unboundedZone = event.anchor.zone;
    }
    switch (event.mode) {
      case "newAnchor":
        if (this.editionMode() === "selecting") {
          this.insertSelectedRange(unboundedZone);
        }
        break;
      default:
        if (this.editionMode() === "selecting") {
          this.replaceSelectedRange(unboundedZone);
        } else {
          this.updateComposerRange(event.previousAnchor.zone, unboundedZone);
        }
        break;
    }
  }

  changeComposerCursorSelection(start: number, end: number) {
    if (!this.isSelectionValid(this._currentContent().length, start, end)) {
      return;
    }
    this.selectionStart.set(start);
    this.selectionEnd.set(end);
    this.stopComposerRangeSelection();
    this.computeFormulaCursorContext();
    this.computeParenthesisRelatedToCursor();
    this.updateAutoCompleteProvider();
  }

  stopComposerRangeSelection() {
    if (this.isSelectingRange) {
      this.editionMode.set("editing");
    }
  }

  startEdition(text?: string, selection?: ComposerSelection) {
    const { col, row, sheetId } = this.model().getters.getActivePosition();
    this.model().dispatch("SELECT_FIGURE", { figureId: null });
    this.viewPlugin.scrollToCell(sheetId, col, row);

    if (this.editionMode() !== "inactive" && text) {
      this.setContent(text, selection);
    } else {
      this._startEdition(text, selection);
    }
    this.updateTokenColor();
    this.computeFormulaCursorContext();
    this.computeParenthesisRelatedToCursor();
    this.updateAutoCompleteProvider();
  }

  cancelEdition() {
    this.resetContent();
    this.cancelEditionAndActivateSheet();
  }

  setCurrentContent(content: string, selection?: ComposerSelection) {
    if (selection && !this.isSelectionValid(content.length, selection.start, selection.end)) {
      return;
    }

    this.setContent(content, selection, true);
    this.hasSelectedAProposal = false;
    this.updateTokenColor();
    this.computeFormulaCursorContext();
    this.computeParenthesisRelatedToCursor();
  }

  replaceComposerCursorSelection(text: string) {
    this.replaceSelection(text);
  }

  handle(cmd: Command) {
    switch (cmd.type) {
      case "SELECT_FIGURE":
        if (cmd.figureId) {
          this.resetContent();
          this.cancelEditionAndActivateSheet();
        }
        break;
      case "START_CHANGE_HIGHLIGHT":
        const { left, top } = cmd.zone;
        // changing the highlight can conflit with the 'selecting' mode
        if (this.isSelectingRange) {
          this.editionMode.set("editing");
        }
        this.model().selection.resetAnchor(this, {
          cell: { col: left, row: top },
          zone: cmd.zone,
        });
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  get currentContent(): string {
    if (this.editionMode() === "inactive") {
      return this.getComposerContent(this.model().getters.getActivePosition()).text;
    }
    return this._currentContent();
  }

  get composerSelection(): ComposerSelection {
    return {
      start: this.selectionStart(),
      end: this.selectionEnd(),
    };
  }

  get isSelectingRange(): boolean {
    return this.editionMode() === "selecting";
  }

  get showSelectionIndicator(): boolean {
    return this.isSelectingRange && this.canStartComposerRangeSelection();
  }

  /**
   * Return the (enriched) token just before the cursor.
   */
  get tokenAtCursor(): EnrichedToken | undefined {
    const start = Math.min(this.selectionStart(), this.selectionEnd());
    const end = Math.max(this.selectionStart(), this.selectionEnd());
    if (start === end && end === 0) {
      return undefined;
    } else {
      return this.currentTokens().find((t) => t.start <= start && t.end >= end);
    }
  }

  get autoCompleteProposals() {
    return this.autoCompletePlugin.provider()?.proposals || [];
  }

  get autoCompleteSelectedIndex() {
    return this.autoCompletePlugin.selectedIndex();
  }

  get isAutoCompleteDisplayed() {
    return !!this.autoCompletePlugin.provider();
  }

  get canBeToggled() {
    return this.autoCompletePlugin.provider()?.canBeToggled ?? true;
  }

  cycleReferences() {
    const locale = this.model().getters.getLocale();
    const updated = cycleFixedReference(this.composerSelection, this._currentContent(), locale);
    if (updated === undefined) {
      return;
    }

    this.setCurrentContent(updated.content, updated.selection);
  }

  toggleEditionMode() {
    if (this.editionMode() === "inactive") {
      return;
    }
    const start = Math.min(this.selectionStart(), this.selectionEnd());
    const end = Math.max(this.selectionStart(), this.selectionEnd());
    const refToken = [...this.currentTokens()]
      .reverse()
      .find((tk) => tk.end >= start && end >= tk.start && tk.type === "REFERENCE");

    if (this.editionMode() === "editing" && refToken) {
      const currentSheetId = this.model().getters.getActiveSheetId();
      const { sheetName, xc } = splitReference(refToken.value);
      const sheetId = this.model().getters.getSheetIdByName(sheetName);
      if (sheetId && sheetId !== currentSheetId) {
        this.model().dispatch("ACTIVATE_SHEET", {
          sheetIdFrom: currentSheetId,
          sheetIdTo: sheetId,
        });
      }
      // move cursor to the right part of the token
      this.selectionStart.set(refToken.end);
      this.selectionEnd.set(refToken.end);
      const zone = this.getFullySpreadRange(this.sheetId(), xc).zone;
      this.captureSelection(zone);
      this.editionMode.set("selecting");
    } else {
      this.editionMode.set("editing");
    }
  }

  hoverToken(tokenIndex: number | undefined) {
    const tokens = [...this.currentTokens()];
    if (tokenIndex === undefined || ["ARG_SEPARATOR", "SPACE"].includes(tokens[tokenIndex].type)) {
      this.hoveredContentEvaluation.set("");
      this.hoveredTokens.set([]);
      return;
    }

    const missingSymbols = this.getMissingSymbols(this.currentTokens());
    for (const symb of missingSymbols) {
      const typeOfSymb = symb === ")" ? "RIGHT_PAREN" : "RIGHT_BRACE";
      const lastStart = tokens[tokens.length - 1].start;
      const start = lastStart + 1;
      tokens.push({
        value: symb,
        type: typeOfSymb,
        start: start,
        end: start + symb.length,
        length: 1,
      });
    }

    let hoveredContextTokens = tokens;
    if (tokenIndex !== 0) {
      const relatedTokens = this.getRelatedTokens(tokens, tokenIndex);
      const notHoveredTokens = tokens.filter(
        (t) => !relatedTokens.includes(t) && t.type !== "SPACE"
      );
      // Includes starting "=" if all the other tokens are hovered
      hoveredContextTokens =
        notHoveredTokens.length === 1 && notHoveredTokens[0] === tokens[0] ? tokens : relatedTokens;
    }

    let hoveredFormula = hoveredContextTokens.map((t) => t.value).join("");
    if (!isFormula(hoveredFormula)) {
      hoveredFormula = `=${hoveredFormula}`;
    }
    const canonicalFormula = canonicalizeNumberContent(
      hoveredFormula,
      this.model().getters.getLocale()
    );
    const result = this.evaluateCanonicalFormula(canonicalFormula);
    this.hoveredTokens.set(hoveredContextTokens);
    this.hoveredContentEvaluation.set(
      evaluationResultToDisplayString(result, "0", this.model().getters.getLocale())
    );
  }

  protected evaluateCanonicalFormula(canonicalFormula: string) {
    return this.model().getters.evaluateFormulaResult(this.sheetId(), canonicalFormula);
  }

  private getRelatedTokens(tokens: EnrichedToken[], tokenIndex: number): EnrichedToken[] {
    try {
      const ast = parseTokens(tokens);
      let match: AST | undefined = undefined;
      for (const node of iterateAstNodes(ast)) {
        if (tokenIndex >= node.tokenStartIndex && tokenIndex <= node.tokenEndIndex) {
          match = node;
        } else if (tokenIndex < node.tokenStartIndex) {
          break;
        }
      }
      if (!match) {
        return tokens; // Happens if we're hovering spaces at the start/end of the formula
      }
      return tokens.slice(match.tokenStartIndex, match.tokenEndIndex + 1);
    } catch (e) {
      if (e instanceof EvaluationError) {
        return tokens;
      }
      throw e;
    }
  }

  private captureSelection(zone: Zone, col?: HeaderIndex, row?: HeaderIndex) {
    this.model().selection.capture(
      this,
      {
        cell: { col: col ?? zone.left, row: row ?? zone.top },
        zone,
      },
      {
        handleEvent: this.handleEvent.bind(this),
        release: () => {
          this._stopEdition();
        },
      }
    );
  }

  private isSelectionValid(length: number, start: number, end: number): boolean {
    return start >= 0 && start <= length && end >= 0 && end <= length;
  }

  /**
   * Enable the selecting mode
   */
  private startComposerRangeSelection() {
    if (this.sheetId() === this.model().getters.getActiveSheetId()) {
      const zone = positionToZone({ col: this.col(), row: this.row() });
      this.model().selection.resetAnchor(this, {
        cell: { col: this.col(), row: this.row() },
        zone,
      });
    }
    this.editionMode.set("selecting");
  }

  /**
   * start the edition of a cell
   * @param str the key that is used to start the edition if it is a "content" key like a letter or number
   * @param selection
   * @private
   */
  private _startEdition(str?: string, selection?: ComposerSelection) {
    const evaluatedCell = this.model().getters.getActiveCell();
    const locale = this.model().getters.getLocale();
    if (str && evaluatedCell.format?.includes("%") && isNumber(str, locale)) {
      selection = selection || { start: str.length, end: str.length };
      str = `${str}%`;
    }
    const { col, row, sheetId } = this.model().getters.getActivePosition();
    this.col.set(col);
    this.sheetId.set(sheetId);
    this.row.set(row);
    this.editionMode.set("editing");
    const { text, adjustedSelection } = this.getComposerContent({ sheetId, col, row }, selection);
    this.initialContent.set(text);
    this.hasSelectedAProposal.set(false);
    this.setContent(str || text, adjustedSelection ?? selection);
    this.colorIndexByRange.set({});
    const zone = positionToZone({ col: this.col(), row: this.row() });
    this.captureSelection(zone, col, row);
  }

  protected _stopEdition() {
    if (this.editionMode() !== "inactive") {
      this.cancelEditionAndActivateSheet();
      let content = this.getCurrentCanonicalContent();
      const didChange = this.initialContent() !== content;
      if (!didChange) {
        return;
      }
      if (content) {
        if (isFormula(content)) {
          const missingSymbols = this.getMissingSymbols(this.currentTokens());
          content += concat(missingSymbols);
        }
      }
      this.confirmEdition(content);
    }
  }

  protected cancelEditionAndActivateSheet() {
    if (this.editionMode() === "inactive") {
      return;
    }
    this._cancelEdition();
    const sheetId = this.model().getters.getActiveSheetId();
    if (sheetId !== this.sheetId()) {
      this.model().dispatch("ACTIVATE_SHEET", {
        sheetIdFrom: this.model().getters.getActiveSheetId(),
        sheetIdTo: this.sheetId(),
      });
    }
  }

  protected _cancelEdition() {
    if (this.editionMode() === "inactive") {
      return;
    }
    this.editionMode.set("inactive");
    this.model().selection.release(this);
    this.colorIndexByRange.set({});
    this.hoveredTokens.set([]);
    this.hoveredContentEvaluation.set("");
    this.hideHelp();
  }

  /**
   * Reset the current content to the active cell content
   */
  protected resetContent() {
    this.setContent(this.initialContent() || "");
  }

  protected setContent(text: string, selection?: ComposerSelection, raise?: boolean) {
    const isNewCurrentContent = this._currentContent() !== text;
    this._currentContent.set(text);

    if (selection) {
      this.selectionStart.set(selection.start);
      this.selectionEnd.set(selection.end);
    } else {
      this.selectionStart.set(text.length);
      this.selectionEnd.set(text.length);
    }
    if (isNewCurrentContent || this.editionMode() !== "inactive") {
      const locale = this.model().getters.getLocale();
      this.currentTokens.set(isFormula(text) ? composerTokenize(text, locale) : []);
      const nonSpaceTokensCount = this.currentTokens().filter(
        (token) => token.type !== "SPACE"
      ).length;
      if (nonSpaceTokensCount > 1000) {
        if (raise) {
          this.notificationPlugin.raiseError(
            _t(
              "This formula has over 1000 parts. It can't be processed properly, consider splitting it into multiple cells"
            )
          );
        }
      }
    }
    if (this.canStartComposerRangeSelection()) {
      this.startComposerRangeSelection();
    }
    this.updateAutoCompleteProvider();
  }

  protected getAutoCompleteProviders(): AutoCompleteProviderDefinition[] {
    return autoCompleteProviders.getAll();
  }

  private insertSelectedRange(zone: Zone | UnboundedZone) {
    // infer if range selected or selecting range from cursor position
    const start = Math.min(this.selectionStart(), this.selectionEnd());
    const ref = this.getZoneReference(zone);
    if (this.canStartComposerRangeSelection()) {
      this.insertText(ref, start);
    } else {
      this.insertText("," + ref, start);
    }
  }

  /**
   * Replace the current reference selected by the new one.
   * */
  private replaceSelectedRange(zone: Zone | UnboundedZone) {
    const ref = this.getZoneReference(zone);
    const currentToken = this.tokenAtCursor;
    const start = currentToken?.type === "REFERENCE" ? currentToken.start : this.selectionStart();
    this.replaceText(ref, start, this.selectionEnd());
  }

  /**
   * Replace the reference of the old zone by the new one.
   */
  private updateComposerRange(oldZone: Zone, newZone: Zone | UnboundedZone) {
    const activeSheetId = this.model().getters.getActiveSheetId();

    // There may be multiple references in the formula that match the highlighted
    // zone we want to update. We only want to update one reference.
    const tokenAtCursor = this.tokenAtCursor;
    const tokens = tokenAtCursor ? [tokenAtCursor, ...this.currentTokens()] : this.currentTokens();
    const previousRefToken = tokens
      .filter((token) => token.type === "REFERENCE")
      .find((token) => {
        const { xc, sheetName: sheet } = splitReference(token.value);
        const sheetName = sheet || this.model().getters.getSheetName(this.sheetId());

        if (!isSheetNameEqual(this.model().getters.getSheetName(activeSheetId), sheetName)) {
          return false;
        }
        const refRange = this.getFullySpreadRange(activeSheetId, xc);
        return isEqual(this.model().getters.expandZone(activeSheetId, refRange.zone), oldZone);
      });

    if (!previousRefToken) {
      return;
    }

    const previousRange = this.getFullySpreadRange(activeSheetId, previousRefToken.value);
    this.selectionStart.set(previousRefToken!.start);
    this.selectionEnd.set(this.selectionStart() + previousRefToken!.value.length);

    const newRange = this.model().getters.getRangeFromZone(activeSheetId, newZone);
    const newRef = this.getRangeReference(newRange, previousRange.parts);
    this.replaceSelection(newRef);
  }

  protected getZoneReference(zone: Zone | UnboundedZone): string {
    const inputSheetId = this.sheetId();
    const sheetId = this.model().getters.getActiveSheetId();
    const range = this.model().getters.getRangeFromZone(sheetId, zone);
    return this.model().getters.getSelectionRangeString(range, inputSheetId, {
      allowSpilledReferences: true,
    });
  }

  private getRangeReference(range: Range, fixedParts: Readonly<RangePart[]>) {
    const _fixedParts = [...fixedParts];
    const newRange = { ...range, parts: _fixedParts };
    return this.model().getters.getSelectionRangeString(newRange, this.sheetId(), {
      allowSpilledReferences: true,
    });
  }

  /**
   * Replace the current selection by a new text.
   * The cursor is then set at the end of the text.
   */
  private replaceSelection(text: string) {
    const start = Math.min(this.selectionStart(), this.selectionEnd());
    const end = Math.max(this.selectionStart(), this.selectionEnd());
    this.replaceText(text, start, end);
  }

  private replaceText(text: string, start: number, end: number) {
    this._currentContent.set(
      this._currentContent().slice(0, start) +
        this._currentContent().slice(end, this._currentContent().length)
    );
    this.insertText(text, start);
  }

  /**
   * Insert a text at the given position.
   * The cursor is then set at the end of the text.
   */
  private insertText(text: string, start: number) {
    const content =
      this._currentContent().slice(0, start) + text + this._currentContent().slice(start);
    const end = start + text.length;
    this.setCurrentContent(content, { start: end, end });
  }

  private updateTokenColor() {
    this.updateRangeColor();
    const newTokenColors = new Map<EnrichedToken, Color>();
    for (const token of this.currentTokens()) {
      newTokenColors.set(token, this.getTokenColor(token));
    }
    this.tokenColors.set(newTokenColors);
  }

  protected getTokenColor(token: EnrichedToken): string {
    if (token.type === "REFERENCE") {
      const { xc, sheetName } = splitReference(token.value);
      return this.rangeXCColor(xc, sheetName) || DEFAULT_TOKEN_COLOR;
    }
    if (token.type === "SYMBOL") {
      const namedRange = this.model().getters.getNamedRange(token.value);
      if (namedRange) {
        return this.rangeColor(namedRange.range) || DEFAULT_TOKEN_COLOR;
      }
      const upperCaseValue = token.value.toUpperCase();
      if (upperCaseValue === "TRUE" || upperCaseValue === "FALSE") {
        return tokenColors.NUMBER;
      }
      if (upperCaseValue in functionRegistry.content) {
        return tokenColors.FUNCTION;
      }
    }
    if (["LEFT_PAREN", "RIGHT_PAREN"].includes(token.type)) {
      if (token.parenthesesCode === "") {
        return tokenColors.ORPHAN_RIGHT_PAREN;
      }
    }
    return tokenColors[token.type] || DEFAULT_TOKEN_COLOR;
  }

  private rangeXCColor(xc: string, sheetName?: string): Color | undefined {
    const refSheet = sheetName ? this.model().getters.getSheetIdByName(sheetName) : this.sheetId();
    if (!refSheet) {
      return undefined;
    }
    return this.rangeColor(this.getFullySpreadRange(refSheet, xc));
  }

  private rangeColor(range: Range): Color | undefined {
    return this.highlights.find((highlight) => {
      if (highlight.range.sheetId !== range.sheetId) {
        return false;
      }
      let zone = range.zone;
      zone = getZoneArea(zone) === 1 ? this.model().getters.expandZone(range.sheetId, zone) : zone;
      return isEqual(zone, highlight.range.zone);
    })?.color;
  }

  /**
   * Compute for each token if it is part of the same
   * formula as the current selector token.
   * If no specific formula found for the current selected
   * token, it assumes all tokens are part of the formula
   * context.
   */
  private computeFormulaCursorContext() {
    this.blurredTokens.set(this.getBlurredTokens());
  }

  private getBlurredTokens(): Set<EnrichedToken> {
    const blurredTokens = new Set<EnrichedToken>();
    if (this.selectionStart() !== this.selectionEnd()) {
      return blurredTokens;
    }

    const parenthesesCodeAtCursor = this.getParenthesesCodeAfterCursor();
    const previousSymbolAtCursor = [...this.currentTokens()] // a formula correspond to a symbol token
      .reverse()
      .find((t) => parenthesesCodeAtCursor.startsWith(t.parenthesesCode!) && t.type === "SYMBOL");

    if (!previousSymbolAtCursor) {
      return blurredTokens;
    }

    // we refer to the previous symbol parenthesesCode and not directly the
    // parenthesesCode of the token at the cursor because we don't want to
    // match cases where the token at the cursor is between parentheses which
    // are not function parentheses
    for (const token of this.currentTokens()) {
      if (!(token.parenthesesCode || "").startsWith(previousSymbolAtCursor.parenthesesCode || "")) {
        blurredTokens.add(token);
      }
    }
    return blurredTokens;
  }

  private getParenthesesCodeAfterCursor(): string {
    // we always look at the code associated with the token located after the cursor.
    // This code is the same as the 'tokenAtCursor' except in the case of a closing parenthesis.
    // In this case we look at the code located one degree below in the parentheses tree
    const code = this.tokenAtCursor?.parenthesesCode || "";
    if (this.tokenAtCursor?.type === "RIGHT_PAREN") {
      return code.slice(0, -1) || "";
    }
    return code;
  }

  private computeParenthesisRelatedToCursor() {
    this.linkedParenthesisTokens.set(this.getLinkedParenthesisTokens());
  }

  private getLinkedParenthesisTokens(): Set<EnrichedToken> {
    const linkedParenthesisTokens = new Set<EnrichedToken>();
    const tokenAtCursor = this.tokenAtCursor;
    if (
      !tokenAtCursor ||
      tokenAtCursor.parenthesesCode === "" ||
      !["LEFT_PAREN", "RIGHT_PAREN"].includes(tokenAtCursor.type)
    ) {
      return linkedParenthesisTokens;
    }

    for (const token of this.currentTokens()) {
      if (
        ["LEFT_PAREN", "RIGHT_PAREN"].includes(token.type) &&
        token.parenthesesCode === tokenAtCursor.parenthesesCode &&
        token !== tokenAtCursor
      ) {
        linkedParenthesisTokens.add(token);
        linkedParenthesisTokens.add(tokenAtCursor);
      }
    }
    return linkedParenthesisTokens;
  }

  private updateRangeColor() {
    if (!isFormula(this._currentContent()) || this.editionMode() === "inactive") {
      return;
    }
    const editionSheetId = this.sheetId();
    const XCs = this.getReferencedRanges().map(({ range }) =>
      this.model().getters.getRangeString(range, editionSheetId)
    );
    const colorsToKeep = {};
    for (const xc of XCs) {
      if (this.colorIndexByRange()[xc] !== undefined) {
        colorsToKeep[xc] = this.colorIndexByRange()[xc];
      }
    }
    const usedIndexes = new Set(Object.values(colorsToKeep));
    let currentIndex = 0;
    const nextIndex = () => {
      while (usedIndexes.has(currentIndex)) {
        currentIndex++;
      }
      usedIndexes.add(currentIndex);
      return currentIndex;
    };
    for (const xc of XCs) {
      const colorIndex = xc in colorsToKeep ? colorsToKeep[xc] : nextIndex();
      colorsToKeep[xc] = colorIndex;
    }
    this.colorIndexByRange.set(colorsToKeep);
  }

  /**
   * Highlight all ranges that can be found in the composer content.
   */
  get highlights(): Highlight[] {
    if (!isFormula(this.currentContent) || this.editionMode() === "inactive") {
      return [];
    }
    const editionSheetId = this.sheetId();
    const rangeColor = (rangeString: string) => {
      const colorIndex = this.colorIndexByRange()[rangeString];
      return colors[colorIndex % colors.length];
    };
    return this.getReferencedRanges().map(({ type, range }) => {
      const rangeString = this.model().getters.getRangeString(range, editionSheetId);
      const { numberOfRows, numberOfCols } = zoneToDimension(range.zone);
      const zone =
        numberOfRows * numberOfCols === 1
          ? this.model().getters.expandZone(range.sheetId, range.zone)
          : range.unboundedZone;
      return {
        range: this.model().getters.getRangeFromZone(range.sheetId, zone),
        color: rangeColor(rangeString),
        interactive: type === "named_range" ? false : true,
      };
    });
  }

  /**
   * Return ranges currently referenced in the composer
   */
  private getReferencedRanges(): TypedRange[] {
    const editionSheetId = this.sheetId();
    return this.currentTokens()
      .map((token) => {
        if (token.type === "REFERENCE") {
          const range = this.getFullySpreadRange(editionSheetId, token.value);
          return { type: "reference", range };
        } else if (token.type === "SYMBOL") {
          return {
            type: "named_range",
            range: this.model().getters.getNamedRange(token.value)?.range,
          };
        }
        return undefined;
      })
      .filter((r) => r?.range && !r.range.invalidSheetName && !r.range.invalidXc) as TypedRange[];
  }

  private getFullySpreadRange(sheetId: UID, xc: string): Range {
    if (!xc.endsWith("#")) {
      return this.model().getters.getRangeFromSheetXC(sheetId, xc);
    }
    const reference = xc.slice(0, -1);
    const range = this.model().getters.getRangeFromSheetXC(sheetId, reference);
    const spreadZone = this.model().getters.getSpreadZone({
      sheetId: range.sheetId,
      col: range.zone.left,
      row: range.zone.top,
    });
    if (spreadZone) {
      return this.model().getters.getRangeFromZone(range.sheetId, spreadZone);
    }
    return range;
  }

  private updateAutoCompleteProvider() {
    this.autoCompletePlugin.hide();
    void this.autoCompleteKeepLast.add(this.findAutocompleteProvider()).then((provider) => {
      if (provider) {
        this.autoCompletePlugin.useProvider(provider);
        this.model().trigger("update");
      }
    });
  }

  private async findAutocompleteProvider() {
    const content = this.currentContent;
    const tokenAtCursor = isFormula(content)
      ? this.tokenAtCursor
      : { type: "STRING", value: content };
    if (
      this.editionMode() === "inactive" ||
      !tokenAtCursor ||
      ["TRUE", "FALSE"].includes(tokenAtCursor.value.toUpperCase())
    ) {
      return;
    }
    const thisCtx = { composer: this, getters: this.model().getters };
    const providersDefinitions = this.getAutoCompleteProviders();
    const providers = providersDefinitions
      .sort((a, b) => (a.sequence ?? Infinity) - (b.sequence ?? Infinity))
      .map((provider) => ({
        ...provider,
        getProposals: provider.getProposals.bind(thisCtx, tokenAtCursor, content),
        selectProposal: provider.selectProposal.bind(thisCtx, tokenAtCursor),
      }));
    for (const provider of providers) {
      let proposals = await provider.getProposals();
      const exactMatch = proposals?.find(
        (p) => p.text.toUpperCase() === tokenAtCursor.value.toUpperCase()
      );
      // remove tokens that are likely to be other parts of the formula that slipped in the token if it's a string
      const searchTerm = tokenAtCursor.value.replace(/[ ,\(\)]/g, "");
      if (
        this._currentContent() === this.initialContent() &&
        provider.displayAllOnInitialContent &&
        proposals?.length
      ) {
        return {
          proposals,
          selectProposal: provider.selectProposal,
          autoSelectFirstProposal: provider.autoSelectFirstProposal ?? false,
          canBeToggled: provider.canBeToggled,
        };
      }
<<<<<<< 7239f720cd6520e774a4c2481973cf720d53ae22:src/components/composer/composer/abstract_composer_owl_plugin.ts
      if (
        exactMatch &&
        (this._currentContent() !== this.initialContent() || this.hasSelectedAProposal())
      ) {
||||||| b4b8f4e4359664d5d693d1e397983b8307684db4:src/components/composer/composer/abstract_composer_store.ts
      if (
        exactMatch &&
        (this._currentContent !== this.initialContent || this.hasSelectedAProposal)
      ) {
=======
      if (exactMatch && this.hasSelectedAProposal) {
>>>>>>> 9afaaaf4bed33012f3b5469cfb89b52e6e3ec117:src/components/composer/composer/abstract_composer_store.ts
        // this means the user has chosen a proposal
        return;
      }
      if (
        searchTerm &&
        proposals &&
        !["ARG_SEPARATOR", "LEFT_PAREN", "OPERATOR"].includes(tokenAtCursor.type)
      ) {
        const filteredProposals = fuzzyLookup(
          searchTerm,
          proposals,
          (p) => p.fuzzySearchKey || p.text
        );
        if (exactMatch && filteredProposals.length === 1) {
          return;
        }
        if (!exactMatch || filteredProposals.length) {
          proposals = filteredProposals;
        }
      }
      if (provider.maxDisplayedProposals) {
        proposals = proposals?.slice(0, provider.maxDisplayedProposals);
      }
      if (proposals?.length) {
        return {
          proposals,
          selectProposal: provider.selectProposal,
          autoSelectFirstProposal: provider.autoSelectFirstProposal ?? false,
          canBeToggled: provider.canBeToggled,
        };
      }
    }
    return;
  }

  hideHelp() {
    this.autoCompletePlugin.hide();
  }

  autoCompleteOrStop(direction: Direction, assistantForcedClosed: boolean = false) {
    if (this.editionMode() !== "inactive") {
      const provider = this.autoCompletePlugin.provider();
      const selectedIndex = this.autoCompletePlugin.selectedIndex();
      const suppressAutocomplete = assistantForcedClosed && this.canBeToggled;
      if (!suppressAutocomplete && provider && selectedIndex !== undefined) {
        const proposal = provider.proposals[selectedIndex];
        if (proposal) {
          this.insertAutoCompleteValue(proposal);
          return;
        }
      }
      this.stopEdition(direction);
    }
  }

  insertAutoCompleteValue(proposal: AutoCompleteProposal) {
    this.autoCompletePlugin.provider()?.selectProposal(proposal);
    this.hasSelectedAProposal.set(true);
  }

  selectAutoCompleteIndex(index: number) {
    this.autoCompletePlugin.selectIndex(clip(0, index, 10));
  }

  moveAutoCompleteSelection(direction: "previous" | "next") {
    this.autoCompletePlugin.moveSelection(direction);
  }

  /**
   * Function used to determine when composer selection can start.
   * Three conditions are necessary:
   * - the previous token is among ["ARG_SEPARATOR", "LEFT_PAREN", "OPERATOR"], and is not a postfix unary operator
   * - the next token is missing or is among ["ARG_SEPARATOR", "RIGHT_PAREN", "OPERATOR"]
   * - Previous and next tokens can be separated by spaces
   */
  private canStartComposerRangeSelection(): boolean {
    if (isFormula(this._currentContent())) {
      const tokenAtCursor = this.tokenAtCursor;
      if (!tokenAtCursor) {
        return false;
      }

      const tokenIdex = this.currentTokens()
        .map((token) => token.start)
        .indexOf(tokenAtCursor.start);

      let count = tokenIdex;
      let currentToken = tokenAtCursor;
      // check previous token
      while (
        !["ARG_SEPARATOR", "ARRAY_ROW_SEPARATOR", "LEFT_PAREN", "LEFT_BRACE", "OPERATOR"].includes(
          currentToken.type
        ) ||
        POSTFIX_UNARY_OPERATORS.includes(currentToken.value)
      ) {
        if (currentToken.type !== "SPACE" || count < 1) {
          return false;
        }
        count--;
        currentToken = this.currentTokens()[count];
      }

      count = tokenIdex + 1;
      currentToken = this.currentTokens()[count];
      // check next token
      while (
        currentToken &&
        ![
          "ARG_SEPARATOR",
          "ARRAY_ROW_SEPARATOR",
          "RIGHT_PAREN",
          "RIGHT_BRACE",
          "OPERATOR",
        ].includes(currentToken.type)
      ) {
        if (currentToken.type !== "SPACE") {
          return false;
        }
        count++;
        currentToken = this.currentTokens()[count];
      }
      return true;
    }
    return false;
  }

  private getMissingSymbols(tokens: EnrichedToken[]): (")" | "}")[] {
    const stack: (")" | "}")[] = [];
    for (const symb of tokens) {
      switch (symb.type) {
        case "LEFT_PAREN":
          stack.push(")");
          break;
        case "LEFT_BRACE":
          stack.push("}");
          break;
        case "RIGHT_PAREN":
        case "RIGHT_BRACE":
          if (stack.length > 0 && stack.at(-1) === symb.value) {
            stack.pop();
          }
          break;
      }
    }
    stack.reverse();
    return stack;
  }
}
