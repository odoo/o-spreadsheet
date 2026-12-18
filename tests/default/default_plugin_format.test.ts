import { ClipboardPasteTarget, Format, Model, UID, Zone } from "../../src";
import { getClipboardDataPositions } from "../../src/helpers/clipboard/clipboard_helpers";
import { toCartesian, toXC } from "../../src/helpers/coordinates";
import { toZone } from "../../src/helpers/zones";
import { clipboardHandlersRegistries } from "../../src/registries/clipboardHandlersRegistries";
import {
  addColumns,
  addRows,
  clearFormatting,
  deleteCells,
  deleteColumns,
  deleteRows,
  insertCells,
  merge,
  moveColumns,
  moveRows,
  setCellContent,
  unMerge,
} from "../test_helpers";
import { target } from "../test_helpers/helpers";

const DATE_FORMAT = "yy/mm/dd";
const PERCENT_FORMAT = "0%";

const TEST_FORMATS = [DATE_FORMAT, PERCENT_FORMAT];

function getCellFormat(model: Model, xc: string, sheetId: UID = model.getters.getActiveSheetId()) {
  return model.getters.getCellFormat({ sheetId, ...toCartesian(xc) });
}

function setFormat(
  model: Model,
  target: Zone[],
  format: string,
  sheetId = model.getters.getActiveSheetId()
) {
  return model.dispatch("SET_FORMATTING", {
    sheetId,
    target,
    format,
  });
}

