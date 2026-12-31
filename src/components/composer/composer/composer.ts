import {
  onMounted,
  onWillUnmount,
  proxy,
  signal,
  useOnChange,
  usePlugin,
  useProps,
} from "@odoo/owl";
import { NEWLINE, SCROLLBAR_WIDTH } from "../../../constants";
import { setColorAlpha } from "../../../helpers/color";
import { debounce, deepEquals, isFormula } from "../../../helpers/misc";
import { OSComponent } from "../../os_component";

import { DEFAULT_TOKEN_COLOR } from "../../../constants";
import { EnrichedToken } from "../../../formulas/composer_tokenizer";
import { argTargeting } from "../../../functions/arguments";
import { functionRegistry } from "../../../functions/function_registry";
import { useEffectAfterPatch } from "../../../helpers/owl3_helpers";
import { ElementFocusingPlugin } from "../../../owl_plugins/element_focusing_plugin";
import { SpreadsheetRectPlugin } from "../../../owl_plugins/spreadsheet_rect_plugin";
import { AutoCompleteProposal } from "../../../registries/auto_completes/auto_complete_registry";
import { FunctionDescription } from "../../../types/functions";
import { CSSProperties, Color, Direction } from "../../../types/misc";
import { Rect } from "../../../types/rendering";
import { cssPropertiesToCss } from "../../helpers/css";
import {
  isIOS,
  isMobileOS,
  isZoomWheelEvent,
  keyboardEventToShortcutString,
} from "../../helpers/dom_helpers";
import { useElementFocusing } from "../../helpers/element_focusing_hook";
import { updateSelectionWithArrowKeys } from "../../helpers/selection_helpers";
import { types } from "../../props_validation";
import { TextValueProvider } from "../autocomplete_dropdown/autocomplete_dropdown";
import { ContentEditableHelper } from "../content_editable_helper";
import { FunctionDescriptionProvider } from "../formula_assistant/formula_assistant";
import { SpeechBubble } from "../speech_bubble/speech_bubble";
import { AbstractComposerPlugin, ComposerSelection } from "./abstract_composer_owl_plugin";

const functions = functionRegistry.content;

const ASSISTANT_WIDTH = 300;
const CLOSE_ICON_RADIUS = 9;

const selectionIndicatorClass = "selector-flag";
const highlightParenthesisClass = "highlight-parenthesis-flag";
const highlightClass = "highlight-flag";

export type HtmlContent = {
  value: string;
  onHover?: (rect: Rect) => void;
  onStopHover?: () => void;
  color?: Color;
  backgroundColor?: Color;
  classes?: string[];
};

interface ComposerState {
  positionStart: number;
  positionEnd: number;
  hoveredRect: Rect | undefined;
}

interface FunctionDescriptionState {
  showDescription: boolean;
  functionDescription: FunctionDescription;
  argsToFocus: number[];
  repeatingArgGroupIndex: number | undefined;
}

export class Composer extends OSComponent {
  static template = "o-spreadsheet-Composer";
  static components = { TextValueProvider, FunctionDescriptionProvider, SpeechBubble };

  protected props = useProps({
    focus: types.ComposerFocusType(),
    inputStyle: types.string().optional(""),
    rect: types.Rect().optional(),
    delimitation: types.DOMDimension().optional(),
    onComposerCellFocused: types.function<(content: string) => void>().optional(),
    onComposerContentFocused: types.function<(selection: ComposerSelection) => void>(),
    isDefaultFocus: types.boolean().optional(false),
    onInputContextMenu: types.function<(event: MouseEvent) => void>().optional(),
    placeholder: types.string().optional(),
    inputMode: types.string().optional("text"),
    showAssistant: types.boolean().optional(true),
  });

  private elementFocusingPlugin = usePlugin(ElementFocusingPlugin);

  composerRef = signal.ref();
  containerRef = signal.ref();

  contentHelper: ContentEditableHelper = new ContentEditableHelper(
    this.composerRef() as unknown as HTMLElement
  );

  composerState: ComposerState = proxy({
    positionStart: 0,
    positionEnd: 0,
    hoveredRect: undefined,
  });

