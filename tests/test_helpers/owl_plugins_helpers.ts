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
import { useSpreadsheetProviders } from "../../src/components/spreadsheet/spreadsheet_providers";
import { Model } from "../../src/model";
import { App, Component } from "../../src/owl3_compatibility_layer";
import { ViewportsPlugin } from "../../src/owl_plugins/viewports_owl_plugin";
import { DependencyContainer } from "../../src/store_engine/dependency_container";
import { useStoreProvider } from "../../src/store_engine/store_hooks";
import { _t } from "../../src/translation";
import { OwlPluginGetter } from "../../src/types/spreadsheet_env";
import { registerCleanup } from "../setup/jest.setup";

/**
 * While we have a mix of owl plugins and stores, some stores use owl plugins with usePlugin called inside
 * their constructor. This only works if the store is created inside an owl scope.
 *
 * This helper change the container to a proxy where every of its method is called inside the given scope.
 */
export function scopeDependencyContainer(scope: Scope, container: DependencyContainer) {
  return new Proxy(container, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);

      if (typeof value === "function") {
        return (...args: unknown[]) => scope.run(() => value.apply(target, args));
      }

      return value;
    },
  }) as typeof container;
}

class PluginParent extends Component {
  static template = xml/*xml*/ `<div/>`;
  protected props = useProps({
    providedPlugins: types.array<PluginConstructor>(),
    configPlugins: types.object<{ model: Model }>(),
    registerCallback: types.function<(args: any) => void>(),
    beforeProviders: types.function<(container: DependencyContainer) => void>().optional(),
  });

  setup() {
    // Mainly used to inject a FakeRendererStore before the providers are instantiated
    this.props.beforeProviders?.(useStoreProvider());
    const { stores } = useSpreadsheetProviders({
      model: this.props.configPlugins.model,
      spreadsheetRef: signal.ref(),
    });
    providePlugins(this.props.providedPlugins, this.props.configPlugins);

    const scope = useScope();
    const getPlugin = createGetPluginFunctionFromScope(scope);
    const container: DependencyContainer = stores;

    this.props.registerCallback({ getPlugin, scope, container });
  }
}

export function makeOwlPluginManager(
  providedPlugins: PluginConstructor[],
  configPlugins: { model?: Model } & Record<string, any> = {},
  beforeProviders?: (container: DependencyContainer) => void
): {
  model: Model;
  getPlugin: OwlPluginGetter;
  scope: Scope;
  container: DependencyContainer;
} {
  const app = new App({ test: true, translateFn: _t });
  if (!configPlugins.model) {
    configPlugins.model = new Model();
  }

  let getPlugin: OwlPluginGetter | undefined = undefined;
  let scope: Scope | undefined = undefined;
  let container: DependencyContainer | undefined = undefined;

  app.createRoot(PluginParent, {
    props: {
      providedPlugins: providedPlugins,
      configPlugins,
      beforeProviders,
      registerCallback: (params: any) => {
        getPlugin = params.getPlugin;
        scope = params.scope;
        container = params.container;
      },
    },
  });

  if (!getPlugin || !scope || !container) {
    throw new Error("Failed to create owl plugin container");
  }

  container = scopeDependencyContainer(scope, container);

  return { getPlugin, scope, container, model: configPlugins.model };
}

export function makeViewportsPlugin(model: Model = new Model()) {
  const { container, getPlugin } = makeOwlPluginManager([], { model });
  return {
    viewPlugin: getPlugin(ViewportsPlugin),
    container,
    model,
    getPlugin,
  };
}

export function makeComposerPlugin(model: Model = new Model()) {
  const { container, getPlugin } = makeOwlPluginManager([], { model });
  return {
    composer: getPlugin(CellComposerPlugin),
    container,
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
