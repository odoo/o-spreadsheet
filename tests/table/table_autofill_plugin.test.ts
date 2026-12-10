import { PluginInstance } from "@odoo/owl";
import { Model, UID } from "../../src";
import { AutofillPlugin } from "../../src/components/autofill/autofill_owl_plugin";
import { TableAutofillPlugin } from "../../src/components/autofill/table_autofill_plugin";
import { CellComposerPlugin } from "../../src/components/composer/composer/cell_composer_owl_plugin";
import { DEFAULT_TABLE_CONFIG } from "../../src/helpers/table_presets";
<<<<<<< 34e532805f217be18353ca6f78593d21ce10d8d1
import { SelectionRendererPlugin } from "../../src/owl_plugins/selection_renderer_owl_plugin";
import { OwlPluginGetter } from "../../src/types/spreadsheet_env";
||||||| 5c40e23faeb9e195571798a36b4764ed789caed9
import { DependencyContainer } from "../../src/store_engine/dependency_container";
=======
import { SelectionRendererPlugin } from "../../src/owl_plugins/selection_renderer_owl_plugin";
import { DependencyContainer } from "../../src/store_engine/dependency_container";
>>>>>>> adb3f071b685808c299560bd2ea57847a85fe826
import {
  copy,
  createTable,
  cut,
  paste,
  redo,
  selectCell,
  setCellContent,
  undo,
} from "../test_helpers/commands_helpers";
import { getCell, getCellRawContent } from "../test_helpers/getters_helpers";
import { makeOwlPluginManager } from "../test_helpers/owl_plugins_helpers";

const TABLE_CONFIG_NO_HEADERS = { ...DEFAULT_TABLE_CONFIG, numberOfHeaders: 0, hasFilters: false };

let model: Model;
let sheetId: UID;
let getPlugin: OwlPluginGetter;

describe("Table formula autofill ", () => {
  beforeEach(() => {
    model = new Model();
    sheetId = model.getters.getActiveSheetId();
<<<<<<< 34e532805f217be18353ca6f78593d21ce10d8d1
    ({ getPlugin } = makeOwlPluginManager(
      [SelectionRendererPlugin, AutofillPlugin, TableAutofillPlugin],
      {
        model,
      }
    ));
||||||| 5c40e23faeb9e195571798a36b4764ed789caed9
    ({ container } = makeOwlPluginManager([AutofillPlugin, TableAutofillPlugin], {
      model,
    }));
=======
    ({ container } = makeOwlPluginManager(
      [SelectionRendererPlugin, AutofillPlugin, TableAutofillPlugin],
      {
        model,
      }
    ));
>>>>>>> adb3f071b685808c299560bd2ea57847a85fe826
  });

  test("Can autofill a formula on a table column", () => {
    createTable(model, "C3:D5", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "C3", "=A1");
    model.dispatch("AUTOFILL_TABLE_COLUMN", { col: 2, row: 2, sheetId });
    expect(getCellRawContent(model, "C3")).toEqual("=A1");
    expect(getCellRawContent(model, "C4")).toEqual("=A2");
    expect(getCellRawContent(model, "C5")).toEqual("=A3");
  });

  test("Autofill is not active with the automaticAutofill table option set to false", () => {
    createTable(model, "A1:B3", { ...TABLE_CONFIG_NO_HEADERS, automaticAutofill: false });
    setCellContent(model, "A1", "=C1");
    model.dispatch("AUTOFILL_TABLE_COLUMN", { col: 0, row: 0, sheetId });
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual(undefined);
  });

  test("Table headers are not auto-filled ", () => {
    createTable(model, "A1:B3", { ...DEFAULT_TABLE_CONFIG, numberOfHeaders: 1 });
    setCellContent(model, "A1", "=C1");
    model.dispatch("AUTOFILL_TABLE_COLUMN", { col: 0, row: 0, sheetId });
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual(undefined);
    expect(getCellRawContent(model, "A3")).toEqual(undefined);

    setCellContent(model, "B2", "=C2");
    model.dispatch("AUTOFILL_TABLE_COLUMN", { col: 1, row: 1, sheetId });
    expect(getCellRawContent(model, "B1")).toEqual(undefined);
    expect(getCellRawContent(model, "B2")).toEqual("=C2");
    expect(getCellRawContent(model, "B3")).toEqual("=C3");
  });

  test("Autofill on something else than a formula does not autofill the column", () => {
    createTable(model, "A1:B3", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "A1", "hello");
    model.dispatch("AUTOFILL_TABLE_COLUMN", { col: 0, row: 0, sheetId });
    expect(getCellRawContent(model, "A1")).toEqual("hello");
    expect(getCellRawContent(model, "A2")).toEqual(undefined);
  });

  test("Autofill works both above and below the inputted formula", () => {
    createTable(model, "A1:B3", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "A2", "=C2");
    model.dispatch("AUTOFILL_TABLE_COLUMN", { col: 0, row: 1, sheetId });
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual("=C2");
    expect(getCellRawContent(model, "A3")).toEqual("=C3");
  });

  test("Do not autofill non-empty columns", () => {
    createTable(model, "A1:B3", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "A3", "hello");
    setCellContent(model, "A1", "=C1");
    model.dispatch("AUTOFILL_TABLE_COLUMN", { col: 0, row: 0, sheetId });
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual(undefined);
    expect(getCellRawContent(model, "A3")).toEqual("hello");
  });
});

