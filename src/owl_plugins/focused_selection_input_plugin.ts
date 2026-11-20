import { Plugin, signal } from "@odoo/owl";
import type { SelectionInputPlugin } from "../components/selection_input/selection_input_plugin";

export class FocusedSelectionInputPlugin extends Plugin {
  public focusedInstance = signal<SelectionInputPlugin | null>(null);

  focus(instance: SelectionInputPlugin) {
    this.focusedInstance.set(instance);
  }

  unfocus(instance: SelectionInputPlugin) {
    if (this.focusedInstance() && this.focusedInstance() === instance) {
      this.focusedInstance.set(null);
    }
  }
}