  functionDescriptionState: FunctionDescriptionState = proxy({
    showDescription: false,
    functionDescription: {} as FunctionDescription,
    argsToFocus: [],
    repeatingArgGroupIndex: 0,
  });
  assistant = proxy({
    forcedClosed: false,
  });
  private compositionActive: boolean = false;
  private spreadsheetRectPlugin = usePlugin(SpreadsheetRectPlugin);
  private lastHoveredTokenIndex: number | undefined = undefined;
  composerPlugin = usePlugin(AbstractComposerPlugin);

  private debouncedHover = debounce(
    (tokenIndex: number | undefined, composerContent: string, hoveredRect?: Rect) => {
      const selection = this.contentHelper.getCurrentSelection();
      // If the composer content changed since the hover event was triggered, the tokenIndex might not be valid
      const currentContent = this.composerPlugin.currentContent;
      if (selection.start !== selection.end || currentContent !== composerContent) {
        return;
      }
      const currentHoveredContext = this.composerPlugin.hoveredTokens();
      this.composerPlugin.hoverToken(tokenIndex);
      if (!deepEquals(currentHoveredContext, this.composerPlugin.hoveredTokens())) {
        this.composerState.hoveredRect = hoveredRect;
      }
    },
    120
  );

  get assistantStyleProperties(): CSSProperties {
    const composerEl = this.composerRef();
    const composerRect = composerEl!.getBoundingClientRect();
    const assistantStyle: CSSProperties = {};

    const minWidth = Math.min(this.props.rect?.width || Infinity, ASSISTANT_WIDTH);
    assistantStyle["min-width"] = `${minWidth}px`;
    const proposals = this.composerPlugin.autoCompleteProposals;
    const proposalsHaveDescription = proposals?.some((proposal) => proposal.description);
    if (this.functionDescriptionState.showDescription || proposalsHaveDescription) {
      assistantStyle.width = `${ASSISTANT_WIDTH}px`;
    }

    if (this.props.delimitation && this.props.rect) {
      const { x: cellX, y: cellY, height: cellHeight } = this.props.rect;
      const remainingHeight = this.props.delimitation.height - (cellY + cellHeight);
      assistantStyle["max-height"] = `${remainingHeight}px`;
      if (cellY > remainingHeight) {
        const availableSpaceAbove = cellY;
        assistantStyle["max-height"] = `${availableSpaceAbove - CLOSE_ICON_RADIUS}px`;
        // render top
        // We compensate 2 px of margin on the assistant style + 1px for design reasons
        assistantStyle.top = `-3px`;
        assistantStyle.transform = `translate(0, -100%)`;
      }
      if (cellX + ASSISTANT_WIDTH > this.props.delimitation.width) {
        // render left
        assistantStyle.right = `0px`;
      }
    } else {
      const spreadsheetRect = this.spreadsheetRectPlugin.rect();
      assistantStyle["max-height"] = `${spreadsheetRect.height - composerRect.bottom - 1}px`; // -1: margin
      if (
        composerRect.left + ASSISTANT_WIDTH + SCROLLBAR_WIDTH + CLOSE_ICON_RADIUS >
        spreadsheetRect.width
      ) {
        assistantStyle.right = `${CLOSE_ICON_RADIUS}px`;
      }
    }
    return assistantStyle;
  }

  get assistantStyle() {
    const allProperties = this.assistantStyleProperties;
    return cssPropertiesToCss({
      "max-height": allProperties["max-height"],
      width: allProperties["width"],
      "min-width": allProperties["min-width"],
    });
  }

  get assistantContainerStyle() {
    const allProperties = this.assistantStyleProperties;
    return cssPropertiesToCss({
      top: allProperties["top"],
      right: allProperties["right"],
      transform: allProperties["transform"],
    });
  }

  // we can't allow input events to be triggered while we remove and add back the content of the composer in processContent
  shouldProcessInputEvents: boolean = false;
  tokens: EnrichedToken[] = [];

  keyMapping: { [key: string]: Function } = {
    Enter: (ev: KeyboardEvent) => this.processEnterKey(ev, "down"),
    "Shift+Enter": (ev: KeyboardEvent) => this.processEnterKey(ev, "up"),
    "Alt+Enter": this.processNewLineEvent,
    "Ctrl+Enter": this.processNewLineEvent,
    Escape: this.processEscapeKey,
    F2: (ev: KeyboardEvent) => this.toggleEditionMode(ev),
    F4: (ev: KeyboardEvent) => this.processF4Key(ev),
    Tab: (ev: KeyboardEvent) => this.processTabKey(ev, "right"),
    "Shift+Tab": (ev: KeyboardEvent) => this.processTabKey(ev, "left"),
  };

