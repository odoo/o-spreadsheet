import {
  PluginConstructor,
  PluginInstance,
  providePlugins,
  Scope,
  signal,
  useProps,
  useScope,
  xml,
} from "@odoo/owl";
import { CellComposerPlugin } from "../../src/components/composer/composer/cell_composer_owl_plugin";
import { createGetPluginFunctionFromScope } from "../../src/components/os_component";
import { types } from "../../src/components/props_validation";
import {
  spreadsheetProvidersRegistry,
  useSpreadsheetProviders,
} from "../../src/components/spreadsheet/spreadsheet_providers";
import { Model } from "../../src/model";
import { App, Component } from "../../src/owl3_compatibility_layer";
import { NotificationPlugin } from "../../src/owl_plugins/notification_owl_plugin";
import { ViewportsPlugin } from "../../src/owl_plugins/viewports_owl_plugin";
import { _t } from "../../src/translation";
import { OwlPluginGetter } from "../../src/types/spreadsheet_env";
import { registerCleanup } from "../setup/jest.setup";

class FakeNotificationPlugin extends NotificationPlugin {
  notifyUser = jest.fn();
  raiseError = jest.fn();
  askConfirmation = jest.fn();
}

export function useFakeNotificationPlugin() {
  spreadsheetProvidersRegistry.replace(NotificationPlugin.id, FakeNotificationPlugin);
  registerCleanup(() =>
    spreadsheetProvidersRegistry.replace(NotificationPlugin.id, NotificationPlugin)
  );
}

class PluginParent extends Component {
  static template = xml/*xml*/ `<div/>`;
  protected props = useProps({
    providedPlugins: types.array<PluginConstructor>(),
    configPlugins: types.object<{ model: Model }>(),
    registerCallback: types.function<(args: any) => void>(),
  });

  setup() {
    useSpreadsheetProviders({
      model: this.props.configPlugins.model,
      spreadsheetRef: signal.ref(),
    });
    providePlugins(this.props.providedPlugins, this.props.configPlugins);

    const scope = useScope();
    const getPlugin = createGetPluginFunctionFromScope(scope);

    this.props.registerCallback({ getPlugin, scope });
  }
}

export function makeOwlPluginManager(
  providedPlugins: PluginConstructor[],
  configPlugins: { model?: Model } & Record<string, any> = {}
): {
  model: Model;
  getPlugin: OwlPluginGetter;
  scope: Scope;
} {
  useFakeNotificationPlugin();
  const app = new App({ test: true, translateFn: _t });
  if (!configPlugins.model) {
    configPlugins.model = new Model();
  }

  let getPlugin: OwlPluginGetter | undefined = undefined;
  let scope: Scope | undefined = undefined;

  app.createRoot(PluginParent, {
    props: {
      providedPlugins: providedPlugins,
      configPlugins,
      registerCallback: (params: any) => {
        getPlugin = params.getPlugin;
        scope = params.scope;
      },
    },
  });

  if (!getPlugin || !scope) {
    throw new Error("Failed to create owl plugin container");
  }

  return { getPlugin, scope, model: configPlugins.model };
}

export function makeViewportsPlugin(model: Model = new Model()) {
  const { getPlugin } = makeOwlPluginManager([], { model });
  return {
    viewPlugin: getPlugin(ViewportsPlugin),
    model,
    getPlugin,
  };
}

export function makeComposerPlugin(model: Model = new Model()) {
  const { getPlugin } = makeOwlPluginManager([], { model });
  return {
    composer: getPlugin(CellComposerPlugin),
    model,
    getPlugin,
  };
}

export interface OwlPluginSpy<T extends PluginConstructor> {
  getPlugins: () => PluginInstance<T>[];
}

/**
 * Keep track of every instance of the given owl plugin created after this call. Useful to get a
 * plugin provided by a component, which is not reachable from the scope of the test.
 */
export function spyPluginCreation<T extends PluginConstructor>(Plugin: T): OwlPluginSpy<T> {
  const instances: PluginInstance<T>[] = [];
  const originalSetup = Plugin.prototype.setup;
  const spy = jest.spyOn(Plugin.prototype, "setup").mockImplementation(function (this: any) {
    instances.push(this);
    return originalSetup?.call(this);
  });
  registerCleanup(() => spy.mockRestore());
  return { getPlugins: () => instances };
}