describe("Default Plugin: Format", () => {
  let model: Model;
  let sheetId: UID;
  beforeEach(() => {
    model = new Model({
      sheets: [{ id: "sh1", colNumber: 25, rowNumber: 20 }],
    });
    sheetId = model.getters.getActiveSheetId();
  });

  describe.each(TEST_FORMATS)("Format : %s", (format) => {
    test("Can set format on sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], format);
      expect(model.getters.getCells(sheetId).length).toBe(0);
      expect(getCellFormat(model, "A1")).toEqual(format);
      expect(getCellFormat(model, "D5")).toEqual(format);
    });

    test("Can set format on row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 0, 2)], format);
      expect(model.getters.getCells(sheetId).length).toBe(0);
      expect(getCellFormat(model, "A1")).toEqual(format);
      expect(getCellFormat(model, "D2")).toEqual(format);
      expect(getCellFormat(model, "D5")).toBeUndefined();
    });

    test("Can set format on col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 0, 2)], format);
      expect(model.getters.getCells(sheetId).length).toBe(0);
      expect(getCellFormat(model, "A1")).toEqual(format);
      expect(getCellFormat(model, "B5")).toEqual(format);
      expect(getCellFormat(model, "D5")).toBeUndefined();
    });
  });

  describe.each([
    [DATE_FORMAT, PERCENT_FORMAT],
    [PERCENT_FORMAT, PERCENT_FORMAT],
  ])("Defaults Combination", (format1, format2) => {
    test("Row after sheet", () => {
      const sheetFormat = format1;
      const rowFormat = format2;
      setFormat(model, [model.getters.getSheetZone(sheetId)], sheetFormat);
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], rowFormat);
      expect(getCellFormat(model, "A1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "A2")).toEqual(rowFormat);
      expect(getCellFormat(model, "B2")).toEqual(rowFormat);
    });

    test("Row after col", () => {
      const colFormat = format1;
      const rowFormat = format2;
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], colFormat);
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], rowFormat);

      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toEqual(colFormat);
      expect(getCellFormat(model, "A2")).toEqual(rowFormat);
      expect(getCellFormat(model, "B2")).toEqual(rowFormat);
    });

    test("Row after row", () => {
      const rowFormat = format1;
      const rowFormat2 = format2;
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], rowFormat);
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], rowFormat2);

      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toBeUndefined();
      expect(getCellFormat(model, "A2")).toEqual(rowFormat2);
      expect(getCellFormat(model, "B2")).toEqual(rowFormat2);
    });

    test("Row after cell", () => {
      const rowFormat = format2;
      const cellFormat = format1;
      setFormat(model, target("B2"), cellFormat);
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], rowFormat);

      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toBeUndefined();
      expect(getCellFormat(model, "A2")).toEqual(rowFormat);
      expect(getCellFormat(model, "B2")).toEqual(rowFormat);
    });

    test("Col after sheet", () => {
      const sheetFormat = format1;
      const colFormat = format2;
      setFormat(model, [model.getters.getSheetZone(sheetId)], sheetFormat);
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], colFormat);

      expect(getCellFormat(model, "A1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B1")).toEqual(colFormat);
      expect(getCellFormat(model, "A2")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B2")).toEqual(colFormat);
    });

    test("Col after col", () => {
      const colFormat = format1;
      const colFormat2 = format2;
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], colFormat);
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], colFormat2);

      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toEqual(colFormat2);
      expect(getCellFormat(model, "A2")).toBeUndefined();
      expect(getCellFormat(model, "B2")).toEqual(colFormat2);
    });

    test("Col after row", () => {
      const rowFormat = format1;
      const colFormat = format2;
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], rowFormat);
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], colFormat);

      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toEqual(colFormat);
      expect(getCellFormat(model, "A2")).toEqual(rowFormat);
      expect(getCellFormat(model, "B2")).toEqual(colFormat);
    });

    test("Col after cell", () => {
      const colFormat = format2;
      const cellFormat = format1;
      setFormat(model, target("B2"), cellFormat);
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], colFormat);

      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toEqual(colFormat);
      expect(getCellFormat(model, "A2")).toBeUndefined();
      expect(getCellFormat(model, "B2")).toEqual(colFormat);
    });

    test("Sheet after sheet", () => {
      const sheetFormat = format1;
      const sheetFormat2 = format2;
      setFormat(model, [model.getters.getSheetZone(sheetId)], sheetFormat);
      setFormat(model, [model.getters.getSheetZone(sheetId)], sheetFormat2);

      expect(getCellFormat(model, "A1")).toEqual(sheetFormat2);
      expect(getCellFormat(model, "B1")).toEqual(sheetFormat2);
      expect(getCellFormat(model, "A2")).toEqual(sheetFormat2);
      expect(getCellFormat(model, "B2")).toEqual(sheetFormat2);
    });

    test("Sheet after col", () => {
      const colFormat = format1;
      const sheetFormat = format2;
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], colFormat);
      setFormat(model, [model.getters.getSheetZone(sheetId)], sheetFormat);

      expect(getCellFormat(model, "A1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "A2")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B2")).toEqual(sheetFormat);
    });

    test("Sheet after row", () => {
      const rowFormat = format1;
      const sheetFormat = format2;
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], rowFormat);
      setFormat(model, [model.getters.getSheetZone(sheetId)], sheetFormat);

      expect(getCellFormat(model, "A1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "A2")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B2")).toEqual(sheetFormat);
    });

    test("Sheet after cell", () => {
      const cellFormat = format1;
      const sheetFormat = format2;
      setFormat(model, target("B2"), cellFormat);
      setFormat(model, [model.getters.getSheetZone(sheetId)], sheetFormat);

      expect(getCellFormat(model, "A1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "A2")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B2")).toEqual(sheetFormat);
    });

    test("Cell after sheet", () => {
      const sheetFormat = format1;
      const cellFormat = format2;
      setFormat(model, [model.getters.getSheetZone(sheetId)], sheetFormat);
      setFormat(model, target("B2"), cellFormat);

      expect(getCellFormat(model, "A1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B1")).toEqual(sheetFormat);
      expect(getCellFormat(model, "A2")).toEqual(sheetFormat);
      expect(getCellFormat(model, "B2")).toEqual(cellFormat);
    });

    test("Cell after col", () => {
      const colFormat = format1;
      const cellFormat = format2;
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], colFormat);
      setFormat(model, target("B2"), cellFormat);

      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toEqual(colFormat);
      expect(getCellFormat(model, "A2")).toBeUndefined();
      expect(getCellFormat(model, "B2")).toEqual(cellFormat);
    });

    test("Cell after row", () => {
      const rowFormat = format1;
      const cellFormat = format2;
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], rowFormat);
      setFormat(model, target("B2"), cellFormat);

      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toBeUndefined();
      expect(getCellFormat(model, "A2")).toEqual(rowFormat);
      expect(getCellFormat(model, "B2")).toEqual(cellFormat);
    });
  });

  describe("Format precedence", () => {
    test("Row format equal to the sheet format is not stored without col format", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], PERCENT_FORMAT);
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], PERCENT_FORMAT);
      expect(model.getters.getDefaultFormat(sheetId, "ROW", 1)).toBeUndefined();
      expect(getCellFormat(model, "A2")).toBe(PERCENT_FORMAT);
    });

    test("Row format equal to the sheet format is stored when a col format exists", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], PERCENT_FORMAT);
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], PERCENT_FORMAT);
      expect(model.getters.getDefaultFormat(sheetId, "ROW", 1)).toBe(PERCENT_FORMAT);
      expect(getCellFormat(model, "B1")).toBe(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toBe(PERCENT_FORMAT);
    });

    test("Empty row format is not stored without col format", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], "");
      expect(model.getters.getDefaultFormat(sheetId, "ROW", 1)).toBeUndefined();
      expect(model.exportData().sheets[0].defaultFormat).toBeUndefined();
    });

    test("Empty row format is kept to override a col format", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 0, 0)], PERCENT_FORMAT);
      setFormat(model, [model.getters.getRowsZone(sheetId, 0, 0)], "");
      expect(model.getters.getDefaultFormat(sheetId, "ROW", 0)).toBe("");
      expect(getCellFormat(model, "A1")).toBe("");
      expect(getCellFormat(model, "A2")).toBe(PERCENT_FORMAT);
      setCellContent(model, "A1", "5%");
      expect(getCellFormat(model, "A1")).toBe("0%");
    });

    test("Clear formatting on a row without col format does not store a row format", () => {
      clearFormatting(model, "A2:Y2");
      expect(model.getters.getDefaultFormat(sheetId, "ROW", 1)).toBeUndefined();
    });

    test("Empty sheet format is not stored", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], "");
      expect(model.getters.getDefaultFormat(sheetId, "SHEET", undefined)).toBeUndefined();
      expect(getCellFormat(model, "A1")).toBeUndefined();

      setFormat(model, [model.getters.getSheetZone(sheetId)], PERCENT_FORMAT);
      setFormat(model, [model.getters.getSheetZone(sheetId)], "");
      expect(model.getters.getDefaultFormat(sheetId, "SHEET", undefined)).toBeUndefined();
      expect(getCellFormat(model, "A1")).toBeUndefined();
    });

    test("Clear formatting on the sheet removes the sheet format", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], PERCENT_FORMAT);
      clearFormatting(model, "A1:Y20");
      expect(model.getters.getDefaultFormat(sheetId, "SHEET", undefined)).toBeUndefined();
      expect(getCellFormat(model, "A1")).toBeUndefined();
    });
  });

  test("Editing default on a new sheet", () => {
    const zone = { left: 0, right: 0, top: 0, bottom: 14 };
    setFormat(model, [zone], "%");
    expect(getCellFormat(model, "A1")).toEqual("%");
    expect(getCellFormat(model, "A15")).toEqual("%");
    expect(getCellFormat(model, "A16")).toEqual("");
    expect(getCellFormat(model, "A20")).toEqual("");
  });

  describe("Sheet Manipulation: Add Column", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      addColumns(model, "after", "A", 1);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      addColumns(model, "after", "A", 1);
      expect(getCellFormat(model, "B2")).toBeUndefined();
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);

      addColumns(model, "after", "C", 1);
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "D2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      addColumns(model, "after", "A", 1);
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });
  });

  describe("Sheet Manipulation: Remove Column", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      deleteColumns(model, ["A"]);
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      deleteColumns(model, ["A"]);
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toBeUndefined();
      expect(model.getters.getCells(sheetId).length).toBe(0);

      deleteColumns(model, ["A"]);
      expect(getCellFormat(model, "A2")).toBeUndefined();
      expect(getCellFormat(model, "B2")).toBeUndefined();
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      deleteColumns(model, ["A"]);
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("delete multiple unordered columns", () => {
      setFormat(
        model,
        [model.getters.getColsZone(sheetId, 2, 2), model.getters.getColsZone(sheetId, 6, 6)],
        DATE_FORMAT
      );
      deleteColumns(model, ["E", "B", "F"]);
      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "B1")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C1")).toBeUndefined();
      expect(getCellFormat(model, "D1")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "E1")).toBeUndefined();
      expect(getCellFormat(model, "F1")).toBeUndefined();
      expect(getCellFormat(model, "G1")).toBeUndefined();
    });
  });

  describe("Sheet Manipulation: Move Column", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      moveColumns(model, "D", ["A"], "after");
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "D2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      moveColumns(model, "D", ["A"], "after");
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toBeUndefined();
      expect(getCellFormat(model, "D2")).toBeUndefined();
      expect(model.getters.getCells(sheetId).length).toBe(0);

      moveColumns(model, "D", ["A"], "after");
      expect(getCellFormat(model, "A2")).toBeUndefined();
      expect(getCellFormat(model, "B2")).toBeUndefined();
      expect(getCellFormat(model, "D2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      moveColumns(model, "D", ["A"], "after");
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "D2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });
  });

  describe("Sheet Manipulation: Add Row", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      addRows(model, "after", 0, 1);
      expect(getCellFormat(model, "A2")).toBeUndefined();
      expect(getCellFormat(model, "A3")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);

      addRows(model, "after", 2, 1);
      expect(getCellFormat(model, "A3")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "A4")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      addRows(model, "after", 0, 1);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B3")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      addRows(model, "after", 0, 1);
      expect(getCellFormat(model, "A1")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });
  });

  describe("Sheet Manipulation: Remove Row", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      deleteRows(model, [0]);
      expect(getCellFormat(model, "A1")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);

      deleteRows(model, [0]);
      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      deleteRows(model, [1]);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      deleteRows(model, [1]);
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("delete multiple unordered rows", () => {
      setFormat(
        model,
        [model.getters.getRowsZone(sheetId, 2, 2), model.getters.getRowsZone(sheetId, 6, 6)],
        DATE_FORMAT
      );
      deleteRows(model, [4, 1, 5]);
      expect(getCellFormat(model, "A1")).toBeUndefined();
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "A3")).toBeUndefined();
      expect(getCellFormat(model, "A4")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "A5")).toBeUndefined();
      expect(getCellFormat(model, "A6")).toBeUndefined();
      expect(getCellFormat(model, "A7")).toBeUndefined();
    });
  });

  describe("Sheet Manipulation: Move Row", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      moveRows(model, 3, [1], "after");
      expect(getCellFormat(model, "A2")).toBeUndefined();
      expect(getCellFormat(model, "A4")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      moveRows(model, 3, [1], "after");
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B4")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(1);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      moveRows(model, 3, [1], "after");
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "A4")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(0);
    });
  });

  describe("Sheet Manipulation: Delete Cell Up", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      deleteCells(model, "B1", "up");
      expect(getCellFormat(model, "B1")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual("");
      expect(model.getters.getCells(sheetId).length).toBe(2);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      deleteCells(model, "B1", "up");
      expect(getCellFormat(model, "B1")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B20")).toEqual("");
      expect(model.getters.getCells(sheetId).length).toBe(1);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      deleteCells(model, "B1", "up");
      expect(getCellFormat(model, "B1")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B20")).toEqual("");
      expect(model.getters.getCells(sheetId).length).toBe(1);
    });
  });

  describe("Sheet Manipulation: Delete Cell Left", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      deleteCells(model, "A2", "left");
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "Y2")).toEqual("");
      expect(model.getters.getCells(sheetId).length).toBe(1);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      deleteCells(model, "A2", "left");
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B1")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual("");
      expect(model.getters.getCells(sheetId).length).toBe(1);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      deleteCells(model, "A2", "left");
      expect(getCellFormat(model, "A2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "Y2")).toEqual("");
      expect(model.getters.getCells(sheetId).length).toBe(1);
    });
  });

  describe("Sheet Manipulation: Insert Cell Down", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      insertCells(model, "B2", "down");
      expect(getCellFormat(model, "B2")).toEqual("");
      expect(getCellFormat(model, "B3")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(2);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      insertCells(model, "B2", "down");
      expect(getCellFormat(model, "B2")).toEqual("");
      expect(getCellFormat(model, "B21")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(2); // TO FIX
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      insertCells(model, "B2", "down");
      expect(getCellFormat(model, "B2")).toEqual("");
      expect(getCellFormat(model, "B21")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(2); // TO FIX
    });
  });

  describe("Sheet Manipulation: Insert Cell Right", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      insertCells(model, "B2", "right");
      expect(getCellFormat(model, "B2")).toEqual("");
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(2); // TO FIX
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      insertCells(model, "B2", "right");
      expect(getCellFormat(model, "B2")).toEqual("");
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(1);
    });

    test("Default Sheet", () => {
      setFormat(model, [model.getters.getSheetZone(sheetId)], DATE_FORMAT);
      insertCells(model, "B2", "right");
      expect(getCellFormat(model, "B2")).toEqual("");
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(model.getters.getCells(sheetId).length).toBe(2); // TO FIX
    });
  });

  describe("Merge: Merge into unmerge propagate format", () => {
    test("Default Row", () => {
      setFormat(model, [model.getters.getRowsZone(sheetId, 1, 1)], DATE_FORMAT);
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C3")).toBeUndefined();
      expect(getCellFormat(model, "C4")).toBeUndefined();

      merge(model, "C2:C4");
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C3")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C4")).toEqual(DATE_FORMAT);

      unMerge(model, "C2:C4");
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C3")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C4")).toEqual(DATE_FORMAT);
    });

    test("Default Col", () => {
      setFormat(model, [model.getters.getColsZone(sheetId, 1, 1)], DATE_FORMAT);
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C2")).toBeUndefined();
      expect(getCellFormat(model, "D2")).toBeUndefined();

      merge(model, "B2:D2");
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "D2")).toEqual(DATE_FORMAT);

      unMerge(model, "B2:D2");
      expect(getCellFormat(model, "B2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "C2")).toEqual(DATE_FORMAT);
      expect(getCellFormat(model, "D2")).toEqual(DATE_FORMAT);
    });
  });

  const COL = (col) => ({ left: col, right: col, top: 0, bottom: 20 });
  const ROW = (row) => ({ left: 0, right: 25, top: row, bottom: row });
  const SHEET = { left: 0, right: 25, top: 0, bottom: 20 };

  test.each([
    [[COL(2), DATE_FORMAT]],
    [[ROW(2), DATE_FORMAT]],
    [[SHEET, DATE_FORMAT]],
    [
      [ROW(2), PERCENT_FORMAT],
      [COL(2), DATE_FORMAT],
    ],
    [
      [COL(2), DATE_FORMAT],
      [ROW(2), PERCENT_FORMAT],
    ],
    [
      [SHEET, PERCENT_FORMAT],
      [COL(2), DATE_FORMAT],
      [ROW(2), DATE_FORMAT],
    ],
  ] as [Zone, Format][][])("Clipboard : copy partial sheet (format)", (...commands) => {
    const handlers = clipboardHandlersRegistries.cellHandlers
      .getAll()
      .map((handler) => new handler(model.getters, model.dispatch));
    for (const command of commands) {
      const [zone, format] = command;
      setFormat(model, [zone], format);
    }

    const gridState: (Format | undefined)[][] = [[]];
    for (let col = 1; col < 4; col++) {
      gridState.push([]);
      for (let row = 1; row < 4; row++) {
        gridState[col][row] = getCellFormat(model, toXC(col, row));
      }
    }
    gridState.push([]);

    let copiedData = {};
    const clipboardData = getClipboardDataPositions(sheetId, [toZone("B2:D4")]);
    for (const handler of handlers) {
      copiedData = { ...copiedData, ...handler.copy(clipboardData, false) };
    }

    model.dispatch("CLEAR_FORMATTING", {
      sheetId,
      target: [model.getters.getSheetZone(sheetId)],
    });

    const pasteTarget: ClipboardPasteTarget = { sheetId: "sh2", zones: target("B2") };
    for (const handler of handlers) {
      handler.paste(pasteTarget, copiedData, { isCutOperation: false });
    }

    expect(getCellFormat(model, toXC(0, 0))).toBeUndefined();
    expect(getCellFormat(model, toXC(0, 1))).toBeUndefined();
    expect(getCellFormat(model, toXC(0, 2))).toBeUndefined();
    expect(getCellFormat(model, toXC(0, 3))).toBeUndefined();
    expect(getCellFormat(model, toXC(0, 4))).toBeUndefined();

    expect(getCellFormat(model, toXC(1, 0))).toBeUndefined();
    expect(getCellFormat(model, toXC(1, 1))).toEqual(gridState[1][1]);
    expect(getCellFormat(model, toXC(1, 2))).toEqual(gridState[1][2]);
    expect(getCellFormat(model, toXC(1, 3))).toEqual(gridState[1][3]);
    expect(getCellFormat(model, toXC(1, 4))).toBeUndefined();

    expect(getCellFormat(model, toXC(2, 0))).toBeUndefined();
    expect(getCellFormat(model, toXC(2, 1))).toEqual(gridState[2][1]);
    expect(getCellFormat(model, toXC(2, 2))).toEqual(gridState[2][2]);
    expect(getCellFormat(model, toXC(2, 3))).toEqual(gridState[2][3]);
    expect(getCellFormat(model, toXC(2, 4))).toBeUndefined();

    expect(getCellFormat(model, toXC(3, 0))).toBeUndefined();
    expect(getCellFormat(model, toXC(3, 1))).toEqual(gridState[3][1]);
    expect(getCellFormat(model, toXC(3, 2))).toEqual(gridState[3][2]);
    expect(getCellFormat(model, toXC(3, 3))).toEqual(gridState[3][3]);
    expect(getCellFormat(model, toXC(3, 4))).toBeUndefined();

    expect(getCellFormat(model, toXC(4, 0))).toBeUndefined();
    expect(getCellFormat(model, toXC(4, 1))).toBeUndefined();
    expect(getCellFormat(model, toXC(4, 2))).toBeUndefined();
    expect(getCellFormat(model, toXC(4, 3))).toBeUndefined();
    expect(getCellFormat(model, toXC(4, 4))).toBeUndefined();
  });

  test.each([
    [[COL(2), DATE_FORMAT]],
    [[ROW(2), DATE_FORMAT]],
    [[SHEET, DATE_FORMAT]],
    [
      [ROW(2), PERCENT_FORMAT],
      [COL(2), DATE_FORMAT],
    ],
    [
      [COL(2), DATE_FORMAT],
      [ROW(2), PERCENT_FORMAT],
    ],
    [
      [SHEET, PERCENT_FORMAT],
      [COL(2), DATE_FORMAT],
      [ROW(2), DATE_FORMAT],
    ],
  ] as [Zone, Format][][])("Clipboard : cut partial sheet (format)", (...commands) => {
    const handlers = clipboardHandlersRegistries.cellHandlers
      .getAll()
      .map((handler) => new handler(model.getters, model.dispatch));

    for (const command of commands) {
      const [zone, format] = command;
      setFormat(model, [zone], format);
    }

    const gridState: (Format | undefined)[][] = [[]];
    for (let col = 1; col < 4; col++) {
      gridState.push([]);
      for (let row = 1; row < 4; row++) {
        gridState[col - 1][row - 1] = getCellFormat(model, toXC(col, row));
      }
    }

    let copiedData = {};
    const clipboardData = getClipboardDataPositions(sheetId, [toZone("B2:D4")]);
    for (const handler of handlers) {
      copiedData = { ...copiedData, ...handler.copy(clipboardData, true) };
    }

    const pasteTarget: ClipboardPasteTarget = { sheetId: "sh2", zones: target("F6") };
    for (const handler of handlers) {
      handler.paste(pasteTarget, copiedData, { isCutOperation: true });
    }

    for (let col = 1; col < 4; col++) {
      for (let row = 1; row < 4; row++) {
        expect(getCellFormat(model, toXC(col, row))).toBeUndefined();
      }
    }
    expect(getCellFormat(model, toXC(5, 5))).toEqual(gridState[0][0]);
    expect(getCellFormat(model, toXC(5, 6))).toEqual(gridState[0][1]);
    expect(getCellFormat(model, toXC(5, 7))).toEqual(gridState[0][2]);

    expect(getCellFormat(model, toXC(6, 5))).toEqual(gridState[1][0]);
    expect(getCellFormat(model, toXC(6, 6))).toEqual(gridState[1][1]);
    expect(getCellFormat(model, toXC(6, 7))).toEqual(gridState[1][2]);

    expect(getCellFormat(model, toXC(7, 5))).toEqual(gridState[2][0]);
    expect(getCellFormat(model, toXC(7, 6))).toEqual(gridState[2][1]);
    expect(getCellFormat(model, toXC(7, 7))).toEqual(gridState[2][2]);
  });

  test.each([
    [[COL(2), DATE_FORMAT]],
    [[ROW(2), DATE_FORMAT]],
    [[SHEET, DATE_FORMAT]],
    [
      [ROW(2), PERCENT_FORMAT],
      [COL(2), DATE_FORMAT],
    ],
    [
      [COL(2), DATE_FORMAT],
      [ROW(2), PERCENT_FORMAT],
    ],
    [
      [SHEET, PERCENT_FORMAT],
      [COL(2), DATE_FORMAT],
      [ROW(2), DATE_FORMAT],
    ],
  ] as [Zone, Format][][])("Clipboard : copy whole sheet (format)", (...commands) => {
    const handlers = clipboardHandlersRegistries.cellHandlers
      .getAll()
      .map((handler) => new handler(model.getters, model.dispatch));

    for (const command of commands) {
      setFormat(model, [command[0]], command[1]);
    }

    const gridState: (Format | undefined)[][] = [[]];
    for (let col = 1; col < 4; col++) {
      gridState.push([]);
      for (let row = 1; row < 4; row++) {
        gridState[col][row] = getCellFormat(model, toXC(col, row));
      }
    }
    gridState.push([]);

    let copiedData = {};
    const clipboardData = getClipboardDataPositions(sheetId, [toZone("A1:Y20")]);
    for (const handler of handlers) {
      copiedData = { ...copiedData, ...handler.copy(clipboardData, false) };
    }

    model.dispatch("CLEAR_FORMATTING", {
      sheetId,
      target: [model.getters.getSheetZone(sheetId)],
    });

    const pasteTarget: ClipboardPasteTarget = { sheetId: "sh2", zones: target("A1") };
    for (const handler of handlers) {
      handler.paste(pasteTarget, copiedData, { isCutOperation: false });
    }

    expect(getCellFormat(model, toXC(1, 1))).toEqual(gridState[1][1]);
    expect(getCellFormat(model, toXC(1, 2))).toEqual(gridState[1][2]);
    expect(getCellFormat(model, toXC(1, 3))).toEqual(gridState[1][3]);

    expect(getCellFormat(model, toXC(2, 1))).toEqual(gridState[2][1]);
    expect(getCellFormat(model, toXC(2, 2))).toEqual(gridState[2][2]);
    expect(getCellFormat(model, toXC(2, 3))).toEqual(gridState[2][3]);

    expect(getCellFormat(model, toXC(3, 1))).toEqual(gridState[3][1]);
    expect(getCellFormat(model, toXC(3, 2))).toEqual(gridState[3][2]);
    expect(getCellFormat(model, toXC(3, 3))).toEqual(gridState[3][3]);
  });
});