  keyCodeMapping: { [keyCode: string]: Function } = {
    NumpadDecimal: this.processNumpadDecimal,
  };

  setup() {
    if (this.props.isDefaultFocus) {
      useElementFocusing({
        elementId: "composer",
        onFocus: () => {
          this.composerRef()?.focus();
        },
      });
    }
    onMounted(() => {
      const el = this.composerRef();
      if (!el) {
        return;
      }
      this.contentHelper.updateEl(el);
    });
    onWillUnmount(() => {
      this.debouncedHover.stopDebounce();
    });
    useEffectAfterPatch(() => {
      const el = this.composerRef();
      if (!el) {
        return;
      }
      this.processContent();
      if (
        document.activeElement === this.contentHelper.el &&
        this.composerPlugin.editionMode() === "inactive" &&
        !this.props.isDefaultFocus
      ) {
        this.elementFocusingPlugin.focus("composer");
      }
    });

    useOnChange(
      () => [this.composerPlugin.editionMode() !== "inactive", this.composerRef()],
      () => {
        const el = this.composerRef();
        if (!el) {
          return;
        }
        this.processTokenAtCursor();
      }
    );

    useEffectAfterPatch(() => {
      const el = this.composerRef();
      if (!el) {
        return;
      }
      this.composerPlugin.composerSelection; // register to the composer selection signals
      this.contentHelper.scrollSelectionIntoView();
    });
  }

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  private processArrowKeys(ev: KeyboardEvent) {
    const tokenAtCursor = this.composerPlugin.tokenAtCursor;
    if (
      (this.composerPlugin.isSelectingRange || this.composerPlugin.editionMode() === "inactive") &&
      !(
        ["ArrowUp", "ArrowDown"].includes(ev.key) &&
        this.composerPlugin.isAutoCompleteDisplayed &&
        tokenAtCursor?.type !== "REFERENCE"
      )
    ) {
      this.functionDescriptionState.showDescription = false;
      this.composerPlugin.hideHelp();
      // Prevent the default content editable behavior which moves the cursor
      ev.preventDefault();
      ev.stopPropagation();
      updateSelectionWithArrowKeys(ev, this.model().selection);
      return;
    }
    const content = this.composerPlugin.currentContent;
    if (
      this.props.focus === "cellFocus" &&
      !this.composerPlugin.isAutoCompleteDisplayed &&
      !isFormula(content)
    ) {
      this.composerPlugin.stopEdition();
      return;
    }
    // All arrow keys are processed: up and down should move autocomplete, left
    // and right should move the cursor.
    ev.stopPropagation();
    this.handleArrowKeysForAutocomplete(ev);
  }

  private handleArrowKeysForAutocomplete(ev: KeyboardEvent) {
    // only for arrow up and down
    if (["ArrowUp", "ArrowDown"].includes(ev.key) && this.composerPlugin.isAutoCompleteDisplayed) {
      ev.preventDefault();
      this.composerPlugin.moveAutoCompleteSelection(ev.key === "ArrowDown" ? "next" : "previous");
    }
  }

  private processTabKey(ev: KeyboardEvent, direction: Direction) {
    ev.preventDefault();
    ev.stopPropagation();
    this.composerPlugin.autoCompleteOrStop(direction, this.assistant.forcedClosed);
  }

  private processEnterKey(ev: KeyboardEvent, direction: Direction) {
    ev.preventDefault();
    ev.stopPropagation();
    this.composerPlugin.autoCompleteOrStop(direction, this.assistant.forcedClosed);
  }

  private processNewLineEvent(ev: KeyboardEvent) {
    ev.preventDefault();
    ev.stopPropagation();
    const content = this.contentHelper.getText();
    const selection = this.contentHelper.getCurrentSelection();
    const start = Math.min(selection.start, selection.end);
    const end = Math.max(selection.start, selection.end);

    this.composerPlugin.stopComposerRangeSelection();
    this.composerPlugin.setCurrentContent(content.slice(0, start) + NEWLINE + content.slice(end), {
      start: start + 1,
      end: start + 1,
    });
    this.processContent();
  }

