import { onMounted, onWillUnmount, usePlugin } from "@odoo/owl";
import { ElementFocusingPlugin } from "../../owl_plugins/element_focusing_plugin";

export function useElementFocusing(key: string, callBack: Function) {
  const elementFocusingPlugin = usePlugin(ElementFocusingPlugin);
  onMounted(() => {
    elementFocusingPlugin.register(key, callBack);
  });
  onWillUnmount(() => {
    elementFocusingPlugin.unregister(key);
  });
}
