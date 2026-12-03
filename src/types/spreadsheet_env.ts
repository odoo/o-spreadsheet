import { PluginConstructor, PluginInstance, Signal } from "@odoo/owl";
import { Model } from "../model";

export type OwlPluginGetter = <T extends PluginConstructor>(plugin: T) => PluginInstance<T>;

export interface SpreadsheetActionEnv {
  getPlugin: OwlPluginGetter;
  model: Signal<Model>;
}
