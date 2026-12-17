import {
  CollaborationMessage,
  Command,
  CommandResult,
  CommandTypes,
  CoreCommand,
  CorePlugin,
  DispatchResult,
  EvaluationCommand,
  EvaluationPlugin,
  isDispatcheableEvaluationCommand,
  registerCommand,
} from "../../src";
import { MESSAGE_VERSION } from "../../src/constants";
import { toZone } from "../../src/helpers/zones";
import { Model } from "../../src/model";
import { CellPlugin } from "../../src/plugins/core/cell";
import { SheetPlugin } from "../../src/plugins/core/sheet";
import { CorePluginConstructor } from "../../src/plugins/core_plugin";
import {
  corePluginRegistry,
  CorePluginRegistry,
  evaluationPluginRegistry,
  featurePluginRegistry,
  statefulUIPluginRegistry,
} from "../../src/plugins/plugin_registries";
import { UIPlugin } from "../../src/plugins/ui_plugin";
import { CommandsHandlers, CreateSheetCommand, UpdateCellCommand } from "../../src/types/commands";
import { ModelConfig } from "../../src/types/model";
import { MockTransportService } from "../__mocks__/transport_service";
import { getTextXlsxFiles } from "../__xlsx__/read_demo_xlsx";
import { setupCollaborativeEnv } from "../collaborative/collaborative_helpers";
import {
  activateSheet,
  autoresizeColumns,
  copy,
  createSheet,
  evaluateCells,
  selectCell,
  setCellContent,
} from "../test_helpers/commands_helpers";
import {
  getCellContent,
  getCellRawContent,
  getCellText,
  getEvaluatedCell,
} from "../test_helpers/getters_helpers";
import { addTestPlugin, nextTick } from "../test_helpers/helpers";

//@ts-ignore
registerCommand("MY_CMD_1", { category: "core" });
//@ts-ignore
registerCommand("MY_CMD_2", { category: "core" });