  private processEscapeKey(ev) {
    this.composerPlugin.cancelEdition();
    ev.stopPropagation();
    ev.preventDefault();
  }

  private processF4Key(ev: KeyboardEvent) {
    ev.stopPropagation();
    this.composerPlugin.cycleReferences();
    this.processContent();
  }

  private toggleEditionMode(ev: KeyboardEvent) {
    ev.stopPropagation();
    this.composerPlugin.toggleEditionMode();
    this.processContent();
  }

  private processNumpadDecimal(ev: KeyboardEvent) {
    ev.stopPropagation();
    ev.preventDefault();
    const locale = this.model().getters.getLocale();
    const selection = this.contentHelper.getCurrentSelection();
    const currentContent = this.composerPlugin.currentContent;
    const content =
      currentContent.slice(0, selection.start) +
      locale.decimalSeparator +
      currentContent.slice(selection.end);

    // Update composer even by hand rather than dispatching an InputEvent because untrusted inputs
    // events aren't handled natively by contentEditable
    this.composerPlugin.setCurrentContent(content, {
      start: selection.start + 1,
      end: selection.start + 1,
    });

    // We need to do the process content here in case there is no render between the keyDown and the
    // keyUp event
    this.processContent();
  }

  onCompositionStart() {
    this.compositionActive = true;
  }
  onCompositionEnd() {
    this.compositionActive = false;
  }

  onKeydown(ev: KeyboardEvent) {
    if (this.composerPlugin.editionMode() === "inactive") {
      return;
    }
    if (ev.key.startsWith("Arrow")) {
      this.processArrowKeys(ev);
      return;
    }
    const handler =
      this.keyMapping[keyboardEventToShortcutString(ev)] ||
      this.keyCodeMapping[keyboardEventToShortcutString(ev, "code")];
    if (handler) {
      handler.call(this, ev);
    } else {
      ev.stopPropagation();
    }
  }

  onPaste(ev: ClipboardEvent) {
    if (this.composerPlugin.editionMode() !== "inactive") {
      // let the browser clipboard work
      ev.stopPropagation();
    } else {
      // the user meant to paste in the sheet, not open the composer with the pasted content
      // While we're not editing, we still have the focus and should therefore prevent
      // the native "paste" to occur.
      ev.preventDefault();
    }
  }

  /*
   * Triggered automatically by the content-editable between the keydown and key up
   * */
  onInput(ev: InputEvent) {
    if (!this.shouldProcessInputEvents) {
      return;
    }
    ev.stopPropagation();
    let content: string;
    if (this.composerPlugin.editionMode() === "inactive") {
      content = ev.data || "";
    } else {
      content = this.contentHelper.getText();
    }
    if (this.props.focus === "inactive") {
      return this.props.onComposerCellFocused?.(content);
    }

    const selection = this.contentHelper.getCurrentSelection();
    this.composerPlugin.stopComposerRangeSelection();
    this.composerPlugin.setCurrentContent(content, selection);
    this.processTokenAtCursor();
  }

  onKeyup(ev: KeyboardEvent) {
    if (this.contentHelper.el === document.activeElement) {
      if (
        this.composerPlugin.isAutoCompleteDisplayed &&
        ["ArrowUp", "ArrowDown"].includes(ev.key)
      ) {
        return;
      }

      if (this.composerPlugin.isSelectingRange && ev.key?.startsWith("Arrow")) {
        return;
      }

      const { start: oldStart, end: oldEnd } = this.composerPlugin.composerSelection;
      const { start, end } = this.contentHelper.getCurrentSelection();

      if (start !== oldStart || end !== oldEnd) {
        this.composerPlugin.changeComposerCursorSelection(start, end);
      }

      this.processTokenAtCursor();
    }
  }

  onBlur(ev: FocusEvent) {
    if (this.composerPlugin.editionMode() === "inactive") {
      return;
    }
    const target = ev.relatedTarget;
    if (!target || !(target instanceof HTMLElement)) {
      this.composerPlugin.stopEdition();
      return;
    }

    if (this.containerRef()?.contains(ev.relatedTarget as Node)) {
      return;
    }

    if (target.attributes.getNamedItem("composerFocusableElement")) {
      this.contentHelper.el.focus();
      return;
    }
    if (target.classList.contains("o-composer")) {
      return;
    }
    this.composerPlugin.stopEdition();
  }

