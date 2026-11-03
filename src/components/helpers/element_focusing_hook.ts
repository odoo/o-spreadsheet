import { onMounted, onWillUnmount, usePlugin } from "@odoo/owl";
import { ElementFocusingPlugin } from "../../owl_plugins/element_focusing_plugin";

interface elementFocusingArgs {
  elementId: string;
  onFocus: Function;
}

export function useElementFocusing({ elementId, onFocus }: elementFocusingArgs) {
  const elementFocusingPlugin = usePlugin(ElementFocusingPlugin);
  onMounted(() => {
    elementFocusingPlugin.register(elementId, onFocus);
  });
  onWillUnmount(() => {
    elementFocusingPlugin.unregister(elementId);
  });
}
