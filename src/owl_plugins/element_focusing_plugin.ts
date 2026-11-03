import { OwlPluginWithModel } from "./owl_plugin_with_model";

export class ElementFocusingPlugin extends OwlPluginWithModel {
  private targets: Record<string, Function> = {};

  register(key: string, callBack: Function) {
    if (this.targets[key]) {
      throw new Error("Invalid key : '${key' is already registered");
    }
    this.targets[key] = callBack;
  }

  unregister(key: string) {
    if (this.targets[key]) {
      delete this.targets[key];
    } else {
      throw new Error("Invalid key : '${key}' is not registered");
    }
  }

  focus(key: string): boolean {
    const callBack = this.targets[key];
    if (!callBack) {
      return false;
    }
    callBack();
    return true;
  }
}