  /**
   * This is required to ensure the content helper selection is
   * properly updated on "onclick" events. Depending on the browser,
   * the callback onClick from the composer will be executed before
   * the selection was updated in the dom, which means we capture an
   * wrong selection which is then forced upon the content helper on
   * processContent.
   */
  onMousedown(ev: MouseEvent) {
    if (ev.button > 0) {
      // not main button, probably a context menu
      return;
    }

    if (isMobileOS() && !isIOS()) {
      return;
    }
    this.debouncedHover.stopDebounce();
    this.contentHelper.removeSelection();
  }

  onMouseup() {
    if (this.model().getters.isReadonly()) {
      return;
    }
    const selection = this.contentHelper.getCurrentSelection();
    if (selection.start !== selection.end) {
      this.composerPlugin.hoverToken(undefined);
    }
  }

  onClick() {
    if (this.model().getters.isReadonly()) {
      return;
    }
    const newSelection = this.contentHelper.getCurrentSelection();
    const isCurrentlyInactive = this.composerPlugin.editionMode() === "inactive";
    this.props.onComposerContentFocused(newSelection);
    if (!isCurrentlyInactive) {
      this.composerPlugin.changeComposerCursorSelection(newSelection.start, newSelection.end);
    }
    this.processTokenAtCursor();
  }

  onDblClick() {
    if (this.model().getters.isReadonly()) {
      return;
    }
    const composerContent = this.composerPlugin.currentContent;
    const isValidFormula = isFormula(composerContent);

    if (isValidFormula) {
      const tokens = this.composerPlugin.currentTokens();
      const currentSelection = this.contentHelper.getCurrentSelection();
      if (currentSelection.start === currentSelection.end) {
        return;
      }

      const currentSelectedText = composerContent.substring(
        currentSelection.start,
        currentSelection.end
      );
      const token = tokens.filter(
        (token) =>
          token.value.includes(currentSelectedText) &&
          token.start <= currentSelection.start &&
          token.end >= currentSelection.end
      )[0];
      if (!token) {
        return;
      }
      if (token.type === "REFERENCE") {
        this.composerPlugin.changeComposerCursorSelection(token.start, token.end);
      }
    }
  }

  onContextMenu(ev: MouseEvent) {
    if (this.composerPlugin.editionMode() === "inactive") {
      this.props.onInputContextMenu?.(ev);
    }
  }

  closeAssistant() {
    if (!this.composerPlugin.canBeToggled) {
      return;
    }
    this.assistant.forcedClosed = true;
  }

  openAssistant() {
    if (!this.composerPlugin.canBeToggled) {
      return;
    }
    this.assistant.forcedClosed = false;
  }