describe("Model", () => {
  test("core plugin can refuse command from UI plugin", () => {
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [CellPlugin];
      validators = {
        UPDATE_CELL: () => CommandResult.CancelledForUnknownReason,
      };
    }
    let result: DispatchResult | undefined = undefined;
    class MyUIPlugin extends UIPlugin {
      handlers = {
        COPY: () => {
          result = this.dispatch("UPDATE_CELL", {
            col: 0,
            row: 0,
            sheetId: this.getters.getActiveSheetId(),
            content: "hello",
          });
        },
      };
    }
    addTestPlugin(featurePluginRegistry, MyUIPlugin);
    addTestPlugin(corePluginRegistry, MyCorePlugin);
    const model = new Model();
    copy(model, "A1");
    expect(result).toBeCancelledBecause(CommandResult.CancelledForUnknownReason);
  });

  test("core plugin cannot refuse command from core plugin", () => {
    let result: DispatchResult | undefined = undefined;
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [CellPlugin];
      validators = {
        UPDATE_CELL: () => CommandResult.CancelledForUnknownReason,
      };
      handlers = {
        CREATE_SHEET: (cmd: CreateSheetCommand) => {
          result = this.dispatch("UPDATE_CELL", {
            col: 0,
            row: 0,
            sheetId: cmd.sheetId,
            content: "Hello",
          });
        },
      };
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin);
    const model = new Model();
    createSheet(model, { sheetId: "42", position: 1 });
    expect(result).toBeSuccessfullyDispatched();
    expect(getCellText(model, "A1", "42")).toBe("Hello");
  });

  test("UI plugin cannot refuse command from UI plugin", () => {
    let result: DispatchResult | undefined = undefined;
    class MyUIPlugin extends UIPlugin {
      validators = {
        PASTE: () => CommandResult.CancelledForUnknownReason,
      };
      handlers = {
        COPY: () => {
          result = this.dispatch("PASTE", {
            target: [toZone("A2")],
          });
        },
        PASTE: () => {
          setCellContent(model, "A2", "copy&paste me");
        },
      };
    }
    addTestPlugin(featurePluginRegistry, MyUIPlugin);
    const model = new Model();
    copy(model, "A1");
    expect(result).toBeSuccessfullyDispatched();
    expect(getCellText(model, "A2")).toBe("copy&paste me");
  });

  test("UI plugins can refuse local core commands", () => {
    class MyUIPlugin extends UIPlugin {
      validators = {
        UPDATE_CELL: () => CommandResult.CancelledForUnknownReason,
      };
    }
    addTestPlugin(featurePluginRegistry, MyUIPlugin);
    const model = new Model();

    setCellContent(model, "A1", "hello");
    expect(getCellContent(model, "A1")).toBe("");
  });

  test("Core plugins validators don't receive UI commands", () => {
    const receivedCommands: CommandTypes[] = [];
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [];
      validators = {
        "*allCommands": (cmd: CoreCommand) => {
          receivedCommands.push(cmd.type);
          return CommandResult.Success;
        },
      };
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin);
    const model = new Model();
    evaluateCells(model);
    expect(receivedCommands).not.toContain("EVALUATE_CELLS");
  });

  test("Core plugins handle don't receive UI commands", () => {
    const receivedCommands: CommandTypes[] = [];
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [];
      handlers = {
        "*allCommands": (cmd: CoreCommand) => {
          receivedCommands.push(cmd.type);
        },
      };
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin);
    const model = new Model();
    evaluateCells(model);
    expect(receivedCommands).not.toContain("EVALUATE_CELLS");
  });

  test("An evaluation plugin cannot dispatch non-evaluation commands", () => {
    class MyEvaluationPlugin extends EvaluationPlugin {
      handlers = {
        CREATE_SHEET: () => {
          /**
           * TS ensure that the command is an evaluation command, but we want to
           * test that the runtime will throw an error if we try to dispatch a
           * non-evaluation command
           */
          //@ts-ignore
          this.dispatch("UPDATE_CELL", {
            col: 0,
            row: 0,
            sheetId: "sheetId",
            content: "hello",
          });
        },
      };
    }
    addTestPlugin(evaluationPluginRegistry, MyEvaluationPlugin);
    const model = new Model();
    expect(() => createSheet(model, { sheetId: "42" })).toThrow(
      "An evaluation plugin cannot dispatch non-evaluation commands (UPDATE_CELL)"
    );
  });

  test("Evaluation plugins validators don't receive UI commands", () => {
    const receivedCommands: CommandTypes[] = [];
    class MyEvaluationPlugin extends EvaluationPlugin {
      validators = {
        "*allCommands": (cmd: EvaluationCommand) => {
          receivedCommands.push(cmd.type);
          return CommandResult.Success;
        },
      };
    }
    addTestPlugin(evaluationPluginRegistry, MyEvaluationPlugin);
    const model = new Model();
    autoresizeColumns(model, [1]);
    selectCell(model, "A2");
    expect(receivedCommands).not.toContain("AUTORESIZE_COLUMNS");
    expect(receivedCommands).not.toContain("SELECT_CELL");
  });

  test("Evaluation plugins handle don't receive UI commands", () => {
    const receivedCommands: CommandTypes[] = [];
    class MyEvaluationPlugin extends EvaluationPlugin {
      handlers = {
        "*allCommands": (cmd: EvaluationCommand) => {
          receivedCommands.push(cmd.type);
        },
      };
    }
    addTestPlugin(evaluationPluginRegistry, MyEvaluationPlugin);
    const model = new Model();
    autoresizeColumns(model, [1]);
    selectCell(model, "A2");
    setCellContent(model, "A1", "hello");
    expect(receivedCommands).not.toContain("AUTORESIZE_COLUMNS");
    expect(receivedCommands).not.toContain("SELECT_CELL");
    // core and evaluation commands are still received
    expect(receivedCommands).toContain("UPDATE_CELL");
    expect(receivedCommands).toContain("START");
  });

  test("A command is dispatched to both its dedicated handler and a command set handler", () => {
    const handledByCommandSetHandler: CommandTypes[] = [];
    const handledBySpecificHandler: CommandTypes[] = [];
    class MyEvaluationPlugin extends EvaluationPlugin {
      handlers = {
        UPDATE_CELL: (cmd: UpdateCellCommand) => handledBySpecificHandler.push(cmd.type),
        "*allCommands": (cmd: EvaluationCommand) => {
          handledByCommandSetHandler.push(cmd.type);
        },
      };
    }
    addTestPlugin(evaluationPluginRegistry, MyEvaluationPlugin);
    const model = new Model();
    setCellContent(model, "A1", "hello");
    expect(handledBySpecificHandler).toContain("UPDATE_CELL");
    expect(handledByCommandSetHandler).toContain("UPDATE_CELL");
  });

  test("core plugins handlers don't receive UI commands declared explicitly", () => {
    const receivedCommands: CommandTypes[] = [];
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [CellPlugin];
      handlers = {
        UPDATE_LOCALE: () => {},
        ACTIVATE_SHEET: () => receivedCommands.push("ACTIVATE_SHEET"),
      };
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin);
    const model = new Model();
    createSheet(model, { sheetId: "42" });
    activateSheet(model, "42");
    expect(receivedCommands).toEqual([]);
  });

  test("evaluation plugins handlers don't receive UI commands declared explicitly", () => {
    const receivedCommands: CommandTypes[] = [];
    class MyEvaluationPlugin extends EvaluationPlugin {
      handlers = {
        START: () => {},
        ACTIVATE_SHEET: () => receivedCommands.push("ACTIVATE_SHEET"),
      };
    }
    addTestPlugin(evaluationPluginRegistry, MyEvaluationPlugin);
    const model = new Model();
    createSheet(model, { sheetId: "42" });
    activateSheet(model, "42");
    expect(receivedCommands).toEqual([]);
  });

  test("a plugin still defining the removed handle method is rejected", () => {
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [];
      handle() {}
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin);
    expect(() => new Model()).toThrow(
      'Plugin MyCorePlugin defines "handle", use validators, preHandlers or handlers instead'
    );
  });

  test("isDispatcheableEvaluationCommand option makes the command dispatchable by evaluation plugins", () => {
    //@ts-ignore custom command type
    registerCommand("MY_DISPATCHEABLE_EVAL_CMD", {
      category: "local",
      isDispatcheableEvaluationCommand: true,
    });
    //@ts-ignore custom command type
    expect(isDispatcheableEvaluationCommand({ type: "MY_DISPATCHEABLE_EVAL_CMD" })).toBe(true);
  });

  test("A command is registered with the options of its category", () => {
    expect(() =>
      // @ts-expect-error ACTIVATE_SHEET is not a core command
      registerCommand("ACTIVATE_SHEET", { category: "core" })
    ).toThrow('The command "ACTIVATE_SHEET" is already registered');
    expect(() =>
      // @ts-expect-error UPDATE_CELL is a core command
      registerCommand("UPDATE_CELL", { category: "local" })
    ).toThrow('The command "UPDATE_CELL" is already registered');
  });

  test("canDispatch method is exposed and works", () => {
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [SheetPlugin];
      validators = {
        CREATE_SHEET: () => CommandResult.CancelledForUnknownReason,
      };
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin);
    const model = new Model();
    expect(
      model.canDispatch("CREATE_SHEET", { sheetId: "42", position: 1, name: "Sheet42" })
    ).toBeCancelledBecause(CommandResult.CancelledForUnknownReason);
    expect(
      createSheet(model, { sheetId: "42", position: 1, name: "Sheet42" })
    ).toBeCancelledBecause(CommandResult.CancelledForUnknownReason);

    const sheetId = model.getters.getActiveSheetId();
    expect(
      model.canDispatch("UPDATE_CELL", { sheetId, col: 0, row: 0, content: "hey" })
    ).toBeSuccessfullyDispatched();
    expect(setCellContent(model, "A1", "hey")).toBeSuccessfullyDispatched();
    corePluginRegistry.remove("myCorePlugin");
  });

  test("Non evaluation command cannot be dispatch in a top level evaluation command", () => {
    class MyUIPlugin extends UIPlugin {
      handlers = {
        EVALUATE_CELLS: () => {
          this.dispatch("UPDATE_CELL", {
            col: 0,
            row: 0,
            sheetId: this.getters.getActiveSheetId(),
            content: "hello",
          });
        },
      };
    }
    addTestPlugin(featurePluginRegistry, MyUIPlugin);
    const model = new Model();
    expect(() => evaluateCells(model)).toThrow(
      "A top level evaluation command cannot dispatch non-evaluation commands (UPDATE_CELL)"
    );
  });

  test("An evaluation command dispatched outside of a command loop triggers an update", async () => {
    class MyEvaluationPlugin extends EvaluationPlugin {
      handlers = {
        START: () => {
          void Promise.resolve().then(() => this.dispatch("EVALUATE_CELLS"));
        },
      };
    }
    addTestPlugin(evaluationPluginRegistry, MyEvaluationPlugin);
    const model = new Model();
    const onUpdate = jest.fn();
    model.on("update", null, onUpdate);

    expect(onUpdate).not.toHaveBeenCalled();
    await nextTick();
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  test("Cannot add UI plugin in the wrong registry", () => {
    class MyUIPlugin extends UIPlugin {}
    expect(() => addTestPlugin(corePluginRegistry, MyUIPlugin)).toThrow(
      "Plugin MyUIPlugin does not extend CorePlugin"
    );
    expect(() => addTestPlugin(evaluationPluginRegistry, MyUIPlugin)).toThrow(
      "Plugin MyUIPlugin does not extend EvaluationPlugin"
    );
    expect(() => addTestPlugin(featurePluginRegistry, MyUIPlugin)).not.toThrow();
    expect(() => addTestPlugin(statefulUIPluginRegistry, MyUIPlugin)).not.toThrow();
  });

  test("Cannot add Evaluation plugin in the wrong registry", () => {
    class MyEvaluationPlugin extends EvaluationPlugin {}
    expect(() => addTestPlugin(corePluginRegistry, MyEvaluationPlugin)).toThrow(
      "Plugin MyEvaluationPlugin does not extend CorePlugin"
    );
    expect(() => addTestPlugin(evaluationPluginRegistry, MyEvaluationPlugin)).not.toThrow();
    expect(() => addTestPlugin(featurePluginRegistry, MyEvaluationPlugin)).toThrow(
      "Plugin MyEvaluationPlugin does not extend UIPlugin"
    );
    expect(() => addTestPlugin(statefulUIPluginRegistry, MyEvaluationPlugin)).toThrow(
      "Plugin MyEvaluationPlugin does not extend UIPlugin"
    );
  });

  test("Cannot add Core plugin in the wrong registry", () => {
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [];
    }
    expect(() => addTestPlugin(corePluginRegistry, MyCorePlugin)).not.toThrow();
    expect(() => addTestPlugin(evaluationPluginRegistry, MyCorePlugin)).toThrow(
      "Plugin MyCorePlugin does not extend EvaluationPlugin"
    );
    expect(() => addTestPlugin(featurePluginRegistry, MyCorePlugin)).toThrow(
      "Plugin MyCorePlugin does not extend UIPlugin"
    );
    expect(() => addTestPlugin(statefulUIPluginRegistry, MyCorePlugin)).toThrow(
      "Plugin MyCorePlugin does not extend UIPlugin"
    );
  });

  test("Can open a model in readonly mode", () => {
    const model = new Model({}, { mode: "readonly" });
    expect(model.getters.isReadonly()).toBe(true);
  });

  test("Moving the selection is allowed in readonly mode", () => {
    const model = new Model({}, { mode: "readonly" });
    expect(selectCell(model, "A15")).toBeSuccessfullyDispatched();
  });

  test("Can add custom elements in the config of model", () => {
    const model = new Model({}, { custom: "42" } as unknown as ModelConfig);
    expect(model["config"]["custom"]).toBe("42");
  });

  test("type property in command payload is ignored", () => {
    const model = new Model();
    const payload = {
      col: 0,
      row: 0,
      sheetId: model.getters.getActiveSheetId(),
      content: "hello",
      type: "greeting",
    };
    model.dispatch("UPDATE_CELL", payload);
    expect(getCellRawContent(model, "A1")).toBe("hello");
  });

  test("Cannot add an already existing core getters", () => {
    class MyCorePlugin1 extends CorePlugin<typeof MyCorePlugin1> {
      static commands = [] as const;
      static getters = ["getSomething"];
      static dependencies = [];

      getSomething() {}
    }

    class MyCorePlugin2 extends CorePlugin<typeof MyCorePlugin2> {
      static commands = [] as const;
      static getters = ["getSomething"];
      static dependencies = [];

      getSomething() {}
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin1);
    addTestPlugin(corePluginRegistry, MyCorePlugin2);

    expect(() => new Model()).toThrow(`Getter "getSomething" is already defined.`);
  });

  test("Cannot add an already existing getters", () => {
    class MyUIPlugin1 extends UIPlugin {
      static getters = ["getSomething"];

      getSomething() {}
    }

    class MyUIPlugin2 extends UIPlugin {
      static getters = ["getSomething"];

      getSomething() {}
    }
    addTestPlugin(featurePluginRegistry, MyUIPlugin1);
    addTestPlugin(featurePluginRegistry, MyUIPlugin2);

    expect(() => new Model()).toThrow(`Getter "getSomething" is already defined.`);
  });

  test("Replayed commands are not send to UI plugins", () => {
    let numberCall = 0;
    class MyUIPlugin extends UIPlugin {
      handlers: CommandsHandlers<Command> = {
        //@ts-ignore
        MY_CMD_2: () => {
          if (this.getters.getCurrentClient().id === "bob") {
            numberCall++;
          }
        },
      };
    }
    addTestPlugin(featurePluginRegistry, MyUIPlugin);

    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [];
      public readonly state: number = 0;
      //@ts-ignore
      handlers: CommandsHandlers<CoreCommand> = {
        //@ts-ignore
        MY_CMD_1: () => {
          this.history.update("state", 1);
          //@ts-ignore
          this.dispatch("MY_CMD_2");
        },
      };
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin);

    const { alice, bob, network } = setupCollaborativeEnv();
    network.concurrent(() => {
      setCellContent(alice, "A1", "Hello");
      //@ts-ignore
      bob.dispatch("MY_CMD_1");
    });
    expect(numberCall).toEqual(1);
  });

  test("Initial commands are not sent to UI plugins", () => {
    class MyUIPlugin extends UIPlugin {
      handlers = {
        UPDATE_CELL: () => {
          throw new Error("Should not be called");
        },
      };
    }
    addTestPlugin(featurePluginRegistry, MyUIPlugin);
    const data = {
      sheets: [{ id: "sheet1" }],
      revisionId: "initialRevision",
    };
    const model = new Model(data, {}, [
      {
        type: "REMOTE_REVISION",
        nextRevisionId: "1",
        serverRevisionId: "initialRevision",
        commands: [
          {
            type: "UPDATE_CELL",
            sheetId: "sheet1",
            col: 0,
            row: 0,
            content: "=1+5",
          },
        ],
        clientId: "1",
        version: 1,
      },
    ]);
    expect(getEvaluatedCell(model, "A1").value).toBe(6);
  });

  test("Core commands which dispatch UPDATE_CELL should trigger evaluation", () => {
    class MyCorePlugin extends CorePlugin<typeof MyCorePlugin> {
      static commands = [] as const;
      static dependencies = [CellPlugin];
      //@ts-ignore
      handlers: CommandsHandlers<CoreCommand> = {
        //@ts-ignore
        MY_CMD_1: (cmd: { sheetId: UID }) => {
          this.dispatch("UPDATE_CELL", {
            sheetId: cmd.sheetId,
            col: 0,
            row: 0,
            content: "=5",
          });
        },
      };
    }
    addTestPlugin(corePluginRegistry, MyCorePlugin);

    const { alice, bob, charlie } = setupCollaborativeEnv();
    setCellContent(alice, "A1", "=3");
    expect([alice, bob, charlie]).toHaveSynchronizedValue(
      (user) => getCellContent(user, "A1"),
      "3"
    );
    //@ts-ignore
    alice.dispatch("MY_CMD_1", { sheetId: alice.getters.getActiveSheetId() });
    expect([alice, bob, charlie]).toHaveSynchronizedValue(
      (user) => getCellContent(user, "A1"),
      "5"
    );
  });

  test("export formula with unbound zone stays unbound", () => {
    const modelData = {
      sheets: [
        {
          cells: {
            A1: "=SUM(A3:3)",
            A2: "=SUM(A3:A)",
          },
        },
      ],
    };
    const model = new Model(modelData);
    expect(model.exportData()).toMatchObject({
      sheets: [
        {
          cells: {
            A1: "=SUM(A3:3)",
            A2: { R: "A3:A" },
          },
        },
      ],
    });
  });

  test("it should snapshot when importing xlsx file", async () => {
    const transport = new MockTransportService();
    const spy = jest.spyOn(transport, "sendMessage");
    const xlsxData = await getTextXlsxFiles();
    new Model(xlsxData, {
      transportService: transport,
      client: { id: "test", name: "Test" },
    });
    expect(spy).toHaveBeenCalledWith({
      type: "SNAPSHOT",
      version: MESSAGE_VERSION,
      nextRevisionId: expect.any(String),
      serverRevisionId: "START_REVISION",
      data: expect.any(Object),
    });
  });

  test("it should not snapshot when importing xlsx file in readonly mode", async () => {
    const messages: CollaborationMessage[] = [];
    const transport = new MockTransportService();
    transport.onNewMessage("listener", (message) => messages.push(message));
    const xlsxData = await getTextXlsxFiles();
    new Model(xlsxData, {
      transportService: transport,
      client: { id: "test", name: "Test" },
      mode: "readonly",
    });
    expect(messages.map((m) => m.type)).not.toContain("SNAPSHOT_CREATED");
  });

  test("it should not snapshot when the session is left is shouldSnapshot false", async () => {
    const transport = new MockTransportService();
    const spy = jest.spyOn(transport, "sendMessage");
    const xlsxData = await getTextXlsxFiles();
    const model = new Model(xlsxData, {
      transportService: transport,
      client: { id: "test", name: "Test" },
    });
    await model.leaveSession({ shouldSnapshot: false });
    expect(spy).not.toHaveBeenCalledWith({
      type: "SNAPSHOT",
    });
  });
});

