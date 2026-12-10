import { PluginConstructor, signal, useProps, useScope, xml } from "@odoo/owl";
import { ComposerFocusPlugin } from "../../src/components/composer/composer_focus_owl_plugin";
import {
  createGetPluginFunctionFromScope,
  useSpreadsheetEnv,
} from "../../src/components/os_component";
import { types } from "../../src/components/props_validation";
import { Spreadsheet } from "../../src/components/spreadsheet/spreadsheet";
import {
  spreadsheetProvidersRegistry,
  useSpreadsheetProviders,
} from "../../src/components/spreadsheet/spreadsheet_providers";
import { batched } from "../../src/helpers/misc";
import { render } from "../../src/helpers/owl3_helpers";
import { Model } from "../../src/model";
import { App, Component, ComponentConstructor } from "../../src/owl3_compatibility_layer";
import { ModelPlugin } from "../../src/owl_plugins/model_owl_plugin";
import { RendererPlugin } from "../../src/owl_plugins/renderer_plugin";
import {
  ViewportsPlugin,
  ViewportsPluginInstance,
} from "../../src/owl_plugins/viewports_owl_plugin";
import { _t } from "../../src/translation";
import { EditionMode } from "../../src/types/misc";
import { PropsOf } from "../../src/types/props_of";
import { OwlPluginGetter, SpreadsheetActionEnv } from "../../src/types/spreadsheet_env";
import { registerCleanup } from "../setup/jest.setup";
import { makeTestFixture, nextTick } from "./helpers";
import { makeOwlPluginManager, useFakeNotificationPlugin } from "./owl_plugins_helpers";

class FakeRendererPlugin extends RendererPlugin {
  static id = RendererPlugin.id;

  // we don't want to actually draw anything on the canvas as it cannot be tested
  draw() {}
  startAnimation() {}
  stopAnimation() {}
}

function useFakeRendererPlugin() {
  spreadsheetProvidersRegistry.replace(RendererPlugin.id, FakeRendererPlugin);
  registerCleanup(() => spreadsheetProvidersRegistry.replace(RendererPlugin.id, RendererPlugin));
}

/** For tests without the grid composer mounted, we register a fake inactive composer */
function registerFakeComposer(getPlugin: OwlPluginGetter) {
  getPlugin(ComposerFocusPlugin).focusComposer(
    {
      id: "mockTestComposer",
      editionMode: (): EditionMode => "inactive",
      startEdition: () => {},
      stopEdition: () => {},
      setCurrentContent: () => {},
    },
    { focusMode: "inactive" }
  );
}

export function makeSpreadsheetActionTestEnv(
  model: Model = new Model(),
  mockEnv: Partial<SpreadsheetActionEnv & { useTrueRenderer?: boolean }> = {}
): SpreadsheetActionEnv {
  if (!mockEnv.useTrueRenderer) {
    useFakeRendererPlugin();
  }
<<<<<<< 34e532805f217be18353ca6f78593d21ce10d8d1
  const { getPlugin } = makeOwlPluginManager([], { model });
  registerFakeComposer(getPlugin);
||||||| 5c40e23faeb9e195571798a36b4764ed789caed9

  const { getPlugin, container } = makeOwlPluginManager([], { model }, () => {
    if (!mockEnv.useTrueRenderer) {
      providePlugins([FakeRendererPlugin], { model });
    }
  });
  setupTestStores(container);

=======

  const { getPlugin, container } = makeOwlPluginManager([], { model }, () => {
    if (!mockEnv.useTrueRenderer) {
      providePlugins([ModelPlugin, FakeRendererPlugin], { model });
    }
  });
  setupTestStores(container);

>>>>>>> adb3f071b685808c299560bd2ea57847a85fe826
  return {
    model: getPlugin(ModelPlugin).model,
    getPlugin,
  };
}

type ComponentProps = { [key: string]: any };

/**
 * Minimal component to render an isolated component
 * It renders the `.o-spreadsheet` element (popover container and portal target),
 * with the exact same plugins as the real Spreadsheet.
 */
class StandaloneTestComponent extends Component {
  static template = xml/*xml*/ `
    <div class="o-spreadsheet" t-ref="this.ref">
      <t t-component="this.props.childComponent" t-props="this.props.childProps"/>
    </div>
  `;
  protected props = useProps({
    childComponent: types.any(),
    childProps: types.any(),
    model: types.Model(),
  });
  ref = signal.ref();