  onWheel(event: WheelEvent) {
    if (isZoomWheelEvent(event)) {
      return;
    }
    // detect if scrollbar is available
    const composerEl = this.composerRef();
    if (composerEl && composerEl.scrollHeight > composerEl.clientHeight) {
      event.stopPropagation();
    }
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  private processContent() {
    if (this.compositionActive) {
      return;
    }
    this.shouldProcessInputEvents = false;
    if (this.props.focus !== "inactive" && document.activeElement !== this.contentHelper.el) {
      this.contentHelper.el.focus();
    }
    const content = this.getContentLines();
    this.contentHelper.setText(content);

    if (content.length !== 0 && content.length[0] !== 0) {
      if (this.props.focus !== "inactive") {
        // Put the cursor back where it was before the rendering
        const { start, end } = this.composerPlugin.composerSelection;
        this.contentHelper.selectRange(start, end);
      }
    }

    this.shouldProcessInputEvents = true;
  }

  /**
   * Get the HTML content corresponding to the current composer token, divided by lines.
   */
  private getContentLines(): HtmlContent[][] {
    const value = this.composerPlugin.currentContent;
    const isValidFormula = isFormula(value);

    if (value === "") {
      return [];
    } else if (isValidFormula && this.props.focus !== "inactive") {
      return this.splitHtmlContentIntoLines(this.getHtmlContentFromTokens());
    }
    return this.splitHtmlContentIntoLines([{ value, classes: [] }]);
  }

  private getHtmlContentFromTokens(): HtmlContent[] {
    const tokens = this.composerPlugin.currentTokens();
    const hoveredTokens = new Set(this.composerPlugin.hoveredTokens());
    const blurredTokens = this.composerPlugin.blurredTokens();
    const linkedParenthesisTokens = this.composerPlugin.linkedParenthesisTokens();
    const tokenColors = this.composerPlugin.tokenColors();
    const result: HtmlContent[] = [];
    const { end, start } = this.composerPlugin.composerSelection;
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      let color = tokenColors.get(token) || DEFAULT_TOKEN_COLOR;
      if (blurredTokens.has(token)) {
        color = setColorAlpha(color, 0.5);
      }
      const classes: string[] = [];
      if (
        token.type === "REFERENCE" &&
        this.composerPlugin.tokenAtCursor === token &&
        this.composerPlugin.editionMode() === "selecting"
      ) {
        classes.push("text-decoration-underline");
      }

      if (end === start && linkedParenthesisTokens.has(token)) {
        classes.push(highlightParenthesisClass);
      }

      if (hoveredTokens.has(token)) {
        classes.push(highlightClass);
      }

      if (this.composerPlugin.showSelectionIndicator && end === start && end === token.end) {
        classes.push(selectionIndicatorClass);
      }

      result.push({
        value: token.value,
        color,
        classes,
        onHover: (rect) => this.onTokenHover(index, rect),
        onStopHover: () => this.onTokenHover(undefined),
      });
    }

    return result;
  }

  private onTokenHover(tokenIndex: number | undefined, hoveredRect?: Rect) {
    // We want to debounce the hover event to avoid flickering, but we also don't want to keep delaying the debounce timer
    // if the user keeps moving its mouse over the same token.
    if (this.lastHoveredTokenIndex !== tokenIndex) {
      this.lastHoveredTokenIndex = tokenIndex;
      const composerContent = this.composerPlugin.currentContent;
      this.debouncedHover(tokenIndex, composerContent, hoveredRect);
    }
  }

  /**
   * Split an array of HTMLContents into lines. Each NEWLINE character encountered will create a new
   * line. Contents can be split into multiple parts if they contain multiple NEWLINE characters.
   */
  private splitHtmlContentIntoLines(contents: HtmlContent[]): HtmlContent[][] {
    const contentSplitInLines: HtmlContent[][] = [];
    let currentLine: HtmlContent[] = [];

    for (const content of contents) {
      if (content.value.includes(NEWLINE)) {
        const lines = content.value.split(NEWLINE);
        const lastLine = lines.pop()!;
        for (const line of lines) {
          currentLine.push({ color: content.color, value: line }); // don't copy class, only last line should keep it
          contentSplitInLines.push(currentLine);
          currentLine = [];
        }
        currentLine.push({ ...content, value: lastLine });
      } else {
        currentLine.push(content);
      }
    }
    if (currentLine.length) {
      contentSplitInLines.push(currentLine);
    }

    // Remove useless empty contents
    const filteredLines: HtmlContent[][] = [];
    for (const line of contentSplitInLines) {
      if (line.every(this.isContentEmpty)) {
        filteredLines.push([line[0]]);
      } else {
        filteredLines.push(line.filter((content) => !this.isContentEmpty(content)));
      }
    }

    return filteredLines;
  }

  private isContentEmpty(content: HtmlContent): boolean {
    return !(content.value || content.classes?.length);
  }

