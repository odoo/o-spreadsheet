import { Plugin, PluginConstructor, PluginInstance, Scope, usePlugin } from "@odoo/owl";

export class SpreadsheetScopePlugin extends Plugin {
  private scope?: Scope = undefined;

  registerScope(scope: Scope) {
    this.scope = scope;
  }

  getPlugin<T extends PluginConstructor>(pluginType: T): PluginInstance<T> | undefined {
    if (!this.scope) {
      throw new Error("Scope is not registered");
    }
    return this.scope.run(() => usePlugin(pluginType));
  }
}