  setup() {
<<<<<<< 34e532805f217be18353ca6f78593d21ce10d8d1
    useFakeRendererPlugin();
    useFakeNotificationPlugin();
    useSpreadsheetProviders({
||||||| 5c40e23faeb9e195571798a36b4764ed789caed9
    providePlugins([FakeRendererPlugin], { model: this.props.model });
    const { stores } = useSpreadsheetProviders({
=======
    providePlugins([ModelPlugin, FakeRendererPlugin], { model: this.props.model });
    const { stores } = useSpreadsheetProviders({
>>>>>>> adb3f071b685808c299560bd2ea57847a85fe826
      model: this.props.model,
      spreadsheetRef: this.ref,
    });
    registerFakeComposer(createGetPluginFunctionFromScope(useScope()));
  }
}

/**
 * Root of mountSpreadsheet: it only provides the fake renderer plugin.
 * Everything else is provided by the real Spreadsheet.
 */
class SpreadsheetRoot extends Component {
  static template = xml/*xml*/ `<Spreadsheet t-props="this.props.spreadsheetProps"/>`;
  static components = { Spreadsheet };
  protected props = useProps({
    spreadsheetProps: types.any(),
    useRealRender: types.boolean().optional(false),
  });

  setup() {
    if (!this.props.useRealRender) {
<<<<<<< 34e532805f217be18353ca6f78593d21ce10d8d1
      useFakeRendererPlugin();
||||||| 5c40e23faeb9e195571798a36b4764ed789caed9
      providePlugins([FakeRendererPlugin], { model: this.props.spreadsheetProps.model });
=======
      providePlugins([ModelPlugin, FakeRendererPlugin], {
        model: this.props.spreadsheetProps.model,
      });
>>>>>>> adb3f071b685808c299560bd2ea57847a85fe826
    }
    useFakeNotificationPlugin();
  }
}

interface MountComponentArgs<Props extends ComponentProps> {
  props?: Props;
  model?: Model;
  fixture?: HTMLElement;
  renderOnModelUpdate?: boolean; // true by default
  providedPlugins?: PluginConstructor[];
  providedPluginsConfig?: Record<string, any>;
  callbackInComponentSetup?: () => void;
}

interface MountComponentReturn {
  app: App;
  parent: Component;
  testRoot: Component;
  model: Model;
  fixture: HTMLElement;
  env: SpreadsheetActionEnv;
  viewPlugin: ViewportsPluginInstance;
  getPlugin: OwlPluginGetter;
}

export async function mountComponent<Props extends ComponentProps>(
  component: ComponentConstructor,
  optionalArgs: MountComponentArgs<Props> = {}
): Promise<MountComponentReturn> {
  const model = optionalArgs.model || new Model();
  return _mount(model, StandaloneTestComponent, component, optionalArgs, {
    childComponent: component,
    model,
    childProps: optionalArgs.props || ({} as Props),
  });
}

async function _mount<Props extends ComponentProps>(
  model: Model,
  rootComponent: ComponentConstructor,
  spiedComponent: ComponentConstructor,
  optionalArgs: MountComponentArgs<Props>,
  rootProps: ComponentProps
): Promise<MountComponentReturn> {
  if (jest.isMockFunction(spiedComponent.prototype.setup)) {
    (spiedComponent.prototype.setup as jest.Mock).mockRestore();
  }
  const originalSetup = spiedComponent.prototype.setup;
  let getPlugin: OwlPluginGetter | undefined = undefined;
  let env: SpreadsheetActionEnv;
  let parent: Component | undefined = undefined;
  const spySetup = jest
    .spyOn(spiedComponent.prototype, "setup")
    .mockImplementation(function (this: Component) {
      originalSetup.call(this);
      getPlugin = createGetPluginFunctionFromScope(useScope());
      env = useSpreadsheetEnv();
      parent = this;
      optionalArgs.callbackInComponentSetup?.call(this);
    });
  registerCleanup(() => {
    spySetup.mockRestore();
  });

  model.drawLayer = () => {};
  const app = new App({
    test: true,
    translateFn: _t,
    // the provided plugins may depend on these ones, which must be started before them
    plugins: [ModelPlugin, FakeRendererPlugin, ...(optionalArgs.providedPlugins || [])],
    config: { model, ...optionalArgs.providedPluginsConfig },
  });
  const root = app.createRoot(rootComponent, { props: rootProps });
  const fixture = optionalArgs?.fixture || makeTestFixture();
  const testRoot = await root.mount(fixture);

  //@ts-ignore
  const batchedRender = batched(() => render(testRoot, true));
  if (optionalArgs.renderOnModelUpdate === undefined || optionalArgs.renderOnModelUpdate) {
    model.on("update", null, batchedRender);
  }

  registerCleanup(() => {
    app.destroy();
    fixture.remove();
    model.off("update", null);
  });
  const viewPlugin = env!.getPlugin(ViewportsPlugin);

  // @ts-ignore
  return { app, parent, model, fixture, env, viewPlugin, getPlugin, testRoot };
}

// Requires to be called wit jest realTimers
export async function mountSpreadsheet(
  props: PropsOf<Spreadsheet> = { model: new Model() },
  args: { useRealRender?: boolean; providedPlugins?: PluginConstructor[] } = {}
): Promise<Omit<MountComponentReturn, "parent"> & { parent: Spreadsheet }> {
  const model = props.model;
  const spreadsheetProps = { ...props };
  const ret = await _mount(
    model,
    SpreadsheetRoot,
    Spreadsheet,
    { renderOnModelUpdate: false, providedPlugins: args.providedPlugins }, // handled in spreadsheet component
    { spreadsheetProps, useRealRender: args.useRealRender }
  );
  await nextTick();
  return { ...ret, parent: ret.parent as Spreadsheet };
}