describe("Default Plugin: setRowsFormat preserves cells outside the zone", () => {
  // A zone spanning >50% of columns triggers setRowsFormat (stored as rowDefault).
  // Cells in the same rows but OUTSIDE the zone's column range must have their
  // old effective format preserved as an explicit cell format so that the new rowDefault
  // (which applies to the whole row) does not visually affect them.

  test("cells outside the zone column range keep their col-default format after setRowsFormat", () => {
    // 10 cols, 20 rows: zone cols 0-5 (6/10 = 60% > 50%) triggers setRowsFormat
    const model = new Model({ sheets: [{ id: "sh1", colNumber: 10, rowNumber: 20 }] });
    const sheetId = model.getters.getActiveSheetId();

    setFormat(model, [model.getters.getColsZone(sheetId, 8, 8)], DATE_FORMAT);

    // Multi-row zone: rows 0-2 ensures zone.bottom > zone.top so the reversed-args bug fires
    const zone = toZone("A1:F3");
    setFormat(model, [zone], PERCENT_FORMAT);

    // Cells inside the zone get the new format
    expect(getCellFormat(model, "A1")).toBe(PERCENT_FORMAT);
    expect(getCellFormat(model, "F3")).toBe(PERCENT_FORMAT);

    // Col I (col 8) is outside the zone; rows 0-2 must keep the colDefault, not PERCENT_FORMAT
    expect(getCellFormat(model, "I1")).toBe(DATE_FORMAT);
    expect(getCellFormat(model, "I2")).toBe(DATE_FORMAT);
    expect(getCellFormat(model, "I3")).toBe(DATE_FORMAT);
  });
});

