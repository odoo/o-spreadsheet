import { PluginConstructor, PluginInstance, Scope, Signal, useScope } from "@odoo/owl";
import { usePluginButTheCorrectVersion } from "../helpers/owl3_helpers";
import { Model } from "../model";
import { Component, useEnv } from "../owl3_compatibility_layer";
import { ModelPlugin } from "../owl_plugins/model_owl_plugin";
import {
  OwlPluginGetter,
  SpreadsheetActionEnv,
  SpreadsheetChildEnv,
} from "../types/spreadsheet_env";

export function createGetPluginFunctionFromScope(scope: Scope): OwlPluginGetter {
  return (plugin) => {
    let instance: PluginInstance<any> | undefined = undefined;
    scope.run(() => (instance = usePluginButTheCorrectVersion(plugin)));
    if (!instance) {
      throw new Error(`Plugin ${plugin.name} not found`);
    }
    return instance as PluginInstance<any>;
  };
}

export function useSpreadsheetEnv(): SpreadsheetActionEnv {
  const env = useEnv();
  const model = usePluginButTheCorrectVersion(ModelPlugin).model;
  const scope = useScope();

  const getPlugin = createGetPluginFunctionFromScope(scope);
  const getMaybePlugin = (plugin: PluginConstructor) => {
    if (scope.pluginManager?.getPluginById(plugin.id)) {
      return getPlugin(plugin);
    }
    return undefined;
  };
  return new Proxy(env, {
    get(target, prop, receiver) {
      if ("model" === String(prop)) {
        return model;
      } else if ("getPlugin" === String(prop)) {
        return getPlugin;
      } else if ("getMaybePlugin" === String(prop)) {
        return getMaybePlugin;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

/**
 * Base class of all o-spreadsheet components. It only binds the environment
 * type, so that `this.env` is properly typed in every component.
 */
export class OSComponent extends Component<SpreadsheetChildEnv> {
  modelPlugin = usePluginButTheCorrectVersion(ModelPlugin);
  spEnv = useSpreadsheetEnv();

  get model(): Signal<Model> {
    return this.modelPlugin.model;
  }
}
