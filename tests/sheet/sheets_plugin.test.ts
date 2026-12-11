import { CommandResult } from "../../src";
import { DEFAULT_FONT_SIZE, FORBIDDEN_SHEETNAME_CHARS } from "../../src/constants";
import { numberToLetters } from "../../src/helpers/coordinates";
import { getCanonicalSymbolName } from "../../src/helpers/misc";
import { toUnboundedZone, toZone, zoneToXc } from "../../src/helpers/zones";
import { Model } from "../../src/model";
import { toChartDataSource } from "../test_helpers/chart_helpers";
import {
  activateSheet,
  addColumns,
  addEqualCf,
  addRows,
  colorSheetTab,
  createChart,
  createSheet,
  createSheetWithName,
  deleteColumns,
  deleteRows,
  deleteSheet,
  duplicateSheet,
  freezeColumns,
  freezeRows,
  hideColumns,
  hideRows,
  hideSheet,
  lockSheet,
  merge,
  moveSheet,
  redo,
  renameSheet,
  resizeColumns,
  resizeRows,
  setCellContent,
  setFormat,
  setFormatting,
  setGridLinesVisibility,
  setSheetBackground,
  showSheet,
  unMerge,
  undo,
  unlockSheet,
  updateFigure,
} from "../test_helpers/commands_helpers";
import {
  TEST_COMMANDS_RANGE_DEPENDENT,
  TEST_COMMANDS_TARGET_DEPENDENT,
} from "../test_helpers/constants";
import {
  getCell,
  getCellContent,
  getCellStyle,
  getCellText,
  getEvaluatedCell,
  getStyle,
} from "../test_helpers/getters_helpers";
import "../test_helpers/helpers";
import { target, testUndoRedo } from "../test_helpers/helpers";