describe("Default Plugin: setSheetFormat preserves cells outside the zone", () => {
  test("a cell with content but no format keeps no format after setSheetFormat, even after a reload", () => {
    // Default sheet is 26 cols x 100 rows. Selecting columns B:Z (25/26 cols, full height)
    // covers more than half the sheet area, so SET_FORMATTING is stored as a sheet default,
    // not a per-column default.
    const model = new Model();
    const sheetId = model.getters.getActiveSheetId();
    setCellContent(model, "A1", "1");

    setFormat(model, [model.getters.getColsZone(sheetId, 1, 25)], DATE_FORMAT);

    // A1 was not part of the selection: it must keep no explicit/default format.
    expect(getCellFormat(model, "A1")).toEqual("");
    expect(model.getters.getEvaluatedCell({ sheetId, ...toCartesian("A1") }).formattedValue).toBe(
      "1"
    );

    // Simulate a reload (export + reimport), which forces a full re-evaluation
    const reloadedModel = new Model(model.exportData());
    expect(getCellFormat(reloadedModel, "A1")).toEqual("");
    expect(
      reloadedModel.getters.getEvaluatedCell({ sheetId, ...toCartesian("A1") }).formattedValue
    ).toBe("1");
  });
});

describe("editing a cell with a default format", () => {
  test.each(["A1:A100", "A1:Z1"])(
    "the row/column format %s is not stored in the cell",
    (defaultZone) => {
      const model = new Model();
      setFormat(model, [toZone(defaultZone)], "0.00%");
      setCellContent(model, "A1", "5");

      expect(getCellFormat(model, "A1")).toBe("0.00%");
      expect(model.exportData().sheets[0].formats).toEqual({});
    }
  );

  test.each(["A1:A100", "A1:Z1"])(
    "Empty default format in %s is overridden by a new format",
    (xc) => {
      const model = new Model();
      setFormat(model, [model.getters.getSheetZone(model.getters.getActiveSheetId())], "0.00");
      setFormat(model, [toZone(xc)], "");
      expect(getCellFormat(model, "A1")).toBe("");
      setCellContent(model, "A1", "5%");
      expect(getCellFormat(model, "A1")).toBe("0%");
    }
  );
});

describe("inserting headers next to a header holding a default", () => {
  test("the copied cell format is not dropped by the default of the shifted column", () => {
    const model = new Model();
    setCellContent(model, "A1", "1");
    setFormat(model, [toZone("A1")], "0.00%");
    setFormat(model, [toZone("B1:B100")], "0.00%");

    addColumns(model, "after", "A", 1);

    expect(getCellFormat(model, "B1")).toBe("0.00%");
  });
});