function makeCorePlugin(name: string, deps: CorePluginConstructor[] = []): CorePluginConstructor {
  const cls = class extends CorePlugin<typeof cls, any> {
    static commands = [] as const;
    static getters = [] as const;
    static readonly dependencies = deps;
    static readonly name = name;
  } as unknown as CorePluginConstructor;
  Object.defineProperty(cls, "name", { value: name });
  return cls;
}

describe("Core plugin dependencies", () => {
  test("dependencies sorting", () => {
    const A = makeCorePlugin("A");
    const B = makeCorePlugin("B", [A]);
    const C = makeCorePlugin("C", [B]);
    const newCorePluginRegistry = new CorePluginRegistry();
    newCorePluginRegistry.add("A", A);
    newCorePluginRegistry.add("B", B);
    newCorePluginRegistry.add("C", C);
    expect(newCorePluginRegistry.getAll()).toEqual([A, B, C]);
  });

  test("handles diamond dependency", () => {
    const A = makeCorePlugin("A");
    const B = makeCorePlugin("B", [A]);
    const C = makeCorePlugin("C", [A]);
    const D = makeCorePlugin("D", [B, C]);
    const newCorePluginRegistry = new CorePluginRegistry();
    newCorePluginRegistry.add("A", A);
    newCorePluginRegistry.add("B", B);
    newCorePluginRegistry.add("C", C);
    newCorePluginRegistry.add("D", D);
    const sorted = newCorePluginRegistry.getAll();
    expect(sorted.indexOf(A)).toBeLessThan(sorted.indexOf(B));
    expect(sorted.indexOf(A)).toBeLessThan(sorted.indexOf(C));
    expect(sorted.indexOf(B)).toBeLessThan(sorted.indexOf(D));
    expect(sorted.indexOf(C)).toBeLessThan(sorted.indexOf(D));
  });

  test("throws on direct cycle (A → B → A)", () => {
    const A: CorePluginConstructor = makeCorePlugin("A");
    const B = makeCorePlugin("B", [A]);
    (A as any).dependencies = [B];
    const newCorePluginRegistry = new CorePluginRegistry();
    expect(() => newCorePluginRegistry.add("A", A)).toThrow(
      "Cyclic plugin dependency detected: A → B → A"
    );
    expect(() => newCorePluginRegistry.add("B", B)).toThrow(
      "Cyclic plugin dependency detected: B → A → B"
    );
  });

  test("throws on indirect cycle (A → B → C → A)", () => {
    const A: CorePluginConstructor = makeCorePlugin("A");
    const B = makeCorePlugin("B", [A]);
    const C = makeCorePlugin("C", [B]);
    (A as any).dependencies = [C];
    const D = makeCorePlugin("D", []);
    const newCorePluginRegistry = new CorePluginRegistry();
    expect(() => newCorePluginRegistry.add("A", A)).toThrow(
      "Cyclic plugin dependency detected: A → B → C → A"
    );
    expect(() => newCorePluginRegistry.add("B", B)).toThrow(
      "Cyclic plugin dependency detected: B → C → A → B"
    );
    expect(() => newCorePluginRegistry.add("C", C)).toThrow(
      "Cyclic plugin dependency detected: C → A → B → C"
    );
    expect(() => newCorePluginRegistry.add("D", D)).not.toThrow();
  });

  test("all registered core plugins satisfy their declared dependencies", () => {
    const plugins = corePluginRegistry.getAll();
    const position = new Map(plugins.map((p, i) => [p, i] as [CorePluginConstructor, number]));
    for (const plugin of plugins) {
      for (const dep of plugin.dependencies) {
        const depInRegistry = plugins.find((p) => p === dep);
        if (depInRegistry) {
          expect(position.get(depInRegistry)!).toBeLessThan(position.get(plugin)!);
        }
      }
    }
  });

  test("plugins with the same dependency are in registration order", () => {
    const A = makeCorePlugin("A");
    const B = makeCorePlugin("B", [A]);
    const C = makeCorePlugin("C", [A]);
    const newCorePluginRegistry = new CorePluginRegistry();
    newCorePluginRegistry.add("A", A);
    newCorePluginRegistry.add("B", B);
    newCorePluginRegistry.add("C", C);
    const sorted = newCorePluginRegistry.getAll();
    expect(sorted.indexOf(B)).toBeLessThan(sorted.indexOf(C));
  });

  test("Core plugin order is unchanged", () => {
    const plugins = corePluginRegistry.getAll().map((p) => p.prototype.constructor.name);
    expect(plugins).toMatchSnapshot();
  });

  test("core plugins dependency tree", () => {
    const plugins = corePluginRegistry.getAll();
    const depsTree: Record<string, Set<string>> = {};
    function aggregateDeps(plugin: CorePluginConstructor, set: Set<string>): Set<string> {
      for (const dep of plugin.dependencies) {
        set.add(dep.prototype.constructor.name);
        aggregateDeps(dep, set);
      }
      return set;
    }
    for (const plugin of plugins) {
      depsTree[plugin.prototype.constructor.name] = aggregateDeps(plugin, new Set());
    }
    expect(depsTree).toMatchSnapshot();
  });

  test("a cycle between dependencies of the added plugin is reported", () => {
    const B = makeCorePlugin("B");
    const C = makeCorePlugin("C", [B]);
    (B as any).dependencies = [C];
    const A = makeCorePlugin("A", [B]);
    const registry = new CorePluginRegistry();

    expect(() => registry.add("A", A)).toThrow("Cyclic plugin dependency detected: B → C → B");
    expect(() => registry.add("B", B)).toThrow("Cyclic plugin dependency detected: B → C → B");
    expect(() => registry.add("C", C)).toThrow("Cyclic plugin dependency detected: C → B → C");
  });

  test("A core plugin without a dependencies static property throws an error", () => {
    const A = makeCorePlugin("A");
    delete (A as any).dependencies;
    const registry = new CorePluginRegistry();
    expect(() => registry.add("A", A)).toThrow(
      `Plugin ${A.prototype.constructor.name} has no dependencies defined`
    );
  });
});
