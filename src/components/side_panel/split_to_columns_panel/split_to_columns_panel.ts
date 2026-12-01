import { onMounted, useProps } from "@odoo/owl";
import { NEWLINE } from "../../../constants";
import { usePluginButTheCorrectVersion } from "../../../helpers/owl3_helpers";
import { useLayoutEffect } from "../../../owl3_compatibility_layer";
import { useStore } from "../../../store_engine/store_hooks";
import { _t } from "../../../translation";
import { CommandResult } from "../../../types/commands";
import { ValueAndLabel } from "../../../types/misc";
import { OSComponent } from "../../os_component";
import { types } from "../../props_validation";
import { Select } from "../../select/select";
import { SplitToColumnsTerms } from "../../translations_terms";
import { ValidationMessages } from "../../validation_messages/validation_messages";
import { Checkbox } from "../components/checkbox/checkbox";
import { Section } from "../components/section/section";
import { ComposerFocusStore } from "./../../composer/composer_focus_store";
import { SplitToColumnsPlugin, SplitToColumnsSeparatorValue } from "./split_to_columns_owl_plugin";

const SEPARATORS: ValueAndLabel[] = [
  { label: _t("Detect automatically"), value: "auto" },
  { label: _t("Custom separator"), value: "custom" },
  { label: _t("Space"), value: " " },
  { label: _t("Comma"), value: "," },
  { label: _t("Semicolon"), value: ";" },
  { label: _t("Line Break"), value: NEWLINE },
];

export class SplitIntoColumnsPanel extends OSComponent {
  static template = "o-spreadsheet-SplitIntoColumnsPanel";
  static components = { ValidationMessages, Section, Checkbox, Select };

  protected props = useProps({
    onCloseSidePanel: types.function(),
  });

  splitToColumnPlugin = usePluginButTheCorrectVersion(SplitToColumnsPlugin);

  setup() {
    const composerFocusStore = useStore(ComposerFocusStore);
    // The feature makes no sense if we are editing a cell, because then the selection isn't active
    // Stop the edition when the panel is mounted, and close the panel if the user start editing a cell
    useLayoutEffect(
      (editionMode) => {
        if (editionMode !== "inactive") {
          this.props.onCloseSidePanel();
        }
      },
      () => [composerFocusStore.focusMode]
    );

    onMounted(() => {
      composerFocusStore.activeComposer.stopEdition();
    });
  }

  onSeparatorChange(value: SplitToColumnsSeparatorValue) {
    this.splitToColumnPlugin.setSeparatorValue(value);
  }

  updateCustomSeparator(ev: InputEvent) {
    if (!ev.target) {
      return;
    }
    this.splitToColumnPlugin.setCustomSeparator((ev.target as HTMLInputElement).value);
  }

  updateAddNewColumnsCheckbox(addNewColumns: boolean) {
    this.splitToColumnPlugin.setShouldAddNewColumns(addNewColumns);
  }

  confirm() {
    const result = this.splitToColumnPlugin.splitIntoColumns();

    if (result.isSuccessful) {
      this.props.onCloseSidePanel();
    }
  }

  get errorMessages(): string[] {
    const cancelledReasons = this.splitToColumnPlugin.canSplitIntoColumns({ force: true }).reasons;

    const errors = new Set<string>();

    for (const reason of cancelledReasons) {
      switch (reason) {
        case CommandResult.SplitWillOverwriteContent:
        case CommandResult.EmptySplitSeparator:
          break;
        default:
          errors.add(SplitToColumnsTerms.Errors[reason] || SplitToColumnsTerms.Errors.Unexpected);
      }
    }
    return Array.from(errors);
  }

  get warningMessages(): string[] {
    const warnings: string[] = [];
    const cancelledReasons = this.splitToColumnPlugin.canSplitIntoColumns({ force: false }).reasons;

    if (cancelledReasons.includes(CommandResult.SplitWillOverwriteContent)) {
      warnings.push(SplitToColumnsTerms.Errors[CommandResult.SplitWillOverwriteContent]);
    }

    return warnings;
  }

  get separators(): ValueAndLabel[] {
    return SEPARATORS;
  }

  get isConfirmDisabled(): boolean {
    return !this.splitToColumnPlugin.separatorString || this.errorMessages.length > 0;
  }
}