  /**
   * Compute the state of the composer from the tokenAtCursor.
   * If the token is a function or symbol (that isn't a cell/range reference) we have to initialize
   * the autocomplete engine otherwise we initialize the formula assistant.
   */
  private processTokenAtCursor(): void {
    const composerPlugin = this.composerPlugin;
    this.functionDescriptionState.showDescription = false;
    const token = this.composerPlugin.tokenAtCursor;

    if (isFormula(composerPlugin.currentContent) && token && token.type !== "SYMBOL") {
      const tokenContext = token.functionContext;
      const parentFunction = tokenContext?.parent.toUpperCase();
      if (
        tokenContext &&
        parentFunction &&
        parentFunction in functions &&
        token.type !== "UNKNOWN"
      ) {
        // initialize Formula Assistant
        const description = functions[parentFunction];
        const argPosition = tokenContext.argPosition;
        const nbrArgSupplied = tokenContext.args.length;

        this.functionDescriptionState.functionDescription = description;
        const isParenthesisClosed = this.composerPlugin
          .currentTokens()
          .some((t) => t.type === "RIGHT_PAREN" && t.parenthesesCode === token.parenthesesCode);

        this.functionDescriptionState.argsToFocus = this.getArgsToFocus(
          isParenthesisClosed,
          description,
          nbrArgSupplied,
          argPosition
        );

        this.functionDescriptionState.showDescription = true;
        this.functionDescriptionState.repeatingArgGroupIndex = this.getRepeatingArgGroupIndex(
          description,
          nbrArgSupplied,
          argPosition
        );
      }
    }
  }

  private getRepeatingArgGroupIndex(
    description: FunctionDescription,
    nbrArgSupplied: number,
    argPosition: number
  ): number | undefined {
    const { minArgRequired, maxArgPossible, nbrArgRepeating } = description;

    if (!nbrArgRepeating) {
      return undefined;
    }

    const groupsOfOptionalRepeatingValues = nbrArgRepeating
      ? Math.ceil((nbrArgSupplied - minArgRequired) / nbrArgRepeating)
      : 0;

    const nbrArgSuppliedRoundedToGroupOfRepeating =
      groupsOfOptionalRepeatingValues * nbrArgRepeating + minArgRequired;
    return (
      argTargeting(
        description,
        Math.max(Math.min(maxArgPossible, nbrArgSuppliedRoundedToGroupOfRepeating), minArgRequired)
      )[argPosition].repeatingGroupIndex ?? 0
    );
  }

  /**
   * Compute the arguments to focus depending on the current value position.
   *
   * Normally, 'argTargeting' is used to compute the argument to focus, but in the composer,
   * we don't yet know how many arguments the user will supply.
   *
   * This function computes all the possible arguments to focus for different numbers of arguments supplied.
   */
  private getArgsToFocus(
    isParenthesisClosed: boolean,
    description: FunctionDescription,
    nbrArgSupplied: number,
    argPosition: number
  ): number[] {
    const { nbrArgRepeating, minArgRequired, nbrOptionalNonRepeatingArgs, maxArgPossible } =
      description;

    // When the parenthesis is closed, we consider the user is done with the function,
    // so we know exactly the number of arguments supplied.
    if (isParenthesisClosed) {
      const focusedArg = argTargeting(
        description,
        Math.max(Math.min(maxArgPossible, nbrArgSupplied), minArgRequired)
      )[argPosition]?.index;
      return focusedArg !== undefined ? [focusedArg] : [];
    }

    // Otherwise, the user is still typing the formula, so we don't know yet how many arguments the user will supply.
    // Consequently, we need to compute for all possible numbers of arguments supplied.
    const minArgsNumberPossibility = Math.max(nbrArgSupplied, minArgRequired);
    const maxArgsNumberPossibility = nbrArgRepeating
      ? minArgRequired +
        Math.ceil((minArgsNumberPossibility - minArgRequired) / nbrArgRepeating) * nbrArgRepeating +
        nbrOptionalNonRepeatingArgs
      : maxArgPossible;

    const argsToFocus: number[] = [];
    for (let i = minArgsNumberPossibility; i <= maxArgsNumberPossibility; i++) {
      const focusedArg = argTargeting(description, i)[argPosition]?.index;
      if (focusedArg !== undefined) {
        argsToFocus.push(focusedArg);
      }
    }

    return [...new Set(argsToFocus)];
  }

  autoComplete(proposal: AutoCompleteProposal) {
    if (!proposal?.text || (this.assistant.forcedClosed && this.composerPlugin.canBeToggled)) {
      return;
    }
    this.composerPlugin.insertAutoCompleteValue(proposal);
    this.processTokenAtCursor();
  }

  get displaySpeechBubble(): boolean {
    return !!(
      this.props.focus !== "inactive" &&
      this.composerState.hoveredRect &&
      this.composerPlugin.hoveredContentEvaluation()
    );
  }
}