describe("sheets", () => {
  test("can create a new sheet, then undo, then redo", () => {
    const model = new Model();
    expect(model.getters.getSheetIds().length).toBe(1);
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet1");

    createSheet(model, { activate: true, sheetId: "42" });
    expect(model.getters.getSheetIds().length).toBe(2);
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet2");

    undo(model);
    expect(model.getters.getSheetIds().length).toBe(1);
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet1");

    redo(model);
    expect(model.getters.getSheetIds().length).toBe(2);
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet1");
  });

  test("Creating a new sheet insert it just after the active", () => {
    const model = new Model();
    createSheet(model, { sheetId: "42", position: 1 });
    createSheet(model, { sheetId: "43", position: 1 });
    expect(model.getters.getSheetIds()[1]).toBe("43");
    expect(model.getters.getSheetIds()[2]).toBe("42");
  });

  test("Creating a new sheet does not activate it by default", () => {
    const model = new Model();
    const sheet1 = model.getters.getSheetIds()[0];

    expect(model.getters.getActiveSheetId()).toBe(sheet1);
    expect(model.getters.getSheetIds()).toEqual([sheet1]);
    createSheet(model, { sheetId: "42" });
    const sheet2 = model.getters.getSheetIds()[1];
    expect(model.getters.getActiveSheetId()).toBe(sheet1);
    expect(model.getters.getSheetIds()).toEqual([sheet1, sheet2]);
  });

  test("Can create a new sheet with given size and name", () => {
    const model = new Model();
    createSheetWithName(
      model,
      {
        rows: 2,
        cols: 4,
        activate: true,
        sheetId: "42",
      },
      "SheetTest"
    );
    const activeSheet = model.getters.getActiveSheet();
    expect(model.getters.getNumberCols(activeSheet.id)).toBe(4);
    expect(model.getters.getNumberRows(activeSheet.id)).toBe(2);
    expect(activeSheet.name).toBe("SheetTest");
  });

  test("Cannot create a sheet with a name already existent", () => {
    const model = new Model();
    const name = model.getters.getSheetName(model.getters.getActiveSheetId()) || "";
    expect(
      createSheetWithName(
        model,
        {
          sheetId: "42",
          position: 1,
        },
        name
      )
    ).toBeCancelledBecause(CommandResult.DuplicatedSheetName);
  });

  test("Cannot create a sheet with a name already existent + upper", () => {
    const model = new Model();
    const name = model.getters.getSheetName(model.getters.getActiveSheetId()) || "";
    expect(
      createSheetWithName(
        model,
        {
          sheetId: "42",
          position: 1,
        },
        name.toUpperCase()
      )
    ).toBeCancelledBecause(CommandResult.DuplicatedSheetName);
  });
  test("Cannot create a sheet with a name already existent + spaces", () => {
    const model = new Model();
    const name = model.getters.getSheetName(model.getters.getActiveSheetId()) || "";
    expect(
      createSheetWithName(
        model,
        {
          sheetId: "42",
          position: 1,
        },
        "   " + name + "  "
      )
    ).toBeCancelledBecause(CommandResult.DuplicatedSheetName);
  });

  test.each(FORBIDDEN_SHEETNAME_CHARS)("Cannot rename a sheet with a %s in the name", (char) => {
    const model = new Model();
    expect(
      renameSheet(model, model.getters.getActiveSheetId(), `my life ${char}`)
    ).toBeCancelledBecause(CommandResult.ForbiddenCharactersInSheetName);
  });

  test("Cannot create a sheet with a duplicate name", () => {
    const model = new Model({ sheets: [{ name: "My first sheet" }] });
    expect(createSheet(model, { sheetId: "42", name: "My first sheet" })).toBeCancelledBecause(
      CommandResult.DuplicatedSheetName
    );
  });

  test("Rename command won't be dispatched if the name is unchanged (case sensitive)", () => {
    const model = new Model({ sheets: [{ id: "11", name: "Sheet1" }] });
    expect(renameSheet(model, "11", "Sheet1")).toBeCancelledBecause(
      CommandResult.UnchangedSheetName
    );
  });

  test("Can change sheet name case", () => {
    const sheetId = "11";
    const model = new Model({ sheets: [{ id: sheetId, name: "Sheet1" }] });
    expect(model.getters.getSheetName(sheetId)).toBe("Sheet1");
    renameSheet(model, "11", "SHEET1");
    expect(model.getters.getSheetName(sheetId)).toBe("SHEET1");
  });

  test("Cannot create a sheet with a position > length of sheets", () => {
    const model = new Model();
    expect(createSheet(model, { sheetId: "42", position: 54, name: "S42" })).toBeCancelledBecause(
      CommandResult.WrongSheetPosition
    );
  });

  test("Cannot create a sheet with a negative position", () => {
    const model = new Model();
    expect(createSheet(model, { sheetId: "42", position: -1, name: "S42" })).toBeCancelledBecause(
      CommandResult.WrongSheetPosition
    );
  });

  test("Name is correctly generated when creating a sheet without given name", () => {
    const model = new Model();
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet1");

    createSheet(model, { sheetId: "42", activate: true });
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet2");
    createSheet(model, { sheetId: "43", activate: true });
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet3");
    deleteSheet(model, "42");
    expect(model.getters.getSheetIds().map(model.getters.getSheetName)[0]).toBe("Sheet1");
    expect(model.getters.getSheetIds().map(model.getters.getSheetName)[1]).toBe("Sheet3");
    createSheet(model, { sheetId: "44", activate: true });
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet2");
  });

  test("Cannot delete an invalid sheet", async () => {
    const model = new Model();
    expect(deleteSheet(model, "invalid")).toBeCancelledBecause(CommandResult.InvalidSheetId);
  });

  test("Cannot create a sheet with an already existent id", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    expect(
      createSheetWithName(
        model,
        {
          sheetId,
          position: 1,
        },
        "newSheet"
      )
    ).toBeCancelledBecause(CommandResult.DuplicatedSheetId);
  });

  test("Cannot delete an invalid sheet; confirmation", async () => {
    const model = new Model();
    expect(deleteSheet(model, "invalid")).toBeCancelledBecause(CommandResult.InvalidSheetId);
  });

  test("can read a value in same sheet", () => {
    const model = new Model();
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet1");

    setCellContent(model, "A1", "3");
    setCellContent(model, "A2", "=Sheet1!A1");

    expect(getEvaluatedCell(model, "A2").value).toBe(3);
  });

  test("can read a value in another sheet", () => {
    const model = new Model();
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet1");

    setCellContent(model, "A1", "3");
    createSheet(model, { sheetId: "42", activate: true });
    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("Sheet2");
    setCellContent(model, "A1", "=Sheet1!A1");
    expect(getEvaluatedCell(model, "A1").value).toBe(3);
  });

  test("show #ERROR if invalid sheet name in content", () => {
    const model = new Model();
    setCellContent(model, "A1", "=Sheet133!A1");

    expect(getEvaluatedCell(model, "A1").value).toBe("#REF");
  });

  test("does not throw if invalid sheetId", () => {
    const model = new Model();
    setCellContent(model, "A1", "hello");
    expect(getCell(model, "A1", "invalidSheetId")!).toBe(undefined);
  });

  test("delete then create a sheet with the same id", () => {
    const model = new Model();
    const newSheetId = "42";
    createSheet(model, { sheetId: newSheetId });
    setCellContent(model, "A1", "hello", newSheetId);
    deleteSheet(model, newSheetId);
    createSheet(model, { sheetId: newSheetId });
    expect(getCell(model, "A1", newSheetId)).toBeUndefined();
    expect(model.exportData().sheets[1].cells).toEqual({});
  });

  test("cannot activate an invalid sheet", () => {
    const model = new Model();
    expect(activateSheet(model, "INVALID_ID")).toBeCancelledBecause(CommandResult.InvalidSheetId);
  });

  test("cannot activate an hidden sheet", () => {
    const model = new Model();
    createSheet(model, { sheetId: "42", hidden: true });
    expect(activateSheet(model, "42")).toBeCancelledBecause(CommandResult.SheetIsHidden);
  });

  test("evaluating multiple sheets", () => {
    const model = new Model({
      sheets: [
        { name: "ABC", colNumber: 10, rowNumber: 10, cells: { B1: "=DEF!B2" } },
        { name: "DEF", colNumber: 10, rowNumber: 10, cells: { B2: "3" } },
      ],
    });

    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("ABC");
    expect(getEvaluatedCell(model, "B1").value).toBe(3);
  });

  test("evaluating multiple sheets, 2", () => {
    const model = new Model({
      sheets: [
        { name: "ABC", colNumber: 10, rowNumber: 10, cells: { B1: "=DEF!B2" } },
        {
          name: "DEF",
          colNumber: 10,
          rowNumber: 10,
          cells: { B2: "=A4", A4: "3" },
        },
      ],
    });

    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("ABC");
    expect(getEvaluatedCell(model, "B1").value).toBe(3);
  });

  test("evaluating multiple sheets, 3 (with range)", () => {
    const model = new Model({
      sheets: [
        { name: "ABC", colNumber: 10, rowNumber: 10, cells: { B1: "=DEF!B2" } },
        {
          name: "DEF",
          colNumber: 10,
          rowNumber: 10,
          cells: { B2: "=SUM(A1:A5)", A1: "2", A4: "3" },
        },
      ],
    });

    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("ABC");
    expect(getEvaluatedCell(model, "B1").value).toBe(5);
  });

  test("evaluating multiple sheets: cycles", () => {
    const model = new Model({
      sheets: [
        {
          name: "ABC",
          colNumber: 10,
          rowNumber: 10,
          cells: {
            B1: "=DEF!B2",
            C3: "=DEF!C5 + 1",
            C4: "40",
          },
        },
        {
          name: "DEF",
          colNumber: 10,
          rowNumber: 10,
          cells: { B2: "=ABC!B1", C5: "=ABC!C4 + 1" },
        },
      ],
    });

    expect(model.getters.getSheetName(model.getters.getActiveSheetId())).toBe("ABC");
    expect(getEvaluatedCell(model, "B1").value).toBe("#CYCLE");
    expect(getEvaluatedCell(model, "C3").value).toBe(42);
  });

  test("evaluation from one sheet to another no render", () => {
    const model = new Model({
      sheets: [
        {
          name: "small",
          id: "smallId",
          colNumber: 2,
          rowNumber: 2,
          cells: { A2: "=big!A2" },
        },
        {
          name: "big",
          id: "bigId",
          colNumber: 5,
          rowNumber: 5,
          cells: { A1: "23", A2: "=A1" },
        },
      ],
    });
    expect(getEvaluatedCell(model, "A2").value).toBe(23);
  });

  test("cells are updated when dependency in other sheet is updated", () => {
    const model = new Model();
    createSheet(model, { sheetId: "42", activate: true });
    const sheet1 = model.getters.getSheetIds()[0];
    const sheet2 = model.getters.getSheetIds()[1];

    expect(model.getters.getActiveSheetId()).toEqual(sheet2);
    activateSheet(model, sheet1);
    expect(model.getters.getActiveSheetId()).toEqual(sheet1);
    setCellContent(model, "A1", "=Sheet2!A1");
    expect(getCellContent(model, "A1")).toEqual("0");
    activateSheet(model, sheet2);
    setCellContent(model, "A1", "3");
    activateSheet(model, sheet1);
    expect(model.getters.getActiveSheetId()).toEqual(sheet1);
    expect(getCellContent(model, "A1")).toEqual("3");
  });

  test("can move a sheet", () => {
    const model = new Model();
    createSheet(model, { sheetId: "42" });
    const sheet1 = model.getters.getSheetIds()[0];
    const sheet2 = model.getters.getSheetIds()[1];
    const beforeMoveSheet = model.exportData();
    moveSheet(model, 1, sheet1);
    expect(model.getters.getActiveSheetId()).toEqual(sheet1);
    expect(model.getters.getSheetIds()[0]).toEqual(sheet2);
    expect(model.getters.getSheetIds()[1]).toEqual(sheet1);
    undo(model);
    expect(model.getters.getSheetIds()[0]).toEqual(sheet1);
    expect(model.getters.getSheetIds()[1]).toEqual(sheet2);
    expect(model).toExport(beforeMoveSheet);
  });

  test("cannot move the first sheet to left and the last to right", () => {
    const model = new Model();
    createSheet(model, { sheetId: "42" });
    const sheet1 = model.getters.getSheetIds()[0];
    const sheet2 = model.getters.getSheetIds()[1];
    expect(moveSheet(model, -1, sheet1)).toBeCancelledBecause(CommandResult.WrongSheetMove);
    expect(moveSheet(model, 1, sheet2)).toBeCancelledBecause(CommandResult.WrongSheetMove);
  });

  test("Cannot hide a sheet with only one sheet", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }] });
    expect(model.getters.getSheetIds()).toEqual(["sheet0"]);
    expect(hideSheet(model, "sheet0")).toBeCancelledBecause(CommandResult.NotEnoughSheets);
  });

  test("Cannot hide a sheet with only one visible sheet", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }, { id: "sheet1", isVisible: false }] });
    expect(model.getters.getSheetIds()).toEqual(["sheet0", "sheet1"]);
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet0"]);
    expect(hideSheet(model, "sheet0")).toBeCancelledBecause(CommandResult.NotEnoughSheets);
  });

  test("Can hide a sheet", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }] });
    createSheet(model, { sheetId: "sheet1" });
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet0", "sheet1"]);
    expect(model.getters.getActiveSheetId()).toBe("sheet0");
    hideSheet(model, "sheet0");
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet1"]);
    expect(model.getters.getActiveSheetId()).toBe("sheet1");
    expect(model.getters.getSheet("sheet0").isVisible).toBeFalsy();
    undo(model);
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet0", "sheet1"]);
    redo(model);
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet1"]);
  });

  test("Can show a sheet", () => {
    const model = new Model({
      sheets: [
        { id: "sheet0", isVisible: false },
        { id: "sheet1", isVisible: true },
      ],
    });
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet1"]);
    showSheet(model, "sheet0");
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet0", "sheet1"]);
    undo(model);
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet1"]);
    redo(model);
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet0", "sheet1"]);
  });

  test("Can move left a sheet with invisible sheet in between", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }] });
    createSheet(model, { sheetId: "sheet2" });
    createSheet(model, { sheetId: "sheet1" });
    hideSheet(model, "sheet1");
    moveSheet(model, -1, "sheet2");
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet2", "sheet0"]);
  });

  test("Can move a sheet 2 right", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }, { id: "sheet1" }, { id: "sheet2" }] });
    moveSheet(model, 2, "sheet0");
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet1", "sheet2", "sheet0"]);
  });

  test("Can move a sheet 2 left", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }, { id: "sheet1" }, { id: "sheet2" }] });
    moveSheet(model, -2, "sheet2");
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet2", "sheet0", "sheet1"]);
  });

  test("Can move right a sheet with invisible sheet in between", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }] });
    createSheet(model, { sheetId: "sheet2" });
    createSheet(model, { sheetId: "sheet1" });
    hideSheet(model, "sheet1");
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet0", "sheet2"]);
    moveSheet(model, 1, "sheet0");
    expect(model.getters.getVisibleSheetIds()).toEqual(["sheet2", "sheet0"]);
  });

  test("Cannot move left a sheet with invisible sheet to the left", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }] });
    createSheet(model, { sheetId: "sheet2" });
    createSheet(model, { sheetId: "sheet1" });
    hideSheet(model, "sheet0");
    expect(moveSheet(model, -1, "sheet1")).toBeCancelledBecause(CommandResult.WrongSheetMove);
  });

  test("Cannot move right a sheet with invisible sheet to the right", () => {
    const model = new Model({ sheets: [{ id: "sheet0" }] });
    createSheet(model, { sheetId: "sheet2" });
    createSheet(model, { sheetId: "sheet1" });
    hideSheet(model, "sheet2");
    expect(moveSheet(model, 1, "sheet1")).toBeCancelledBecause(CommandResult.WrongSheetMove);
  });

  test("Can rename a sheet", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    const name = "NEW_NAME";
    renameSheet(model, sheetId, name);
    expect(
      model.getters.getSheetName(model.getters.getSheetIds().find((s) => s === sheetId)!)
    ).toBe(name);
  });

  test("Cannot rename an invalid sheet", async () => {
    const model = new Model();
    expect(renameSheet(model, "invalid", "hello")).toBeCancelledBecause(
      CommandResult.InvalidSheetId
    );
  });

  test("New sheet name is trimmed", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    const name = " NEW_NAME   ";
    renameSheet(model, sheetId, name);
    expect(
      model.getters.getSheetName(model.getters.getSheetIds().find((s) => s === sheetId)!)
    ).toBe("NEW_NAME");
  });

  test("Cannot rename a sheet with existing name", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    const name = "NEW_NAME";
    createSheetWithName(model, { sheetId: "42" }, name);
    expect(renameSheet(model, sheetId, name)).toBeCancelledBecause(
      CommandResult.DuplicatedSheetName
    );
    expect(renameSheet(model, sheetId, "new_name")).toBeCancelledBecause(
      CommandResult.DuplicatedSheetName
    );
    expect(renameSheet(model, sheetId, "new_name ")).toBeCancelledBecause(
      CommandResult.DuplicatedSheetName
    );
  });

  test("Cannot rename a sheet without name", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    expect(
      //@ts-ignore undefined is not a string
      renameSheet(model, sheetId, undefined)
    ).toBeCancelledBecause(CommandResult.MissingSheetName);
    expect(renameSheet(model, sheetId, "    ")).toBeCancelledBecause(
      CommandResult.MissingSheetName
    );
  });

  test("Sheet reference are correctly updated", () => {
    const model = new Model();
    const name = "NEW_NAME";
    const sheet1 = model.getters.getActiveSheetId();
    setCellContent(model, "A1", "=NEW_NAME!A1");
    createSheetWithName(model, { sheetId: "42", activate: true }, name);
    const sheet2 = model.getters.getActiveSheetId();
    setCellContent(model, "A1", "42");
    const nextName = "NEXT NAME";
    renameSheet(model, sheet2, nextName);
    activateSheet(model, sheet1);
    expect(getCellText(model, "A1")).toBe("='NEXT NAME'!A1");
    undo(model); // Activate Sheet
    undo(model); // Rename sheet
    activateSheet(model, sheet1);
    expect(getCellText(model, "A1")).toBe("=NEW_NAME!A1");
  });

  test("Cells have the correct value after rename sheet", () => {
    const model = new Model();
    const name = "NEW_NAME";
    const sheet2 = "42";
    createSheetWithName(model, { sheetId: sheet2 }, name);
    setCellContent(model, "A1", "=NEW_NAME!A1");
    setCellContent(model, "A1", "24", sheet2);
    const nextName = "NEXT NAME";
    renameSheet(model, sheet2, nextName);
    expect(getCellText(model, "A1")).toBe("='NEXT NAME'!A1");
    expect(getEvaluatedCell(model, "A1").value).toBe(24);
  });

  test("tryGetSheetName with an existing sheet", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    expect(model.getters.tryGetSheetName(sheetId)).toBe("Sheet1");
  });

  test("tryGetSheetName with a sheet which does not exist", () => {
    const model = new Model();
    expect(model.getters.tryGetSheetName("Sheet999")).toBeUndefined();
  });

  test("Can duplicate a sheet", () => {
    const model = new Model();
    const name = `Copy of ${model.getters.getSheetIds().map(model.getters.getSheetName)}`;
    duplicateSheet(model);
    const sheetIds = model.getters.getSheetIds();
    expect(sheetIds).toHaveLength(2);
    expect(model.getters.getSheetName(sheetIds[sheetIds.length - 1])).toBe(name);
    undo(model);
    expect(model.getters.getSheetIds()).toHaveLength(1);
    redo(model);
    expect(model.getters.getSheetIds()).toHaveLength(2);
  });

  test("Duplicate a sheet does not make the newly created active", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    duplicateSheet(model, sheetId);
    expect(model.getters.getActiveSheetId()).toBe(sheetId);
  });

  test("Properties of sheet are correctly duplicated", () => {
    const model = new Model({
      sheets: [
        {
          colNumber: 5,
          rowNumber: 5,
          merges: ["B1:C2"],
          conditionalFormats: [
            {
              id: "1",
              ranges: ["A1:A2"],
              rule: {
                values: ["42"],
                operator: "isEqual",
                type: "CellIsRule",
                style: { fillColor: "orange" },
              },
            },
          ],
        },
      ],
    });
    const sheetId = model.getters.getActiveSheetId();
    setCellContent(model, "A1", "42");
    duplicateSheet(model, sheetId);
    expect(model.getters.getSheetIds()).toHaveLength(2);
    const newSheet = model.getters.getSheetIds()[1];
    activateSheet(model, newSheet);
    expect(getCellContent(model, "A1")).toBe("42");
    expect(model.getters.getNumberCols(model.getters.getActiveSheetId())).toBe(5);
    expect(model.getters.getNumberRows(model.getters.getActiveSheetId())).toBe(5);
    expect(getStyle(model, "A1", newSheet)).toEqual({
      fillColor: "orange",
    });
  });

  test("CFs of sheets are correctly duplicated", () => {
    const model = new Model({
      sheets: [
        {
          colNumber: 5,
          rowNumber: 5,
          conditionalFormats: [
            {
              id: "1",
              ranges: ["A1:A2"],
              rule: {
                values: ["42"],
                operator: "isEqual",
                type: "CellIsRule",
                style: { fillColor: "orange" },
              },
            },
          ],
        },
      ],
    });
    const sheetId = model.getters.getActiveSheetId();
    setCellContent(model, "A1", "42");
    duplicateSheet(model, sheetId);
    expect(model.getters.getSheetIds()).toHaveLength(2);
    const newSheetId = model.getters.getSheetIds()[1];
    activateSheet(model, newSheetId);
    expect(getCellContent(model, "A1")).toBe("42");
    expect(getStyle(model, "A1", newSheetId)).toEqual({
      fillColor: "orange",
    });
    expect(model.getters.getConditionalFormats(newSheetId)).toHaveLength(1);
    addEqualCf(model, "A1:A2", { fillColor: "blue" }, "42", "1");
    expect(getStyle(model, "A1", newSheetId)).toEqual({ fillColor: "blue" });
    expect(model.getters.getConditionalFormats(newSheetId)).toHaveLength(1);
    activateSheet(model, sheetId);
    expect(getStyle(model, "A1", sheetId)).toEqual({
      fillColor: "orange",
    });
    expect(model.getters.getConditionalFormats(newSheetId)).toHaveLength(1);
  });

  test("Cells are correctly duplicated", () => {
    const model = new Model({
      sheets: [{ colNumber: 5, rowNumber: 5, cells: { A1: "42" } }],
    });
    const sheetId = model.getters.getActiveSheetId();
    duplicateSheet(model, sheetId);
    expect(model.getters.getSheetIds()).toHaveLength(2);
    const newSheet = model.getters.getSheetIds()[1];
    activateSheet(model, newSheet);
    expect(getCellContent(model, "A1")).toBe("42");
    setCellContent(model, "A1", "24");
    expect(getCellContent(model, "A1")).toBe("24");
    activateSheet(model, sheetId);
    expect(getCellContent(model, "A1")).toBe("42");
  });

  test("Cells formatted by their column keep their format when duplicated", () => {
    const model = new Model();
    setFormat(model, "A1:A100", "@");
    setCellContent(model, "A1", "001");
    expect(getCellText(model, "A1", model.getters.getActiveSheetId())).toBe("001");
    duplicateSheet(model, model.getters.getActiveSheetId(), "duplicated");
    expect(getCellText(model, "A1", "duplicated")).toBe("001");
    expect(getCell(model, "A1", "duplicated")?.format).not.toBeDefined();
  });

  test("Figures of Charts are correctly duplicated", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    createChart(
      model,
      {
        type: "bar",
        ...toChartDataSource({
          dataSets: [{ dataRange: "Sheet1!B1:B4" }],
          labelRange: "Sheet1!A2:A4",
        }),
      },
      "uuid",
      undefined,
      { size: { height: 335, width: 536 }, figureId: "figureId" }
    );
    duplicateSheet(model, sheetId, "42");
    updateFigure(model, {
      sheetId: sheetId,
      figureId: "figureId",
      offset: { x: 40, y: 0 },
      col: 0,
      row: 0,
    });

    const figure1 = model.getters.getFigures(sheetId);
    const figure2 = model.getters.getFigures("42");
    expect(figure1).toEqual([
      {
        height: 335,
        id: "figureId",
        tag: "chart",
        width: 536,
        col: 0,
        row: 0,
        offset: { x: 40, y: 0 },
      },
    ]);
    expect(figure2).toMatchObject([
      {
        height: 335,
        tag: "chart",
        width: 536,
        col: 0,
        row: 0,
        offset: { x: 0, y: 0 },
      },
    ]);
  });

  test("Cols and Rows are correctly duplicated", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    duplicateSheet(model, sheetId);
    expect(model.getters.getSheetIds()).toHaveLength(2);
    resizeColumns(model, ["A"], 1);
    resizeRows(model, [0], 1);
    const newSheet = model.getters.getSheetIds()[1];
    activateSheet(model, newSheet);
    expect(model.getters.getColSize(model.getters.getActiveSheetId(), 0)).not.toBe(1);
    expect(model.getters.getRowSize(model.getters.getActiveSheetId(), 0)).not.toBe(1);
  });

  test("Merges are correctly duplicated", () => {
    const model = new Model({ sheets: [{ colNumber: 5, rowNumber: 5, merges: ["A1:A2"] }] });
    const sheetId = model.getters.getActiveSheetId();
    duplicateSheet(model, sheetId);
    expect(model.getters.getSheetIds()).toHaveLength(2);
    unMerge(model, "A1:A2");
    const newSheet = model.getters.getSheetIds()[1];
    activateSheet(model, newSheet);
    expect(model.exportData().sheets[0].merges).toHaveLength(0);
    expect(model.exportData().sheets[1].merges).toHaveLength(1);
  });

  test("cannot duplicate a sheet twice with the same new id", () => {
    const model = new Model();
    const firstSheetId = model.getters.getActiveSheetId();
    const duplicatedSheetId = "new-sheet-id";
    duplicateSheet(model, firstSheetId, duplicatedSheetId);
    const result = duplicateSheet(model, firstSheetId, duplicatedSheetId);
    expect(result).toBeCancelledBecause(CommandResult.DuplicatedSheetId);
  });

  test("cannot duplicate a sheet twice with the same new name", () => {
    const model = new Model();
    const firstSheetId = model.getters.getActiveSheetId();
    const duplicatedSheetName = "Copy of Sheet1";
    duplicateSheet(model, firstSheetId, "42", duplicatedSheetName);
    const result = duplicateSheet(model, firstSheetId, "24", duplicatedSheetName);
    expect(result).toBeCancelledBecause(CommandResult.DuplicatedSheetName);
  });

  test("Can delete the active sheet", () => {
    const model = new Model();
    const sheet1 = model.getters.getActiveSheetId();
    createSheet(model, { sheetId: "42", activate: true });
    const sheet2 = model.getters.getActiveSheetId();
    deleteSheet(model, sheet2);
    expect(model.getters.getSheetIds()).toHaveLength(1);
    expect(model.getters.getSheetIds()[0]).toEqual(sheet1);
    expect(model.getters.getActiveSheetId()).toEqual(sheet1);
    undo(model);
    expect(model.getters.getSheetIds()).toHaveLength(2);
    expect(model.getters.getActiveSheetId()).toEqual(sheet1);
    redo(model);
    expect(model.getters.getSheetIds()).toHaveLength(1);
    expect(model.getters.getActiveSheetId()).toEqual(sheet1);
  });

  test("Can delete the first sheet (active)", () => {
    const model = new Model();
    const sheet1 = model.getters.getActiveSheetId();
    const sheet2 = "Sheet2";
    createSheet(model, { sheetId: sheet2 });
    setCellContent(model, "A1", "Hello in Sheet2", sheet2);
    deleteSheet(model, sheet1);
    expect(model.getters.getActiveSheetId()).toBe(sheet2);
    expect(getCellContent(model, "A1")).toBe("Hello in Sheet2");
  });

  test("Can delete a non-active sheet", () => {
    const model = new Model();
    const sheet1 = model.getters.getActiveSheetId();
    createSheet(model, { sheetId: "42", activate: true });
    const sheet2 = model.getters.getSheetIds()[1];
    deleteSheet(model, sheet1);
    expect(model.getters.getSheetIds()).toHaveLength(1);
    expect(model.getters.getSheetIds()[0]).toEqual(sheet2);
    expect(model.getters.getActiveSheetId()).toEqual(sheet2);
  });

  test("Cannot delete sheet if there is only one", () => {
    const model = new Model();
    expect(deleteSheet(model, model.getters.getActiveSheetId())).toBeCancelledBecause(
      CommandResult.NotEnoughSheets
    );
  });

  test("Cannot delete sheet if it is the last visible one", () => {
    const model = new Model();
    createSheet(model, { sheetId: "Sheet2" });
    hideSheet(model, "Sheet2");
    expect(deleteSheet(model, "Sheet1")).toBeCancelledBecause(CommandResult.NotEnoughSheets);
  });

  test("Can undo-redo a sheet deletion", () => {
    const model = new Model();
    const sheetName = "newSheetName";
    createSheet(model, { sheetId: "42", name: sheetName });
    testUndoRedo(model, expect, "DELETE_SHEET", { sheetId: "42", sheetName });
  });

  test("Can undo-redo a sheet renaming", () => {
    const model = new Model();
    testUndoRedo(model, expect, "RENAME_SHEET", {
      sheetId: model.getters.getActiveSheetId(),
      newName: "New name",
    });
  });

  test("Can undo-redo a sheet duplication", () => {
    const model = new Model();
    testUndoRedo(model, expect, "DUPLICATE_SHEET", {
      sheetIdTo: "42",
      sheetId: model.getters.getActiveSheetId(),
      sheetNameTo: "Copy of Sheet1",
    });
  });

  test("Sheet reference are correctly marked as #REF on sheet deletion", () => {
    const model = new Model();
    const name = "NEW_NAME";
    const sheet1 = model.getters.getActiveSheetId();
    createSheetWithName(model, { sheetId: "sheet2", activate: true }, name);
    const sheet2 = model.getters.getActiveSheetId();

    setCellContent(model, "A1", "=NEW_NAME!A1", sheet1);
    setCellContent(model, "A1", "42");

    expect(getCellText(model, "A1", sheet1)).toBe("=NEW_NAME!A1");
    expect(getEvaluatedCell(model, "A1", sheet1).value).toBe(42);

    deleteSheet(model, sheet2);
    expect(getCellText(model, "A1")).toBe("=#REF");
    expect(getEvaluatedCell(model, "A1").value).toBe("#REF");

    undo(model);
    activateSheet(model, sheet1);
    expect(getCellText(model, "A1")).toBe("=NEW_NAME!A1");
    expect(getEvaluatedCell(model, "A1").value).toBe(42);
  });

  test("UPDATE_CELL_POSITION remove the old position if exist", () => {
    const model = new Model();
    setCellContent(model, "A1", "test");
    const cell = getCell(model, "A1")!;
    model.dispatch("UPDATE_CELL_POSITION", {
      sheetId: model.getters.getActiveSheetId(),
      col: 1,
      row: 1,
      cellId: cell.id,
    });
    const sheet = model.getters.getActiveSheet();
    expect(sheet.rows[0].cells[0]).toBeUndefined();
    expect(sheet.rows[1].cells[1]).toBe(cell.id);
    expect(model.getters.getCellPosition(cell.id)).toEqual({
      col: 1,
      row: 1,
      sheetId: model.getters.getActiveSheetId(),
    });
  });

  test("Cannot remove more columns/rows than there are inside the sheet", () => {
    const model = new Model({ sheets: [{ colNumber: 3, rowNumber: 3 }] });
    expect(deleteRows(model, [0, 1, 2])).toBeCancelledBecause(CommandResult.NotEnoughElements);
    expect(deleteColumns(model, ["A", "B", "C"])).toBeCancelledBecause(
      CommandResult.NotEnoughElements
    );
  });

  test("Cannot remove all the non-hidden columns/rows", () => {
    const model = new Model({ sheets: [{ colNumber: 4, rowNumber: 4 }] });
    hideRows(model, [1, 3]);
    hideColumns(model, ["B", "D"]);

    expect(deleteRows(model, [0, 2])).toBeCancelledBecause(CommandResult.NotEnoughElements);
    expect(deleteRows(model, [0, 1, 2])).toBeCancelledBecause(CommandResult.NotEnoughElements);

    expect(deleteColumns(model, ["A", "C"])).toBeCancelledBecause(CommandResult.NotEnoughElements);
    expect(deleteColumns(model, ["A", "B", "C"])).toBeCancelledBecause(
      CommandResult.NotEnoughElements
    );
  });

  test("Cannot have all rows/columns hidden at once", () => {
    const model = new Model({
      sheets: [{ colNumber: 1, rowNumber: 4, rows: { 2: { isHidden: true } } }],
    });
    expect(hideRows(model, [0, 1, 3])).toBeCancelledBecause(CommandResult.TooManyHiddenElements);
  });

  test("Can set the grid lines visibility", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    expect(model.getters.getGridLinesVisibility(sheetId)).toBe(true);
    setGridLinesVisibility(model, false);
    expect(model.getters.getGridLinesVisibility(sheetId)).toBe(false);
    setGridLinesVisibility(model, true);
    expect(model.getters.getGridLinesVisibility(sheetId)).toBe(true);
  });

  test("Dispatch set the grid lines visibility on invalid sheet", () => {
    const model = new Model();
    const sheetId = "invalid";
    expect(setGridLinesVisibility(model, false, sheetId)).toBeCancelledBecause(
      CommandResult.InvalidSheetId
    );
  });

  test("Can undo/redo grid lines visibility", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    expect(model.getters.getGridLinesVisibility(sheetId)).toBe(true);
    setGridLinesVisibility(model, false);
    expect(model.getters.getGridLinesVisibility(sheetId)).toBe(false);
    undo(model);
    expect(model.getters.getGridLinesVisibility(sheetId)).toBe(true);
    redo(model);
    expect(model.getters.getGridLinesVisibility(sheetId)).toBe(false);
  });

  test("isEmpty getter", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    setCellContent(model, "A1", "hello");
    expect(model.getters.isEmpty(sheetId, toZone("A1"))).toBe(false);
    expect(model.getters.isEmpty(sheetId, toZone("A1:A2"))).toBe(false);
    expect(model.getters.isEmpty(sheetId, toZone("A2"))).toBe(true);
    expect(model.getters.isEmpty(sheetId, toZone("A2:A3"))).toBe(true);
    merge(model, "A1:A2");
    expect(model.getters.isEmpty(sheetId, toZone("A2"))).toBe(true);
    expect(model.getters.isEmpty(sheetId, toZone("A2:A3"))).toBe(true);
  });

  test.each(["Sheet", "My sheet"])("getSheetIdByName", (name) => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    renameSheet(model, sheetId, name);
    expect(model.getters.getSheetIdByName(name)).toBe(sheetId);
    expect(model.getters.getSheetIdByName(`'${name}'`)).toBe(sheetId);
    expect(model.getters.getSheetIdByName(getCanonicalSymbolName(name))).toBe(sheetId);
  });

  test("getSheetIdByName with invalid name", () => {
    const model = new Model();
    expect(model.getters.getSheetIdByName("this name does not exist")).toBeUndefined();
  });

  test("getSheetIdByName works with non-matching case", () => {
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    renameSheet(model, sheetId, "Sheet1");
    expect(model.getters.getSheetIdByName("shEeT1")).toBeDefined();
  });

  test("Can freeze second to last column", () => {
    const model = new Model({ sheets: [{ colNumber: 10, rowNumber: 10 }] });
    const sheetId = model.getters.getActiveSheetId();
    freezeColumns(model, 9);
    expect(model.getters.getPaneDivisions(sheetId)).toEqual({
      xSplit: 9,
      ySplit: 0,
    });
  });

  test("Can freeze second to last row", () => {
    const model = new Model({ sheets: [{ colNumber: 10, rowNumber: 10 }] });
    const sheetId = model.getters.getActiveSheetId();
    freezeRows(model, 9);
    expect(model.getters.getPaneDivisions(sheetId)).toEqual({
      xSplit: 0,
      ySplit: 9,
    });
  });

  test("Cannot freeze the last column or row", () => {
    const model = new Model({ sheets: [{ colNumber: 10, rowNumber: 10 }] });
    expect(freezeColumns(model, 10)).toBeCancelledBecause(CommandResult.InvalidFreezeQuantity);
    expect(freezeRows(model, 10)).toBeCancelledBecause(CommandResult.InvalidFreezeQuantity);
  });

  test("Cannot freeze 0 column or row", () => {
    const model = new Model();
    expect(freezeColumns(model, 0)).toBeCancelledBecause(CommandResult.InvalidFreezeQuantity);
    expect(freezeRows(model, 0)).toBeCancelledBecause(CommandResult.InvalidFreezeQuantity);
  });

  test("Cannot freeze column/row outside of the sheet", () => {
    const model = new Model({ sheets: [{ colNumber: 10, rowNumber: 10 }] });
    expect(freezeColumns(model, 11)).toBeCancelledBecause(CommandResult.InvalidFreezeQuantity);
    expect(freezeRows(model, 12)).toBeCancelledBecause(CommandResult.InvalidFreezeQuantity);
  });

  test("Cannot delete all non-frozen columns/rows when frozen columns/rows exist", () => {
    const model = new Model({ sheets: [{ colNumber: 10, rowNumber: 10 }] });
    const sheetId = model.getters.getActiveSheetId();
    freezeColumns(model, 5, sheetId);
    freezeRows(model, 5, sheetId);

    expect(deleteRows(model, [5, 6, 7, 8, 9])).toBeCancelledBecause(
      CommandResult.NotEnoughElements
    );

    expect(deleteColumns(model, ["F", "G", "H", "I", "J"])).toBeCancelledBecause(
      CommandResult.NotEnoughElements
    );
  });

  test("Cannot delete non-existing columns", () => {
    const model = new Model({ sheets: [{ colNumber: 3, rowNumber: 3 }] });
    const sheetId = model.getters.getActiveSheetId();
    let result = deleteColumns(model, [1, 2, 12].map(numberToLetters));
    expect(result).toBeCancelledBecause(CommandResult.InvalidHeaderIndex);
    result = deleteColumns(model, [1, 3].map(numberToLetters));
    expect(result).toBeCancelledBecause(CommandResult.InvalidHeaderIndex);

    deleteColumns(model, [1, 2].map(numberToLetters));
    expect(model.getters.getNumberCols(sheetId)).toBe(1);
  });

  test("Cannot delete non-existing rows", () => {
    const model = new Model({ sheets: [{ colNumber: 3, rowNumber: 3 }] });
    const sheetId = model.getters.getActiveSheetId();
    let result = deleteRows(model, [1, 2, 26]);
    expect(result).toBeCancelledBecause(CommandResult.InvalidHeaderIndex);
    result = deleteRows(model, [1, 3]);
    expect(result).toBeCancelledBecause(CommandResult.InvalidHeaderIndex);

    deleteRows(model, [1, 2]);
    expect(model.getters.getNumberRows(sheetId)).toBe(1);
  });

  test("Cannot add cols/row to indexes out of the sheet", () => {
    const model = new Model({ sheets: [{ colNumber: 3, rowNumber: 3 }] });
    expect(addColumns(model, "after", "Z", 1)).toBeCancelledBecause(
      CommandResult.InvalidHeaderIndex
    );
    expect(addColumns(model, "after", "D", 1)).toBeCancelledBecause(
      CommandResult.InvalidHeaderIndex
    );
    expect(addRows(model, "after", 3, 1)).toBeCancelledBecause(CommandResult.InvalidHeaderIndex);
    expect(addRows(model, "after", 20, 1)).toBeCancelledBecause(CommandResult.InvalidHeaderIndex);
  });

  test("Cannot add wrong quantity of cols/row", () => {
    const model = new Model();
    expect(addColumns(model, "after", "A", 0)).toBeCancelledBecause(CommandResult.InvalidQuantity);
    expect(addRows(model, "after", 0, -1)).toBeCancelledBecause(CommandResult.InvalidQuantity);
  });
  test("GetUnboundedZone works as expected > Range without any full col/row", () => {
    const model = new Model({ sheets: [{ colNumber: 10, rowNumber: 10 }] });
    const sheetId = model.getters.getActiveSheetId();
    const zone = toZone("A1:E5");
    expect(model.getters.getUnboundedZone(sheetId, zone)).toEqual(zone);
  });

  test("GetUnboundedZone works as expected > Range with a full row", () => {
    const model = new Model({ sheets: [{ colNumber: 10, rowNumber: 10 }] });
    const sheetId = model.getters.getActiveSheetId();
    const zone = toZone("A1:A10");
    expect(model.getters.getUnboundedZone(sheetId, zone)).toEqual({ ...zone, bottom: undefined });
  });

  test("GetUnboundedZone works as expected > Range with a full col", () => {
    const model = new Model({ sheets: [{ colNumber: 10, rowNumber: 10 }] });
    const sheetId = model.getters.getActiveSheetId();
    const zone = toZone("A1:J1");
    expect(model.getters.getUnboundedZone(sheetId, zone)).toEqual({ ...zone, right: undefined });
  });

  test.each<string>(["A1:Z", "A2:Z", "B2:26", "B1:26", "A:A", "A:A3"])(
    "GetUnboundedZone : Unbounded range '%s' is unaffected",
    (xc) => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();
      const zone = toUnboundedZone(xc);
      expect(model.getters.getUnboundedZone(sheetId, zone)).toEqual(zone);
    }
  );

  test.each(TEST_COMMANDS_TARGET_DEPENDENT)("Cannot dispatch %s with empty Target", (cmd) => {
    if (!("target" in cmd)) {
      return;
    }
    cmd.target = [];
    const model = new Model();
    const result = model.dispatch(cmd.type, cmd);
    expect(result.reasons).toContain(CommandResult.EmptyTarget);
  });

  test.each(TEST_COMMANDS_RANGE_DEPENDENT)("Cannot dispatch %s with empty ranges", (cmd) => {
    if (!("ranges" in cmd)) {
      return;
    }
    cmd.ranges = [];
    const model = new Model();
    const result = model.dispatch(cmd.type, cmd);
    expect(result.reasons).toContain(CommandResult.EmptyRange);
  });

  describe("Sheet tab color", () => {
    test("Can change a sheet tab color", () => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();

      colorSheetTab(model, sheetId, "#FF0000");
      expect(model.getters.getSheet(sheetId).color).toBe("#FF0000");

      colorSheetTab(model, sheetId, undefined);
      expect(model.getters.getSheet(sheetId).color).toBe(undefined);

      undo(model);
      expect(model.getters.getSheet(sheetId).color).toBe("#FF0000");

      redo(model);
      expect(model.getters.getSheet(sheetId).color).toBe(undefined);
    });

    test("Cannot give an invalid color to a sheet tab", () => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();
      expect(colorSheetTab(model, sheetId, "#PPP")).toBeCancelledBecause(
        CommandResult.InvalidColor
      );
    });

    test("Can export and import sheet tab colors", () => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();

      colorSheetTab(model, sheetId, "#FF0000");
      const exported = model.exportData();
      expect(exported.sheets[0].color).toBe("#FF0000");

      const newModel = new Model(exported);
      expect(newModel.getters.getSheet(sheetId).color).toBe("#FF0000");
    });
  });

  describe("Sheet background color", () => {
    test("Can change a sheet background color", () => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();

      setSheetBackground(model, "#FF0000");
      expect(model.getters.getSheet(sheetId).backgroundColor).toBe("#FF0000");

      setSheetBackground(model, undefined);
      expect(model.getters.getSheet(sheetId).backgroundColor).toBe(undefined);

      undo(model);
      expect(model.getters.getSheet(sheetId).backgroundColor).toBe("#FF0000");

      redo(model);
      expect(model.getters.getSheet(sheetId).backgroundColor).toBe(undefined);
    });

    test("Changing the sheet background keeps the existing cell backgrounds", () => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();

      setFormatting(model, "A1", { fillColor: "#00FF00" });

      setSheetBackground(model, "#FF0000");
      expect(model.getters.getSheet(sheetId).backgroundColor).toBe("#FF0000");
      expect(getCellStyle(model, "A1")).toEqual({ fillColor: "#00FF00" });
    });

    test("Cannot give an invalid color to a sheet background", () => {
      const model = new Model();
      expect(setSheetBackground(model, "#PPP")).toBeCancelledBecause(CommandResult.InvalidColor);
    });

    test("Can export and import sheet background colors", () => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();

      setSheetBackground(model, "#FF0000");
      const exported = model.exportData();
      expect(exported.sheets[0].backgroundColor).toBe("#FF0000");

      const newModel = new Model(exported);
      expect(newModel.getters.getSheet(sheetId).backgroundColor).toBe("#FF0000");
    });
  });

  describe("Sheet protection", () => {
    test("Can lock/unlock a sheet", () => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();

      lockSheet(model, sheetId);
      expect(model.getters.getSheet(sheetId).isLocked).toBe(true);
      unlockSheet(model, sheetId);
      expect(model.getters.getSheet(sheetId).isLocked).toBe(false);
    });

    test("Duplicating a locked sheet creates an unlocked copy", () => {
      const model = new Model();
      createSheet(model, { name: "Another sheet", position: 0 });
      const sheetId = model.getters.getActiveSheetId();
      lockSheet(model);
      const result = duplicateSheet(model, sheetId, "Duplicated");
      expect(result).toBeSuccessfullyDispatched();
      const newSheet = model.getters.getSheet("Duplicated");
      expect(newSheet).toBeDefined();
      expect(newSheet?.isLocked).toBe(false);
    });
  });

  test("Cannot create a sheet with an empty name", () => {
    const model = new Model();
    expect(createSheet(model, { sheetId: "new-sheet", name: "" })).toBeCancelledBecause(
      CommandResult.MissingSheetName
    );
    expect(createSheet(model, { sheetId: "new-sheet", name: "   " })).toBeCancelledBecause(
      CommandResult.MissingSheetName
    );
  });

  test("Deprecation warning on legacy commands that miss sheet name", () => {
    const spy = jest.spyOn(console, "warn").mockImplementation(); // Avoid unwanted logs spam
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    // @ts-ignore -- Testing legacy commands without sheet Name
    let result = model.dispatch("CREATE_SHEET", { sheetId: "new-sheet", position: 0 });
    expect(result).toBeSuccessfullyDispatched();
    expect(spy).toHaveBeenCalled();

    // @ts-ignore
    result = model.dispatch("DELETE_SHEET", { sheetId: "new-sheet" });
    expect(result).toBeSuccessfullyDispatched();
    expect(spy).toHaveBeenCalledTimes(2);

    // @ts-ignore
    result = model.dispatch("ADD_COLUMNS_ROWS", {
      sheetId,
      dimension: "COL",
      base: 0,
      quantity: 1,
    });
    expect(result).toBeSuccessfullyDispatched();
    expect(spy).toHaveBeenCalledTimes(3);

    // @ts-ignore
    result = model.dispatch("REMOVE_COLUMNS_ROWS", {
      sheetId,
      dimension: "ROW",
      elements: [1],
    });
    expect(result).toBeSuccessfullyDispatched();
    expect(spy).toHaveBeenCalledTimes(4);

    // @ts-ignore
    result = model.dispatch("MOVE_RANGES", {
      target: target("A1"),
      sheetId,
      targetSheetId: sheetId,
      col: 1,
      row: 1,
    });
    expect(result).toBeSuccessfullyDispatched();
    expect(spy).toHaveBeenCalledTimes(5);
    spy.mockRestore();
  });

  describe("getCellText", () => {
    test("Repeated character format uses the column font size to fill the cell", () => {
      const model = new Model();
      const sheetId = model.getters.getActiveSheetId();
      const A1 = { sheetId, col: 0, row: 0 };
      setCellContent(model, "A1", "5");
      setFormat(model, "A1", "*-0");

      const textWithDefaultFontSize = model.getters.getCellText(A1, { availableWidth: 300 });
      const newFontSize = DEFAULT_FONT_SIZE * 3;
      // font size set on the cell itself
      setFormatting(model, "A1", { fontSize: newFontSize });
      const textWithCellStyle = model.getters.getCellText(A1, { availableWidth: 300 });
      expect(textWithCellStyle).not.toEqual(textWithDefaultFontSize);
      // same font size, but set on the whole column
      setFormatting(model, "A1", { fontSize: undefined });
      setFormatting(model, zoneToXc(model.getters.getColsZone(sheetId, 0, 0)), {
        fontSize: newFontSize,
      });

      // setFormatting(model, columnA, { fontSize: 30 });
      expect(model.getters.getCellText(A1, { availableWidth: 300 })).toBe(textWithCellStyle);
    });
  });
});