describe("Table autofill with composer", () => {
  let composerPlugin: PluginInstance<typeof CellComposerPlugin>;

  function editCell(model: Model, xc: string, content: string) {
    selectCell(model, xc);
    composerPlugin.startEdition(content);
    composerPlugin.stopEdition();
  }

  beforeEach(() => {
    model = new Model();
<<<<<<< 34e532805f217be18353ca6f78593d21ce10d8d1
    ({ getPlugin } = makeOwlPluginManager(
      [SelectionRendererPlugin, AutofillPlugin, TableAutofillPlugin],
      {
        model,
      }
    ));
    composerPlugin = getPlugin(CellComposerPlugin);
||||||| 5c40e23faeb9e195571798a36b4764ed789caed9
    ({ container } = makeOwlPluginManager([AutofillPlugin, TableAutofillPlugin], { model }));
    composerStore = container.get(CellComposerStore);
=======
    ({ container } = makeOwlPluginManager(
      [SelectionRendererPlugin, AutofillPlugin, TableAutofillPlugin],
      { model }
    ));
    composerStore = container.get(CellComposerStore);
>>>>>>> adb3f071b685808c299560bd2ea57847a85fe826
  });

  test("Editing a cell autofill the table column", () => {
    createTable(model, "A1:B3", TABLE_CONFIG_NO_HEADERS);
    editCell(model, "A1", "=C1");
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual("=C2");
    expect(getCellRawContent(model, "A3")).toEqual("=C3");
  });

  test("Undo/redo table formula autofill with composer", () => {
    createTable(model, "A1:B3", TABLE_CONFIG_NO_HEADERS);
    editCell(model, "A1", "=C1");
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual("=C2");

    // Unfortunately, we cannot do the editCell + the autofill in a single history step
    undo(model);
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual(undefined);

    undo(model);
    expect(getCellRawContent(model, "A1")).toEqual(undefined);
    expect(getCellRawContent(model, "A2")).toEqual(undefined);

    redo(model);
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual(undefined);

    redo(model);
    expect(getCellRawContent(model, "A1")).toEqual("=C1");
    expect(getCellRawContent(model, "A2")).toEqual("=C2");
  });
});

describe("Table autofill with copy/paste", () => {
  beforeEach(() => {
    model = new Model();
    makeOwlPluginManager([SelectionRendererPlugin, AutofillPlugin, TableAutofillPlugin], { model });
  });

  test("Copy paste a formula autofill the table column", () => {
    createTable(model, "C3:C5", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "A1", "=B1");
    copy(model, "A1");
    paste(model, "C3");

    expect(getCellRawContent(model, "C3")).toEqual("=D3");
    expect(getCellRawContent(model, "C4")).toEqual("=D4");
    expect(getCellRawContent(model, "C5")).toEqual("=D5");
  });

  test("Cut/paste a formula autofill the table column", () => {
    createTable(model, "C3:C5", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "A1", "=B1");
    cut(model, "A1");
    paste(model, "C3");

    expect(getCell(model, "A1")).toEqual(undefined);
    expect(getCellRawContent(model, "C3")).toEqual("=B1");
    expect(getCellRawContent(model, "C4")).toEqual("=B2");
    expect(getCellRawContent(model, "C5")).toEqual("=B3");
  });

  test("Copy/paste multiple columns autofill each column", () => {
    createTable(model, "C3:D4", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "C1", "=D1");
    setCellContent(model, "D1", "=E1");

    copy(model, "C1:D1");
    paste(model, "C3");

    expect(getCellRawContent(model, "C3")).toEqual("=D3");
    expect(getCellRawContent(model, "C4")).toEqual("=D4");
    expect(getCellRawContent(model, "D3")).toEqual("=E3");
    expect(getCellRawContent(model, "D4")).toEqual("=E4");
  });

  test("Copy/paste multiple rows does not autofill the table column", () => {
    createTable(model, "A1:A3", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "B1", "=C1");
    setCellContent(model, "B2", "=C2");

    copy(model, "B1:B2");
    paste(model, "A1");

    expect(getCellRawContent(model, "A1")).toEqual("=B1");
    expect(getCellRawContent(model, "A2")).toEqual("=B2");
    expect(getCellRawContent(model, "A3")).toEqual(undefined);
  });

  test("Can undo/redo table autofill on paste", () => {
    createTable(model, "A1:A2", TABLE_CONFIG_NO_HEADERS);
    setCellContent(model, "B1", "=C1");

    copy(model, "B1");
    paste(model, "A1");
    expect(getCellRawContent(model, "A1")).toEqual("=B1");
    expect(getCellRawContent(model, "A2")).toEqual("=B2");

    undo(model);
    expect(getCellRawContent(model, "A1")).toEqual(undefined);
    expect(getCellRawContent(model, "A2")).toEqual(undefined);

    redo(model);
    expect(getCellRawContent(model, "A1")).toEqual("=B1");
    expect(getCellRawContent(model, "A2")).toEqual("=B2");
  });
});
