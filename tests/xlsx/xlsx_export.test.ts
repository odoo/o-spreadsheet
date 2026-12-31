import { CellIsRule, ConditionalFormatRule, Dimension } from "../../src";
import { NOW, TODAY } from "../../src/functions/module_date";
import { RAND, RANDARRAY, RANDBETWEEN } from "../../src/functions/module_math";
import { toXC } from "../../src/helpers/coordinates";
import { buildSheetLink } from "../../src/helpers/misc";
import { DEFAULT_TABLE_CONFIG } from "../../src/helpers/table_presets";
import { Model } from "../../src/model";
import { XLSXExportXMLFile, XMLString } from "../../src/types/xlsx";
import { hexaToInt } from "../../src/xlsx/conversion/color_conversion";
import { adaptFormulaToExcel } from "../../src/xlsx/functions/cells";
import {
  escapeQueryNameSpaces,
  escapeTagNamespaces,
  escapeXml,
  parseXML,
} from "../../src/xlsx/helpers/xml_helpers";
import { makeViewportsPlugin } from "../test_helpers/owl_plugins_helpers";

import { arg } from "../../src/functions/arguments";
import { functionRegistry } from "../../src/functions/function_registry";
import { toChartDataSource } from "../test_helpers/chart_helpers";
import {
  addCfRule,
  addEqualCf,
  createChart,
  createGaugeChart,
  createImage,
  createNamedRange,
  createScorecardChart,
  createSheet,
  createTableWithFilter,
  foldHeaderGroup,
  groupHeaders,
  merge,
  setCellContent,
  setCellFormat,
  setFormat,
  updateFigure,
  updateFilter,
} from "../test_helpers/commands_helpers";
import { TEST_CHART_DATA } from "../test_helpers/constants";
import { getCellContent } from "../test_helpers/getters_helpers";
import {
  addToRegistry,
  exportPrettifiedXlsx,
  getExportedExcelData,
  mockChart,
} from "../test_helpers/helpers";

mockChart();

const simpleData = {
  version: 20,
  sheets: [
    {
      name: "Sheet1",
      colNumber: 26,
      rowNumber: 50,
      cols: { 1: {}, 3: {} },
      rows: {},
      cells: {
        A21: { content: "Super Test" },
        B2: { content: "Owl is awesome", style: 1 },
        B4: { content: `this needs to be escaped <>"`, style: 4 },
        D12: { content: "this is a sum of sums" },
        F2: { content: "italic blablah", style: 2 },
        F3: { content: "strikethrough", style: 3 },
        F4: { content: "underline", style: 5 },
        F5: { content: "vertical top", style: 6 },
        F6: { content: "vertical middle", style: 7 },
        F7: { content: "vertical bottom", style: 8 },
        F8: { content: "wrapped text", style: 10 },
        F9: { content: "overflow text", style: 9 },
        F10: { content: "clipped text", style: 11 },
        F11: { content: "rotated text 45 down", style: 12 },
        F12: { content: "rotated text 90 down", style: 13 },
        F13: { content: "rotated text 45 up", style: 14 },
        F14: { content: "rotated text 90 up", style: 15 },
        H2: { content: "merged content" },
        C20: { content: "left", border: 1 },
        E20: { content: "top", border: 2 },
        G20: { content: "all", border: 3 },
        C23: { content: "0.43", format: 1 },
        C24: { content: "10", format: 2 },
        C25: { content: "10.123", format: 2 },
        A27: { content: "Emily Anderson (Emmy)" },
        A28: { content: "Sophie Allen (Saffi)" },
        A29: { content: "Chloe Adams" },
        A30: { content: "Megan Alexander (Meg)" },
        A31: { content: "Lucy Arnold (Lulu)" },
        A32: { content: "Hannah Alvarez" },
        A33: { content: "Jessica Alcock (Jess)" },
        A34: { content: "Charlotte Anaya" },
        A35: { content: "Lauren Anthony" },
        A36: { content: "test 'single quot'" },
        A37: { content: `="this is a quote: \\""` },
        A38: { content: `='<Sheet2>'!B2` },
        A39: { content: `=A39` },
        A40: { content: `=(1+2)/3` },
        A41: { content: "=#REF + 5" },
        K3: { border: 5 },
        K4: { border: 4 },
        K5: { border: 4 },
        K6: { border: 4 },
        K7: { border: 4 },
        K9: { border: 6 },
      },
    },
    {
      name: "<Sheet2>",
      cells: {
        B2: { content: "42" },
      },
    },
    {
      name: "ColRowDefaults",
      cells: {},
      defaultStyle: {
        colDefault: {
          3: 4,
          7: 1,
          8: 1,
        },
        rowDefault: { 0: 1 },
      },
    },
    {
      name: "SheetDefaults",
      cells: {},
      defaultStyle: {
        sheetDefault: 1,
      },
    },
  ],
  formats: {
    1: "0.00%",
    2: "#,##0.00",
  },
  styles: {
    1: { bold: true, textColor: "#674EA7", fontSize: 12 },
    2: { italic: true },
    3: { strikethrough: true, align: "left" },
    4: { fillColor: "#FFF2CC" },
    5: { underline: true },
    6: { verticalAlign: "top" },
    7: { verticalAlign: "middle" },
    8: { verticalAlign: "bottom" },
    9: { wrapping: "overflow" },
    10: { wrapping: "wrap" },
    11: { wrapping: "clip" },
    12: { rotation: Math.PI / 4 },
    13: { rotation: Math.PI / 2 },
    14: { rotation: -Math.PI / 4 },
    15: { rotation: -Math.PI / 2 },
  },
  borders: {
    1: { left: { style: "thin", color: "#000" } },
    2: { top: { style: "thin", color: "#000" } },
    3: {
      top: { style: "thin", color: "#000" },
      left: { style: "thin", color: "#000" },
      bottom: { style: "thin", color: "#000" },
      right: { style: "thin", color: "#000" },
    },
    4: { right: { style: "thin", color: "#000" }, left: { style: "thin", color: "#000" } },
    5: {
      left: { style: "thin", color: "#000" },
      right: { style: "thin", color: "#000" },
      top: { style: "thin", color: "#000" },
    },
    6: {
      left: { style: "medium", color: "#888888" },
      right: { style: "thick", color: "#FF0000" },
      bottom: { style: "dotted", color: "#00FF00" },
      top: { style: "dashed", color: "#0000FF" },
    },
  },
};

const allExportableFormulasData = {
  sheets: [
    {
      name: "ExportableFormulas",
      colNumber: 26,
      rowNumber: 180,
      cells: {
        A1: "evaluation",
        A2: "=ABS(-5.5)",
        A3: "=ACOS(1)",
        A4: "=ACOSH(2)",
        A5: "=ACOT(1)",
        B5: "=ACOT(ACOT(1))",
        A6: "=ACOTH(2)",
        A7: "=AND(TRUE,TRUE)",
        A8: "=ASIN(0.5)",
        A9: "=ASINH(2)",
        A10: "=ATAN(1)",
        A11: "=ATAN2(-1,0)",
        A12: "=ATANH(0.7)",
        A13: "=AVEDEV(I2:I9)",
        A14: "=AVERAGE(H2:H9)",
        A15: "=AVERAGEA(G2:H9)",
        A16: '=AVERAGEIF(J2:J9,">150000" )',
        A17: '=AVERAGEIFS(I2:I9,H2:H9,">=30",K2:K9, "<10")',
        A18: "=CEILING(20.4,1)",
        A19: "=CEILING.MATH(-5.5,1,0)",
        A20: "=CEILING.PRECISE(230, 100)",
        A21: "=CHAR(74)",
        A22: "=COLUMN(C4)",
        A23: "=COLUMNS(A5:D12)",
        A24: "=CONCAT(1,23)",
        A25: '=CONCATENATE("BUT, ", "MICHEL")',
        A26: "=COS(PI()/3)",
        A27: "=COSH(2)",
        A28: "=COT(PI()/6)",
        A29: "=COTH(.5)",
        A30: '=COUNT(1,"a","5", "03/14/2021")',
        A31: '=COUNTA(1,"a","5", "03/14/2021")',
        A32: '=COUNTBLANK("" , "1", 3, FALSE)',
        A33: '=COUNTIF(H2:H9,">30")',
        A34: '=COUNTIFS(H2:H9, ">25",K2:K9,"<4")',
        A35: "=COVAR(H2:H9,K2:K9)",
        A36: "=COVARIANCE.P(K2:K9,H2:H9)",
        A37: "=COVARIANCE.P(I2:I9,J2:J9)",
        A38: "=CSC(PI()/4)",
        A39: "=CSCH(pi()/3)",
        A40: "=DATE(2020,5,25)",
        A41: '=DATEVALUE("1969/08/15")',
        A42: '=DAVERAGE(G1:K9,"Tot. Score",J12:J13)',
        A43: '=DAY("2020/03/17")',
        A44: '=DAYS("2022/03/17", "2021/03/17")',
        A45: '=DCOUNT(G1:K9,"Name",H12:H13)',
        A46: '=DCOUNTA(G1:K9,"Name",H12:H13)',
        A47: "=DECIMAL(20,16)",
        A48: "=DEGREES(pi()/4)",
        A49: '=DGET(G1:K9, "Hours Played",G12:G13)',
        A50: '=DMAX(G1:K9,"Tot. Score", I12:I13)',
        A51: '=DMIN(G1:K9,"Tot. Score", H12:H13)',
        A52: '=DPRODUCT(G1:K9, "Age",K12:K13)',
        A53: '=DSTDEV(G1:K9, "Age",H12:H13)',
        A54: '=DSTDEVP(G1:K9, "Age",H12:H13)',
        A55: '=DSUM(G1:K9,"Age",I12:I13)',
        A56: '=DVAR(G1:K9, "Hours Played",H12:H13)',
        A57: '=DVARP(G1:K9, "Hours Played",H12:H13)',
        A58: '=EDATE("7/22/1969", -2)',
        A59: '=EOMONTH("7/21/2020", 1)',
        A60: '=EXACT("AbsSdf%", "AbsSdf%")',
        A61: "=EXP(4)",
        A62: '=FIND("A", "qbdahbaazo A")',
        A63: "=FLOOR(5.5,2)",
        A64: "=FLOOR.MATH(-5.55,2, 1)",
        A65: "=FLOOR.PRECISE(199,100)",
        A66: '=HLOOKUP("Tot. Score",H1:K9, 4,FALSE)',
        A67: '=HOUR("2:14:56 AM")',
        A68: '=IF(TRUE,"TABOURET","JAMBON")',
        A69: '=IFERROR(0/0, "no diving by zero.")',
        A70: '=IFS($H2>$H3,"first player is older",$H3>$H2, "second player is older")',
        A71: "=ISERROR(0/0)",
        A72: "=ISEVEN(3)",
        A73: '=ISLOGICAL("TRUE")',
        A74: "=ISNONTEXT(TRUE)",
        A75: "=ISNUMBER(1231.5)",
        A76: "=ISO.CEILING(-7.89)",
        A77: "=ISODD(4)",
        A78: '=ISOWEEKNUM("1/3/2016")',
        A79: '=ISTEXT("123")',
        A80: "=LARGE(H2:H9,3)",
        A81: '=LEFT("Mich",4)',
        A82: '=LEN("anticonstitutionnellement")',
        A83: "=ROUND(LN(2),5)",
        A84: "=LOOKUP(42, H2:J9)",
        A85: '=LOWER("オAドB")',
        A86: "=MATCH(42,H2:H9,0)",
        A87: "=MAX(N1:N8)",
        A88: "=MAXA(N1:N8)",
        A89: '=MAXIFS(H2:H9,K2:K9, "<20",K2:K9, "<>4")',
        A90: "=MEDIAN(-1, 6, 7, 234, 163845)",
        A91: "=MIN(N1:N8)",
        A92: "=MINA(N1:N8)",
        A93: '=MINIFS(J2:J9,H2:H9, ">20")',
        A94: "=MINUTE(0.126)",
        A95: "=MOD(42,12)",
        A96: '=MONTH("5/2/1954")',
        A97: '=NETWORKDAYS("1/1/2013", "2/1/2013")',
        A98: '=NETWORKDAYS.INTL("1/1/2013", "2/1/2013", "0000111")',
        A99: "=NOT(FALSE)",
        A100: "=NOW()",
        A101: "=ODD(4)",
        A102: '=OR("true", FALSE)',
        A103: "=PERCENTILE(N1:N5,1)",
        A104: "=PERCENTILE.EXC(N1:N5,0.5)",
        A105: "=PERCENTILE.INC(N1:N5,0)",
        A106: "=PI()",
        A107: "=POWER(42,2)",
        A108: "=PRODUCT(1,2,3)",
        A109: "=QUARTILE(N1:N5, 0)",
        A110: "=QUARTILE.EXC(N1:N5, 1)",
        A111: "=QUARTILE.INC(N1:N5 ,4)",
        A112: "=RAND()",
        A113: "=RANDBETWEEN(1.1,2)",
        A114: '=REPLACE("ABZ", 2, 1, "Y")',
        A115: '=RIGHT("kikou", 2)',
        A116: "=ROUND(49.9, 1)",
        A117: "=ROUNDDOWN(42, -1)",
        A118: "=ROUNDUP(-1.6,0)",
        A119: "=ROW(B1)",
        A120: "=ROWS(B3:C40)",
        A121: '=SEARCH("C", "ABCD")',
        A122: "=SEC(PI()/3)",
        A123: "=SECH(1)",
        A124: '=SECOND("0:21:42")',
        A125: "=SIN(PI()/6)",
        A126: "=SINH(1)",
        A127: "=SMALL(H2:H9, 3)",
        A128: "=SQRT(4)",
        A129: "=STDEV(-2,0,2)",
        A130: "=STDEV.P(2,4)",
        A131: "=STDEV.S(2,4,6)",
        A132: "=STDEVA(TRUE, 3, 5)",
        A133: "=STDEVP(2,5,8)",
        A134: "=STDEVPA(TRUE, 4,7)",
        A135: '=SUBSTITUTE("SAP is best", "SAP", "Odoo")',
        A136: "=SUM(1,2,3,4,5)",
        A137: '=SUMIF(K2:K9, "<100")',
        A138: '=SUMIFS(H2:H9,K2:K9, "<100")',
        A139: "=TAN(PI()/4)",
        A140: "=TANH(1)",
        A141: '=TEXTJOIN("-",TRUE,"","1","A","%")',
        A142: "=TIME(9,11,31)",
        A143: '=TIMEVALUE("1899 10 08 18:00")',
        A144: "=TODAY()",
        A145: '=TRIM(" Jean Ticonstitutionnalise ")',
        A146: "=TRUNC(42.42, 1)",
        A147: '=UPPER("grrrr !")',
        A148: "=VAR(K1:K5)",
        A149: "=VAR.P(K1:K5)",
        A150: "=VAR.S(2,5,8)",
        A151: "=VARA(K1:K5)",
        A152: "=VARP(K1:K5)",
        A153: "=VARPA(K1:K5)",
        A154: '=VLOOKUP("NotACheater",G1:K9, 3, FALSE)',
        A155: '=WEEKDAY("6/12/2021")',
        A156: '=WEEKNUM("6/29/2021")',
        A157: '=WORKDAY("3/15/2021", 6)',
        A158: '=WORKDAY.INTL("3/15/2021", 6, "0111111")',
        A159: "=XOR(false, true, false, false)",
        A160: '=YEAR("3/12/2012")',
        A161: "=DELTA(1, 1)",
        A162: "=NA()",
        A163: "=ISNA(A162)",
        A164: "=ISERR(A162)",
        A165: '=HYPERLINK("https://www.odoo.com", "Odoo")',
        A166: '=ADDRESS(27,53,4,FALSE,"sheet!")',
        A167: '=DATEDIF("2002/01/01","2002/01/02","D")',
        A168: "=RANDARRAY(2, 2)",

        // DATA
        G1: "Name",
        H1: "Age",
        I1: "Hours Played",
        J1: "Tot. Score",
        K1: "Rank (lower the better)",
        G2: "Robot1",
        H2: "26",
        I2: "1204.7",
        J2: "25618",
        K2: "5",
        G3: "Robot2",
        H3: "13",
        I3: "500.9",
        J3: "23000",
        K3: "7",
        G4: "NotACheater",
        H4: "26",
        I4: "252.4",
        J4: "110120.5",
        K4: "3",
        G5: "Robot4",
        H5: "42",
        I5: "4701.3",
        J5: "50024",
        K5: "4",
        G6: "Robot3",
        H6: "9",
        I6: "12.1",
        J6: "2",
        K6: "1000",
        G7: "Robot6",
        H7: "27",
        I7: "4000.0",
        J7: "189576",
        K7: "2",
        G8: "Michel",
        H8: "30",
        I8: "12052.0",
        J8: "256018",
        K8: "1",
        G9: "Robot7",
        H9: "37",
        I9: "4890.1",
        J9: "5000",
        K9: "30",
        G11: "criteria",
        G12: "Name",
        H12: "Age",
        I12: "Hours Played",
        J12: "Tot. Score",
        K12: "Rank (lower the better)",
        G13: "NotACheater",
        H13: ">29",
        I13: "<4500",
        J13: ">42000",
        K13: ">25",
        N1: "0.1",
        N2: "0.2",
        N3: "0.4",
        N4: "0.5",
        N5: "0.6",
        N6: "A",
        N7: "TRUE",
        N8: "FALSE",
      },
    },
  ],
};

const allNonExportableFormulasData = {
  sheets: [
    {
      cells: {
        A2: "=COUNTUNIQUE(1,A24,3,2,4)",
        A3: "=sum(A1,ABS(100))",
        A4: "=ADD(42,24)",
        A5: "=DIVIDE(84,42)",
        A6: "=EQ(42,42)",
        A7: "=GT(42,4)",
        A8: "=GTE(4,4)",
        A9: "=LT(4,42)",
        A10: "=LTE(6,6)",
        A11: "=MINUS(42,24)",
        A12: "=MULTIPLY(42,2)",
        A13: "=NE(1,22.22)",
        A14: "=POW(3,3)",
        A15: "=UMINUS(-3)",
        A16: "=UNARY.PERCENT(4)",
        A17: "=UPLUS(42)",
        A18: "=AVERAGE.WEIGHTED(1,1,3,3)",
        A19: "=JOIN(1,2,3)",
        A20: "=MULTIPLY(42,0)",
        A21: '=FORMAT.LARGE.NUMBER(1000, "k")',
        A22: "=SUM(A3:3)", // should be adapted to SUM(A3:Z3)
        A23: "=SUM(A3:A)", // should be adapted to SUM(A3:A100)
        A24: "2",
      },
    },
  ],
};

describe("Test XLSX export", () => {
  describe("Formula Helper : adaptFormulaToExcel", () => {
    test("simple functions", () => {
      // simple
      expect(adaptFormulaToExcel("=SUM(1,2)")).toEqual("SUM(1,2)");
      // date as argument
      expect(adaptFormulaToExcel('=DAY("02/04/2020")')).toEqual('DAY("2020-02-04")');
      // non-retrocompatible on Excel
      expect(adaptFormulaToExcel("=ACOT(2)")).toEqual("_xlfn.ACOT(2)");
      expect(adaptFormulaToExcel("=TRIMRANGE(A1:B2)")).toEqual("_xlfn.TRIMRANGE(A1:B2)");
    });

    test("trim references are exported as hidden functions", () => {
      expect(adaptFormulaToExcel("=A.:.A")).toEqual("_xlfn._TRO_ALL(A:A)");
      expect(adaptFormulaToExcel("=A1.:.B2")).toEqual("_xlfn._TRO_ALL(A1:B2)");
      expect(adaptFormulaToExcel("=A1.:B2")).toEqual("_xlfn._TRO_LEADING(A1:B2)");
      expect(adaptFormulaToExcel("=A1:.B2")).toEqual("_xlfn._TRO_TRAILING(A1:B2)");
      expect(adaptFormulaToExcel("=1.:.3")).toEqual("_xlfn._TRO_ALL(1:3)");
      expect(adaptFormulaToExcel("=Sheet1!A1.:.B2")).toEqual("_xlfn._TRO_ALL(Sheet1!A1:B2)");
      expect(adaptFormulaToExcel("=SUM(A1:.B2)+A1:B2")).toEqual(
        "SUM(_xlfn._TRO_TRAILING(A1:B2))+A1:B2"
      );
    });
    test("composite functions", () => {
      // simple
      expect(adaptFormulaToExcel("=SUM(PRODUCT(2,3),2)")).toEqual("SUM(PRODUCT(2,3),2)");
      // date as argument
      expect(adaptFormulaToExcel('=DAY(EDATE("4/5/2020",-2))')).toEqual(
        'DAY(EDATE("2020-04-05",-2))'
      );
      // // non-retrocompatible on Excel
      expect(adaptFormulaToExcel("=ROUND(ACOT(2),5)")).toEqual("ROUND(_xlfn.ACOT(2),5)");
    });

    test("formula with dependencies", () => {
      expect(adaptFormulaToExcel("=SUM(A1, A2)")).toEqual("SUM(A1,A2)");
    });

    test("formula with default arguments required by Excel", () => {
      expect(adaptFormulaToExcel("=IFERROR(1/0)")).toEqual("IFERROR(1/0,0)");
    });
  });
  describe("Generic sheets (style, hidden, size, cf)", () => {
    test("Simple model data with default style", async () => {
      const model = new Model(simpleData);
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });
    test("Merges", async () => {
      const model = new Model({
        sheets: [{ name: "MergeSheet", merges: ["A1:B2", "B6:C9", "A20:Z40"] }],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("Conditional formatting", async () => {
      const style = { fillColor: "#B6D7A8" };
      const model = new Model({
        sheets: [
          {
            colNumber: 2,
            rowNumber: 5,
            cells: {
              A1: "1",
              A2: "42",
              A3: "TRUE",
              A4: "0",
              A5: "Not highlighted",
              B1: "0",
              B2: "13",
              B3: "20",
              B4: "5",
              B5: "3",
            },
            conditionalFormats: [
              {
                id: "1",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "containsText", values: ["1"], style },
              },
              {
                id: "11",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "notContainsText", values: ["1"], style },
              },
              {
                id: "12",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "beginsWithText", values: ["1"], style },
              },
              {
                id: "13",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "endsWithText", values: ["1"], style },
              },
              {
                id: "14",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isEmpty", values: [], style },
              },
              {
                id: "15",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isNotEmpty", values: [], style },
              },
              {
                id: "16",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isEqual", values: ["1"], style },
              },
              {
                id: "17",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isNotEqual", values: ["1"], style },
              },
              {
                id: "18",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isGreaterThan", values: ["1"], style },
              },
              {
                id: "19",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isGreaterOrEqualTo", values: ["1"], style },
              },
              {
                id: "20",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isLessThan", values: ["1"], style },
              },
              {
                id: "21",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isLessOrEqualTo", values: ["1"], style },
              },
              {
                id: "22",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isBetween", values: ["1", "4"], style },
              },
              {
                id: "23",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "isNotBetween", values: ["1", "4"], style },
              },
              {
                id: "23",
                ranges: ["A1:A5"],
                rule: { type: "CellIsRule", operator: "customFormula", values: ["=A1>3"], style },
              },
              {
                id: "2",
                ranges: ["B1:B5"],
                rule: {
                  type: "ColorScaleRule",
                  minimum: { type: "value", color: 0xffffff },
                  maximum: { type: "value", color: 0xff0000 },
                },
              },
              {
                id: "3",
                ranges: ["B1:B5"],
                rule: {
                  type: "ColorScaleRule",
                  minimum: { type: "percentage", value: "12", color: 0xffffff },
                  maximum: { type: "percentage", value: "80", color: 0xff0000 },
                },
              },
              {
                id: "4",
                ranges: ["B1:B5"],
                rule: {
                  type: "ColorScaleRule",
                  minimum: { type: "value", color: 0xffffff },
                  midpoint: { type: "percentage", value: "12", color: 0x33ff33 },
                  maximum: { type: "value", color: 0xff0000 },
                },
              },
              {
                id: "6",
                ranges: ["B1:B5"],
                rule: {
                  type: "IconSetRule",
                  icons: {
                    upper: "arrowGood",
                    middle: "smileyGood",
                    lower: "smileyNeutral",
                  },
                  lowerInflectionPoint: {
                    operator: "ge",
                    type: "number",
                    value: "0",
                  },
                  upperInflectionPoint: {
                    operator: "gt",
                    type: "number",
                    value: "10",
                  },
                },
              },
              {
                id: "7",
                ranges: ["B1:B5"],
                rule: {
                  type: "IconSetRule",
                  icons: {
                    upper: "smileyGood",
                    middle: "smileyGood",
                    lower: "smileyNeutral",
                  },
                  lowerInflectionPoint: {
                    operator: "ge",
                    type: "percentile",
                    value: "33",
                  },
                  upperInflectionPoint: {
                    operator: "gt",
                    type: "percentile",
                    value: "66",
                  },
                },
              },
              {
                id: "reversed",
                ranges: ["B1:B5"],
                rule: {
                  type: "IconSetRule",
                  icons: {
                    upper: "arrowBad",
                    middle: "arrowNeutral",
                    lower: "arrowGood",
                  },
                  lowerInflectionPoint: {
                    operator: "ge",
                    type: "percentile",
                    value: "33",
                  },
                  upperInflectionPoint: {
                    operator: "gt",
                    type: "percentile",
                    value: "66",
                  },
                },
              },
              {
                id: "limitation - reversed but different types",
                ranges: ["B1:B5"],
                rule: {
                  type: "IconSetRule",
                  icons: {
                    upper: "arrowBad",
                    middle: "arrowNeutral",
                    lower: "smileyGood",
                  },
                  lowerInflectionPoint: {
                    operator: "ge",
                    type: "percentile",
                    value: "33",
                  },
                  upperInflectionPoint: {
                    operator: "gt",
                    type: "percentile",
                    value: "66",
                  },
                },
              },
              {
                id: "full style",
                ranges: ["A1:A5"],
                rule: {
                  type: "CellIsRule",
                  operator: "containsText",
                  values: ["1"],
                  style: {
                    fillColor: "#90EE80",
                    color: "#B6D7A8",
                    bold: true,
                    italic: true,
                    strike: true,
                    underline: true,
                  },
                },
              },
            ],
          },
        ],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    describe("Date conditional formats", () => {
      const dateRule: ConditionalFormatRule = {
        type: "CellIsRule",
        operator: "dateIs",
        values: [],
        style: { fillColor: "#B6D7A8" },
        dateValue: "exactDate",
      };

      test.each([
        [{ dateValue: "today" }, "AND(A1>=TODAY(),A1<TODAY()+1)"],
        [{ dateValue: "yesterday" }, "AND(A1>=TODAY()-1,A1<TODAY())"],
        [{ dateValue: "tomorrow" }, "AND(A1>=TODAY()+1,A1<TODAY()+2)"],
        [{ dateValue: "lastWeek" }, "AND(A1>=TODAY()-7,A1<TODAY())"],
        [{ dateValue: "lastMonth" }, "AND(A1>=EDATE(TODAY(),-1),A1<TODAY())"],
        [{ dateValue: "lastYear" }, "AND(A1>=EDATE(TODAY(),-12),A1<TODAY())"],
        [
          { dateValue: "exactDate", values: ["01/10/1900"] },
          "AND(A1>=ROUNDDOWN(11,0),A1<ROUNDDOWN(11,0)+1)", // 11 is 01/10/1900 in date number
        ],
        [
          { dateValue: "exactDate", values: ["=A1+1"] },
          "AND(A1>=ROUNDDOWN(A1+1,0),A1<ROUNDDOWN(A1+1,0)+1)",
        ],
      ])("Can export a dateIs conditional format %s", async (rule, expectedFormula) => {
        const model = new Model();
        addCfRule(model, "A1", { ...dateRule, ...rule } as ConditionalFormatRule, "cf1");

        const exportedXlsx = await model.exportXLSX();
        const sheet = exportedXlsx.files.find((f) => f["contentType"] === "sheet")!["content"];
        const xml = parseXML(sheet);

        const rules = xml.querySelectorAll("conditionalFormatting > cfRule");
        expect(rules.length).toBe(1);
        expect(rules[0].getAttribute("type")).toBe("expression");
        expect(rules[0].querySelector("formula")?.textContent).toBe(expectedFormula);
      });

      test.each([
        [{ dateValue: "today", operator: "dateIsBefore" }, "lessThan", "TODAY()"],
        [{ dateValue: "tomorrow", operator: "dateIsOnOrBefore" }, "lessThanOrEqual", "TODAY()+1"],
        [{ dateValue: "yesterday", operator: "dateIsAfter" }, "greaterThan", "TODAY()-1"],
        [{ dateValue: "lastWeek", operator: "dateIsOnOrAfter" }, "greaterThanOrEqual", "TODAY()-7"],
        [{ dateValue: "lastMonth", operator: "dateIsAfter" }, "greaterThan", "EDATE(TODAY(),-1)"],
        [{ dateValue: "lastYear", operator: "dateIsAfter" }, "greaterThan", "EDATE(TODAY(),-12)"],
        [
          { dateValue: "exactDate", operator: "dateIsBefore", values: ["01/10/1900"] },
          "lessThan",
          "11", // 01/10/1900 in date number
        ],
        [
          { dateValue: "exactDate", operator: "dateIsBefore", values: ["=DATE(2025,12,30)"] },
          "lessThan",
          "DATE(2025,12,30)",
        ],
      ])(
        "Can export a other date conditional formats %s",
        async (rule, expectedOperator, expectedFormula) => {
          const model = new Model();
          addCfRule(model, "A1", { ...dateRule, ...rule } as ConditionalFormatRule, "cf1");

          const exportedXlsx = await model.exportXLSX();
          const sheet = exportedXlsx.files.find((f) => f["contentType"] === "sheet")!["content"];
          const xml = parseXML(sheet);

          const rules = xml.querySelectorAll("conditionalFormatting > cfRule");
          expect(rules.length).toBe(1);
          expect(rules[0].getAttribute("type")).toBe("cellIs");
          expect(rules[0].getAttribute("operator")).toBe(expectedOperator);
          expect(rules[0].querySelector("formula")?.textContent).toBe(expectedFormula);
        }
      );
    });

    test("Can export top10 conditional format", async () => {
      const model = new Model();
      addCfRule(model, "A1:A4", {
        type: "CellIsRule",
        operator: "top10",
        values: ["2"], // top 2
        isBottom: true,
        isPercent: true,
        style: { fillColor: "#B6D7A8" },
      });

      const exportedXlsx = await model.exportXLSX();
      const sheet = exportedXlsx.files.find((f) => f["contentType"] === "sheet")!["content"];
      const xml = parseXML(sheet);

      const rules = xml.querySelectorAll("conditionalFormatting > cfRule");
      expect(rules.length).toBe(1);
      expect(rules[0].getAttribute("type")).toBe("top10");
      expect(rules[0].getAttribute("rank")).toBe("2");
      expect(rules[0].getAttribute("bottom")).toBe("1");
      expect(rules[0].getAttribute("percent")).toBe("1");
    });

    test("Can export uniqueValues/duplicateValues conditional format", async () => {
      const model = new Model();
      const uniqueValuesCF: CellIsRule = {
        type: "CellIsRule",
        operator: "uniqueValues",
        values: [],
        style: { fillColor: "#B6D7A8" },
      };
      addCfRule(model, "A1:A4", uniqueValuesCF, "cf1");
      const duplicateValuesCF: CellIsRule = {
        type: "CellIsRule",
        operator: "duplicateValues",
        values: [],
        style: { fillColor: "#ABD458" },
      };
      addCfRule(model, "B1:B4", duplicateValuesCF, "cf2");

      const exportedXlsx = await model.exportXLSX();
      const sheet = exportedXlsx.files.find((f) => f["contentType"] === "sheet")!["content"];
      const xml = parseXML(sheet);

      const cfs = xml.querySelectorAll("conditionalFormatting");
      expect(cfs.length).toBe(2);
      expect(cfs[0].getAttribute("sqref")).toBe("A1:A4");
      expect(cfs[0].querySelector("cfRule")?.getAttribute("type")).toBe("uniqueValues");
      expect(cfs[1].getAttribute("sqref")).toBe("B1:B4");
      expect(cfs[1].querySelector("cfRule")?.getAttribute("type")).toBe("duplicateValues");
    });

    test("Data validation", async () => {
      const model = new Model({
        sheets: [
          {
            dataValidationRules: [
              {
                ranges: ["A1:A5"],
                criterion: {
                  type: "isValueInRange",
                  values: ["A1:A5"],
                  isBlocking: true,
                },
              },
              {
                ranges: ["A1:A"],
                criterion: {
                  type: "isValueInRange",
                  values: ["A1:A"],
                  isBlocking: true,
                },
              },
              {
                ranges: ["B1:B5"],
                criterion: {
                  type: "isGreaterThan",
                  values: ["10"],
                  isBlocking: false,
                },
              },
              {
                ranges: ["C1:C5"],
                criterion: {
                  type: "dateIsNotBetween",
                  values: ["01/01/2024", "12/31/2024"],
                  isBlocking: true,
                },
              },
              {
                ranges: ["E1:E5"],
                criterion: {
                  type: "customFormula",
                  values: ["=ISNUMBER(E1)"],
                  isBlocking: false,
                },
              },
            ],
          },
        ],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("does not export quarter format", async () => {
      const model = new Model();

      setCellFormat(model, "A1", "qq yyyy");
      setCellFormat(model, "A2", "qqqq yyyy");

      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].formats).toEqual({});
      expect(exported.formats).toEqual({});
    });

    test("Conditional formatting with formula cannot be exported (for now)", async () => {
      jest.spyOn(global.console, "warn").mockImplementation();
      const model = new Model({
        sheets: [
          {
            colNumber: 2,
            rowNumber: 5,
            cells: {},
            conditionalFormats: [
              {
                id: "5",
                ranges: ["B1:B5"],
                rule: {
                  type: "ColorScaleRule",
                  minimum: { type: "formula", value: '=SUMIF(C25, ">100")', color: 0xffffff },
                  midpoint: { type: "formula", value: "=SU", color: 0xffffff },
                  maximum: { type: "formula", value: "=ACOT($C$26)", color: 0xff0000 },
                },
              },
            ],
          },
        ],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
      expect(console.warn).toHaveBeenCalledWith(
        "Conditional formats with formula rules are not supported at the moment. The rule is therefore skipped."
      );
    });

    test("Conditional formatting with DataBar Rule is correctly exported", async () => {
      const model = new Model({
        sheets: [
          {
            colNumber: 2,
            rowNumber: 5,
            cells: {},
            conditionalFormats: [
              {
                id: "1",
                ranges: ["B1:B5"],
                rule: {
                  type: "DataBarRule",
                  color: hexaToInt("EFF7FF"),
                },
              },
            ],
          },
        ],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });
  });

  describe("references with headers should be converted to references with fixed coordinates", () => {
    test("Conditional formatting and formula", async () => {
      const style = { fillColor: "#B6D7A8" };
      const model = new Model({
        sheets: [
          {
            colNumber: 2,
            rowNumber: 5,
            cells: {
              A2: "=sum(B3:B)",
            },
            conditionalFormats: [
              {
                id: "1",
                ranges: ["B2:5"],
                rule: { type: "CellIsRule", operator: "containsText", values: ["1"], style },
              },
              {
                id: "2",
                ranges: ["B2:B"],
                rule: { type: "CellIsRule", operator: "containsText", values: ["1"], style },
              },
            ],
          },
        ],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("Chart", async () => {
      const model = new Model({});

      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [
              { dataRange: "Sheet1!B2:B", trend: { type: "polynomial", order: 2, display: true } },
              { dataRange: "Sheet1!C4:4", trend: { type: "polynomial", order: 1, display: true } },
            ],
            labelRange: "Sheet1!A2:A",
          }),
          type: "line",
        },
        "1"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [
              { dataRange: "Sheet1!B2:B", trend: { type: "exponential", display: true } },
              { dataRange: "Sheet1!C4:4", trend: { type: "logarithmic", display: true } },
            ],
            labelRange: "Sheet1!A2:A",
          }),
          type: "bar",
        },
        "2"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B" }, { dataRange: "Sheet1!C4:4" }],
            labelRange: "Sheet1!A2:A",
          }),
          type: "pie",
        },
        "3"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [
              {
                dataRange: "Sheet1!B2:B",
                trend: { type: "trailingMovingAverage", window: 3, display: true },
              },
              {
                dataRange: "Sheet1!C4:4",
                trend: { type: "polynomial", order: 7, display: true },
              },
            ],
            labelRange: "Sheet1!A2:A",
          }),
          type: "scatter",
        },
        "4"
      );

      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B" }, { dataRange: "Sheet1!C4:4" }],
            labelRange: "Sheet1!A2:A",
          }),
          type: "radar",
        },
        "5"
      );

      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });
  });

  test("Multi-line cells are exported with text wrap", async () => {
    const model = new Model();
    setCellContent(model, "A1", "This is a\nmultiline cell");

    const exportedXlsx = await exportPrettifiedXlsx(model);
    const styleSheet = parseXML(
      exportedXlsx.files.find((f) => f["contentType"] === "styles")!["content"]
    );
    const workSheet = parseXML(
      exportedXlsx.files.find((f) => f["contentType"] === "sheet")!["content"]
    );

    const A1 = workSheet.querySelector("c[r='A1']")!;
    expect(A1.getAttribute("s")).toBe("1");

    const styles = styleSheet.querySelectorAll("xf");
    expect(styles[1].getAttribute("applyAlignment")).toBe("1");
    expect(styles[1].querySelector("alignment")!.getAttribute("wrapText")).toBe("1");
  });

  test("Leading and trailing whitespace in strings are preserved", async () => {
    const model = new Model();
    setCellContent(model, "A1", "    Multiline with\n   leading and trailing spaces\n    ");

    const exportedXlsx = await exportPrettifiedXlsx(model);
    const sharedStrings = parseXML(
      exportedXlsx.files.find((f) => f["contentType"] === "sharedStrings")!["content"]
    );

    const string = sharedStrings.querySelector("si t")!;
    expect(string.getAttribute("xml:space")).toBe("preserve");
    expect(string.textContent).toBe("    Multiline with\n   leading and trailing spaces\n    ");
  });

  describe("formulas", () => {
    beforeEach(() => {
      addToRegistry(functionRegistry, "NOW", {
        ...NOW,
        compute: () => ({ value: 1 }),
      });
      addToRegistry(functionRegistry, "RAND", {
        ...RAND,
        compute: () => ({ value: 1 }),
      });
      addToRegistry(functionRegistry, "TODAY", {
        ...TODAY,
        compute: () => ({ value: 1 }),
      });
      addToRegistry(functionRegistry, "RANDARRAY", {
        ...RANDARRAY,
        computeArray: () => [
          [{ value: 1 }, { value: 1 }],
          [{ value: 1 }, { value: 1 }],
        ],
      });
      addToRegistry(functionRegistry, "RANDBETWEEN", {
        ...RANDBETWEEN,
        compute: () => ({ value: 1 }),
      });
    });

    test("All exportable formulas", async () => {
      const model = new Model(allExportableFormulasData);
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("All non-exportable formulas", async () => {
      const model = new Model(allNonExportableFormulasData);
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("Non exportable formulas are exported even with a falsy value", async () => {
      const model = new Model({
        sheets: [{ cells: { A1: "=MULTIPLY(100,0)", A2: "=EQ(2,4)" } }],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("can export value and format from non-exportable formulas", async () => {
      const model = new Model();

      addToRegistry(functionRegistry, "NON.EXPORTABLE", {
        description: "a non exportable formula",
        args: [arg('range (any, range<any>, ,default="a")', "")],
        compute: function () {
          return { value: 42, format: "0.00%" };
        },
        isExported: false,
      });

      setCellContent(model, "A1", "=1+NON.EXPORTABLE()");
      setCellContent(model, "A2", "=1+NON.EXPORTABLE(A1)");

      const exported = await getExportedExcelData(model);

      expect(exported.sheets[0].cells["A1"]).toEqual("43");
      expect(exported.sheets[0].cells["A2"]).toEqual("43");
      const formatId = exported.sheets[0].formats["A1"];
      expect(formatId).toEqual(1);
      expect(exported.formats[formatId!]).toEqual("0.00%");

      functionRegistry.remove("NON.EXPORTABLE");
    });

    test("can export value and format from non-exportable formulas that spread", async () => {
      const model = new Model();

      addToRegistry(functionRegistry, "NON.EXPORTABLE.ARRAY.FORMULA", {
        description: "a non exportable formula that spread",
        args: [],
        computeArray: function () {
          return [
            [
              { value: 1, format: "0.00%" },
              { value: 2, format: "0" },
            ],
            [
              { value: 3, format: "0.00" },
              { value: 4, format: "0%" },
            ],
          ];
        },
        isExported: false,
      });

      setCellContent(model, "A1", "=NON.EXPORTABLE.ARRAY.FORMULA()");

      const exported = await getExportedExcelData(model);
      const cells = exported.sheets[0].cells;
      const formats = exported.sheets[0].formats;

      expect(cells["A1"]).toEqual("1");
      expect(cells["A2"]).toEqual("2");
      expect(cells["B1"]).toEqual("3");
      expect(cells["B2"]).toEqual("4");

      const formatId1 = formats["A1"];
      expect(exported.formats[formatId1!]).toEqual("0.00%");

      const formatId2 = formats["A2"];
      expect(exported.formats[formatId2!]).toEqual("0");

      const formatId3 = formats["B1"];
      expect(exported.formats[formatId3!]).toEqual("0.00");

      const formatId4 = formats["B2"];
      expect(exported.formats[formatId4!]).toEqual("0%");

      functionRegistry.remove("NON.EXPORTABLE.ARRAY.FORMULA");
    });

    test("Non exportable functions that is evaluated as nothing (aka empty string)", async () => {
      const model = new Model({
        sheets: [{ cells: { A1: '=join("", A2:A3)' }, rowNumber: 3, colNumber: 1 }],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("Multi-Sheets exportable functions", async () => {
      const model = new Model({
        sheets: [allExportableFormulasData.sheets[0], { cells: { A1: "=abs(10)" } }],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("Multi-Sheet export functions with cross references across sheets", async () => {
      const model = new Model({
        sheets: [
          {
            id: "s1",
            name: "Sheet1",
            cells: { A1: "=sum(Sheet2!A1)", A2: "2" },
          },
          {
            id: "s2",
            name: "Sheet2",
            cells: { A1: "5", A2: "=sum(Sheet1!A2)" },
          },
        ],
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("#BAD_EXPR formula is exported as a string, not a formula", async () => {
      const model = new Model();
      setCellContent(model, "A1", "=THISISBAD())))");
      const xlsx = await exportPrettifiedXlsx(model);
      const sheetFile = xlsx.files.find((file) => file.path === "xl/worksheets/sheet0.xml");
      const stringsFile = xlsx.files.find((file) => file.path === "xl/sharedStrings.xml");
      const sheetXml = parseXML(new XMLString((sheetFile as XLSXExportXMLFile)?.content));
      const sharedStringsXml = parseXML(new XMLString((stringsFile as XLSXExportXMLFile)?.content));
      expect(sheetXml.querySelector("c[r='A1'] v")?.textContent?.trim()).toBe("0"); // 1st string = index 0
      expect(sharedStringsXml.querySelectorAll("si t")[0].textContent?.trim()).toBe(
        "=THISISBAD())))"
      );
    });
  });

  describe("Charts", () => {
    const chartData = {
      sheets: [
        {
          name: "Sheet1",
          // Need a sheet big enough to contain the chart completely.
          colNumber: 25,
          rowNumber: 25,
          rows: {},
          cells: {
            A2: "P1",
            A3: "P2",
            A4: "P3",
            A5: "P4",
            B1: "first column dataset",
            B2: "10",
            B3: "11",
            B4: "12",
            B5: "13",
            C1: "second column dataset",
            C2: "20",
            C3: "19",
            C4: "18",
            C5: "17",
          },
        },
      ],
    };

    test.each([
      ["line", [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }]],
      ["scatter", [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }]],
      ["bar", [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }]],
      ["combo", [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }]],
      ["pie", [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }]],
      ["radar", [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }]],
      ["line", [{ dataRange: "Sheet1!B1:B4" }]],
      ["scatter", [{ dataRange: "Sheet1!B1:B4" }]],
      ["bar", [{ dataRange: "Sheet1!B1:B4" }]],
      ["combo", [{ dataRange: "Sheet1!B1:B4" }]],
      ["pie", [{ dataRange: "Sheet1!B1:B4" }]],
      ["radar", [{ dataRange: "Sheet1!B1:B4" }]],
    ])("simple %s chart with dataset %s", async (chartType: string, dataSets) => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({ dataSets, labelRange: "Sheet1!A2:A4" }),
          type: chartType as "line" | "bar" | "pie" | "combo",
        },
        "1"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test.each(["line", "scatter", "bar", "combo", "radar"])(
      "simple %s chart with customized dataset",
      async (chartType: string) => {
        const model = new Model(chartData);
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [
                {
                  dataRange: "Sheet1!B1:B4",
                  backgroundColor: "#FF0000",
                  yAxisId: "y",
                  label: "coucou",
                },
              ],
              labelRange: "Sheet1!A2:A4",
            }),
            type: chartType as "line" | "bar" | "pie" | "combo",
          },
          "1"
        );
        expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
      }
    );

    test.each(["line", "scatter", "bar", "combo", "radar"])(
      "simple %s chart with customized title",
      async (chartType: string) => {
        const model = new Model(chartData);
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [{ dataRange: "Sheet1!B1:B4" }],
              labelRange: "Sheet1!A2:A4",
            }),
            title: {
              text: "Coucou",
              align: "right",
              bold: true,
              italic: true,
              color: "#ff0000",
            },
            type: chartType as "line" | "bar" | "pie" | "combo" | "radar",
          },
          "1"
        );
        expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
      }
    );

    test.each(["line", "scatter", "bar", "combo", "radar"] as const)(
      "simple %s chart with customized axis",
      async (chartType: string) => {
        const model = new Model(chartData);
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [{ dataRange: "Sheet1!B1:B4", yAxisId: "y1" }],
              labelRange: "Sheet1!A2:A4",
            }),
            axesDesign: {
              x: {
                title: {
                  text: "Coucou",
                  align: "right",
                  bold: true,
                  italic: true,
                  color: "#ff0000",
                },
              },
              y: {
                title: {
                  text: "Coucou 2",
                  align: "left",
                  bold: true,
                  italic: true,
                  color: "#00ff00",
                },
              },
              y1: {
                title: {
                  text: "Coucou 3",
                  align: "center",
                  bold: true,
                  italic: true,
                  color: "#0000ff",
                },
              },
            },
            type: chartType as "line" | "bar" | "pie" | "combo" | "radar",
          },
          "1"
        );
        expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
      }
    );

    test("exported results will not be influenced by `dataSetsHaveTitle` if the dataset contains titles and label range doesn't", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          type: "bar",
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A1:A4",
            dataSetsHaveTitle: true,
          }),
        },
        "1"
      );
      createChart(
        model,
        {
          type: "bar",
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
            dataSetsHaveTitle: true,
          }),
        },
        "2"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("multiple charts in the same sheet", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "line",
        },
        "1"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "bar",
        },
        "2"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("horizontal bar chart", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "bar",
          horizontal: true,
        },
        "2"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("doughnut chart", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "pie",
          isDoughnut: true,
          pieHolePercentage: 50,
        },
        "2"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("pyramid chart", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "pyramid",
        },
        "2"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test.each(["bar", "line", "pie", "radar", "scatter", "combo", "pyramid"] as const)(
      "%s chart without background is exported on white, even in dark mode",
      async (type) => {
        const model = new Model(chartData, { colorScheme: "dark" });
        createChart(
          model,
          {
            ...toChartDataSource({
              dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
              labelRange: "Sheet1!A2:A4",
            }),
            type,
          },
          "2"
        );
        const exportedData = await getExportedExcelData(model);
        expect(exportedData.sheets[0].charts[0].data.backgroundColor).toBe("FFFFFF");
        expect(exportedData.sheets[0].charts[0].data.fontColor).toBe("000000");
      }
    );

    test.each(["bar", "line", "pie", "radar", "scatter", "combo"] as const)(
      "%s chart that aggregate labels is exported as normal chart, ignoring the aggregation",
      async (type) => {
        const model = new Model();
        createChart(model, { aggregated: true, type }, "1");
        const exportedData = await getExportedExcelData(model);
        expect(exportedData.sheets[0].charts.length).toBe(1);
        expect(exportedData.sheets[0].images.length).toBe(0);
      }
    );

    test("Scorecard is exported as an image", async () => {
      const model = new Model({
        sheets: chartData.sheets,
      });
      createScorecardChart(model, TEST_CHART_DATA.scorecard);
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].charts.length).toBe(0);
      expect(exported.sheets[0].images.length).toBe(1);
    });

    test("Gauge Chart is exported as an image", async () => {
      const model = new Model({
        sheets: chartData.sheets,
      });
      createGaugeChart(model, TEST_CHART_DATA.gauge);
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].charts.length).toBe(0);
      expect(exported.sheets[0].images.length).toBe(1);
    });

    test("Images and charts exported as images have a border, like regular charts", async () => {
      const model = new Model();
      createGaugeChart(model, TEST_CHART_DATA.gauge);
      createImage(model, {});
      const exportedXlsx = await model.exportXLSX();
      const drawing = exportedXlsx.files.find((f) => f["contentType"] === "drawing")!["content"];
      const pictures = [...parseXML(drawing).getElementsByTagName("xdr:pic")];
      expect(pictures.length).toBe(2);
      for (const picture of pictures) {
        const border = picture.getElementsByTagName("a:ln")[0];
        expect(border.getAttribute("w")).toBe("9525");
        expect(border.getElementsByTagName("a:srgbClr")[0]?.getAttribute("val")).toBe("D9D9D9");
      }
    });

    test("stacked bar chart", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          stacked: true,
          type: "bar",
        },
        "1"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("charts in different sheets", async () => {
      const model = new Model(chartData);
      createSheet(model, { sheetId: "42" });
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "line",
        },
        "1"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }, { dataRange: "Sheet1!C1:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "bar",
        },
        "2",
        "42"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("chart dataset without title", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B4" }, { dataRange: "Sheet1!C2:C4" }],
            labelRange: "Sheet1!A2:A4",
            dataSetsHaveTitle: false,
          }),
          type: "bar",
        },
        "1"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("chart font color is white with a dark background color", async () => {
      const model = new Model(chartData);
      createSheet(model, { sheetId: "42", name: "She!et2" });
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B4" }, { dataRange: "Sheet1!C2:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "bar",
          background: "#EFEFEF",
        },
        "1"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B4" }, { dataRange: "Sheet1!C2:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "pie",
          background: "#EEEEEE",
        },
        "2"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B4" }, { dataRange: "Sheet1!C2:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "line",
          background: "#DDDDDD",
        },
        "3"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet2!B2:B4" }, { dataRange: "Sheet2!C2:C4" }],
            labelRange: "She!et2!A2:A4",
          }),
          type: "pie",
          background: "#EEEEEE",
        },
        "4"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B4" }, { dataRange: "Sheet1!C2:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "scatter",
          background: "#EEEEEE",
        },
        "5"
      );
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B4" }, { dataRange: "Sheet1!C2:C4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          type: "radar",
          background: "#EEEEEE",
        },
        "6"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("Chart legend is set to none position", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B5" }, { dataRange: "Sheet1!C2:C5" }],
            labelRange: "Sheet1!A2:A5",
          }),
          type: "bar",
          legendPosition: "none",
        },
        "1"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("pie chart with only title dataset", async () => {
      const model = new Model({});
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!A1" }], // only the title cell, no data
            dataSetsHaveTitle: true,
          }),
          type: "pie",
        },
        "1"
      );
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("chart title color is exported", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          title: {
            text: "My title",
            color: "#ff0000",
          },
          type: "bar",
        },
        "1"
      );
      const exportedXlsx = await exportPrettifiedXlsx(model);

      const chartFile = exportedXlsx.files.find((f) => f["contentType"] === "chart")!;
      const xml = parseXML(new XMLString(escapeTagNamespaces(chartFile["content"].toString())));
      const srgbClr = xml.querySelector(
        escapeQueryNameSpaces("c:chart > c:title a:solidFill a:srgbClr")
      );
      expect(srgbClr?.getAttribute("val")).toBe("FF0000");
    });

    test("chart axis title style is exported", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B1:B4" }],
            labelRange: "Sheet1!A2:A4",
          }),
          axesDesign: {
            x: { title: { text: "X axis", color: "#ff0000", bold: true, fontSize: 16 } },
            y: { title: { text: "Y axis", color: "#00ff00", italic: true } },
          },
          type: "bar",
        },
        "1"
      );
      const exportedXlsx = await exportPrettifiedXlsx(model);
      const chartFile = exportedXlsx.files.find((f) => f["contentType"] === "chart")!;
      const xml = parseXML(new XMLString(escapeTagNamespaces(chartFile["content"].toString())));

      const catAxDefRPr = xml.querySelector(escapeQueryNameSpaces("c:catAx c:title a:defRPr"));
      expect(catAxDefRPr?.getAttribute("b")).toBe("1");
      const catAxRPr = xml.querySelector(escapeQueryNameSpaces("c:catAx c:title a:defRPr"));
      expect(catAxRPr?.getAttribute("sz")).toBe("1600");
      const catAxSrgbClr = catAxDefRPr?.querySelector(
        escapeQueryNameSpaces("a:solidFill a:srgbClr")
      );
      expect(catAxSrgbClr?.getAttribute("val")).toBe("FF0000");

      const valAxDefRPr = xml.querySelector(escapeQueryNameSpaces("c:valAx c:title a:defRPr"));
      expect(valAxDefRPr?.getAttribute("i")).toBe("1");
      const valAxSrgbClr = valAxDefRPr?.querySelector(
        escapeQueryNameSpaces("a:solidFill a:srgbClr")
      );
      expect(valAxSrgbClr?.getAttribute("val")).toBe("00FF00");
    });

    test("Export chart overflowing outside the sheet", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B4" }, { dataRange: "Sheet1!C2:C4" }],
            labelRange: "Sheet1!A2:A4",
            dataSetsHaveTitle: false,
          }),
          type: "bar",
        },
        "chartId",
        undefined,
        { figureId: "1" }
      );
      const sheetId = model.getters.getActiveSheetId();
      const end = model.getters.getColDimensions(
        sheetId,
        model.getters.getNumberCols(sheetId) - 1
      ).end;
      updateFigure(model, {
        sheetId: "Sheet1",
        figureId: "1",
        offset: { x: end + 5, y: 0 },
        col: 0,
        row: 0,
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("pie chart with custom colors", async () => {
      const model = new Model(chartData);
      createChart(
        model,
        {
          ...toChartDataSource({
            dataSets: [{ dataRange: "Sheet1!B2:B5" }],
            labelRange: "Sheet1!A2:A5",
            dataSetsHaveTitle: false,
          }),
          type: "pie",
          slicesColors: ["#FF0000", "#00FF00", "#0000FF", "#FFFF00"],
        },
        "1"
      );
      const exported = await model.exportXLSX();
      const chartFile = exported.files.find(
        (f) => f["contentType"] === "chart"
      ) as XLSXExportXMLFile;
      const chartXml = parseXML(new XMLString(chartFile.content));

      const dataPoints = Array.from(chartXml.getElementsByTagName("c:dPt"));
      const expectedColors = ["FF0000", "00FF00", "0000FF", "FFFF00"];
      expect(
        dataPoints.map((dPt) => dPt.getElementsByTagName("a:srgbClr")[0]?.getAttribute("val"))
      ).toEqual(expectedColors);
    });
  });

  describe("Images", () => {
    const getModelData = () => ({
      sheets: [
        {
          name: "Sheet1",
          colNumber: 25,
          rowNumber: 25,
        },
      ],
    });

    test("simple image", async () => {
      const model = new Model(getModelData());
      createImage(model, {});
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("multiple images in the same sheet", async () => {
      const model = new Model(getModelData());
      createImage(model, {});
      createImage(model, { offset: { x: 2, y: 2 } });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("images in different sheets", async () => {
      const model = new Model(getModelData());
      createSheet(model, { sheetId: "42" });
      createImage(model, {});
      createImage(model, {
        sheetId: "42",
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("image overflowing outside the sheet", async () => {
      const model = new Model(getModelData());
      createImage(model, {});
      const sheetId = model.getters.getActiveSheetId();
      const end = model.getters.getColDimensions(
        sheetId,
        model.getters.getNumberCols(sheetId) - 1
      ).end;
      updateFigure(model, {
        sheetId,
        figureId: "1",
        offset: { x: end + 5, y: 0 },
        col: 0,
        row: 0,
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test("image larger than the sheet", async () => {
      const { model, viewPlugin } = makeViewportsPlugin(new Model(getModelData()));
      const maxSheetSize = viewPlugin.mainViewportRect;
      createImage(model, {
        size: {
          width: 100000 + maxSheetSize.width,
          height: 100000 + maxSheetSize.height,
        },
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });
  });

  test("multiple elements are exported in the correct order", async () => {
    const model = new Model();
    setCellContent(model, "A1", "[label](url.com)");
    merge(model, "F10:F12");
    createChart(
      model,
      {
        ...toChartDataSource({
          dataSets: [{ dataRange: "Sheet1!B2:B4" }, { dataRange: "Sheet1!C2:C4" }],
          labelRange: "Sheet1!A2:A4",
          dataSetsHaveTitle: false,
        }),
        type: "bar",
      },
      "1"
    );
    addEqualCf(model, "A1", { bold: true }, "1", "42");
    expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
  });

  test("link cells", async () => {
    const model = new Model();
    setCellContent(model, "A1", "[label](url.com)");
    setCellContent(model, "A2", "[label](http://url.com)");
    setCellContent(model, "A3", `[Sheet1](${buildSheetLink(model.getters.getActiveSheetId())})`);
    setCellContent(
      model,
      "A4",
      `[custom link label](${buildSheetLink(model.getters.getActiveSheetId())})`
    );
    setCellContent(
      model,
      "A5",
      `[Sheet1](${buildSheetLink("invalid id because the sheet was deleted")})`
    );
    expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
  });

  test("Workbook with hidden sheet", async () => {
    const model = new Model({ sheets: [{ id: "sheet0" }, { id: "sheet1", isVisible: false }] });
    expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
  });

  test("Workbook with colored sheet", async () => {
    const model = new Model({ sheets: [{ id: "sheet0" }, { id: "sheet1", color: "#FF0000" }] });
    expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
  });

  test("Sheet with frozen panes", async () => {
    const model = new Model({
      sheets: [{ id: "sheet0" }, { id: "sheet1", panes: { xSplit: 1, ySplit: 2 } }],
    });
    expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
  });

  test("Sheet with hide gridlines", async () => {
    const model = new Model({
      sheets: [{ id: "sheet0" }, { id: "sheet1", areGridLinesVisible: true }],
    });
    expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
  });

  test("Sheet that has been locked", async () => {
    const model = new Model({
      sheets: [{ id: "sheet0" }, { id: "sheet1", isLocked: true }],
    });
    expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
  });

  describe("Export data filters", () => {
    test("Table headers formula are replaced with their evaluated formatted value", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:A4");
      setCellContent(model, "A1", "=DATE(1,1,1)");
      setCellContent(model, "A2", "=DATE(1,1,1)");
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].cells["A1"]).toEqual("1/1/1901");
      expect(exported.sheets[0].cellValues["A1"]).toEqual("1/1/1901");

      expect(exported.sheets[0].cells["A2"]).toEqual("=DATE(1,1,1)");
      expect(exported.sheets[0].cellValues["A2"]).toEqual(367);
    });

    test("Table headers are replaced by unique value", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:B4");
      setCellContent(model, "A1", "Hello");
      setCellContent(model, "B1", "Hello");
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].cells["A1"]).toEqual("Hello");
      expect(exported.sheets[0].cellValues["A1"]).toEqual("Hello");

      expect(exported.sheets[0].cells["B1"]).toEqual("Hello2");
      expect(exported.sheets[0].cellValues["B1"]).toEqual("Hello2");
    });

    test("Table headers are replaced by unique formatted value even if table has no filters", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:A4", { ...DEFAULT_TABLE_CONFIG, hasFilters: false });
      setCellContent(model, "A1", "=DATE(1,1,1)");
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].cells["A1"]).toEqual("1/1/1901");
    });

    test("Table style is correctly exported", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:B4", {
        totalRow: true,
        firstColumn: true,
        lastColumn: true,
        numberOfHeaders: 1,
        bandedRows: true,
        bandedColumns: true,
        styleId: "TableStyleMedium9",
      });
      setCellContent(model, "A4", "5");
      setCellContent(model, "B4", "=65+9");
      const exported = await exportPrettifiedXlsx(model);
      const tableFile = exported.files.find((file) => file.path === "xl/tables/table1.xml");
      const xml = parseXML(new XMLString((tableFile as XLSXExportXMLFile)?.content));

      const table = xml.querySelector("table");
      expect(table?.getAttribute("headerRowCount")).toEqual("1");
      expect(table?.getAttribute("totalsRowCount")).toEqual("1");

      const tableStyle = xml.querySelector("tableStyleInfo");
      expect(tableStyle?.getAttribute("name")).toEqual("TableStyleMedium9");
      expect(tableStyle?.getAttribute("showFirstColumn")).toEqual("1");
      expect(tableStyle?.getAttribute("showLastColumn")).toEqual("1");
      expect(tableStyle?.getAttribute("showRowStripes")).toEqual("1");
      expect(tableStyle?.getAttribute("showColumnStripes")).toEqual("1");

      const worksheet = exported.files.find((file) => file.path === "xl/worksheets/sheet0.xml");
      const sheetXML = parseXML(new XMLString((worksheet as XLSXExportXMLFile)?.content));
      const A4 = sheetXML.querySelector("worksheet row c[r='A4']");
      expect(A4?.getAttribute("t")).toEqual("s"); // A4 was exported as a string
      const tableCol2 = xml.querySelector("tableColumn[id='2']");
      expect(tableCol2?.getAttribute("totalsRowFunction")).toEqual("custom"); // Column with B4 has a custom total row function

      expect(tableFile).toMatchSnapshot();
    });

    test("Filtered values are exported and rows are hidden", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:B4");
      setCellContent(model, "A2", "Hello");
      setCellContent(model, "A3", "Konnichiwa");
      setCellContent(model, "A4", '=CONCAT("Bon", "jour")');
      updateFilter(model, "A1", ["Konnichiwa"]);
      const exported = await getExportedExcelData(model);
      // Filtered values are the values that are displayed in xlsx, not the values that are hidden
      expect(exported.sheets[0].tables[0].filters[0].displayedValues).toEqual(["Hello", "Bonjour"]);
      expect(exported.sheets[0].rows[2].isHidden).toBeTruthy();
    });

    test("Empty filters aren't exported", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:B4");
      setCellContent(model, "A2", "Hello");
      setCellContent(model, "B2", "Hello");
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].tables[0].filters).toHaveLength(0);
    });

    test("Tables with only one row are not exported", async () => {
      const model = new Model();
      setCellContent(model, "A1", "Hello");
      setCellContent(model, "B1", "Hello");
      createTableWithFilter(model, "A1:B1");
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].tables).toHaveLength(0);
    });

    test("Filtered values are not duplicated", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:B4");
      setCellContent(model, "A2", "Konnichiwa");
      setCellContent(model, "A3", "Konnichiwa");
      setCellContent(model, "A4", "5");
      updateFilter(model, "A1", ["5"]);
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].tables[0].filters[0].displayedValues).toEqual(["Konnichiwa"]);
    });

    test("Empty cells are not added to displayedValues", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:B4");
      setCellContent(model, "A2", "5");
      updateFilter(model, "A1", ["5"]);
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].tables[0].filters[0].displayedValues).toEqual([]);
    });

    test("Formulas evaluated to empty string are not added to displayedValues", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:B4");
      setCellContent(model, "A2", "5");
      updateFilter(model, "A1", ["5"]);
      setCellContent(model, "A3", '=""');
      const exported = await getExportedExcelData(model);
      expect(exported.sheets[0].tables[0].filters[0].displayedValues).toEqual([]);
      expect(exported.sheets[0].tables[0].filters[0].displayBlanks).toEqual(true);
    });

    test("Export data filters snapshot", async () => {
      const model = new Model();
      createTableWithFilter(model, "A1:C4");

      setCellContent(model, "A1", "Hello");
      setCellContent(model, "A2", "5");
      setCellContent(model, "A3", "5");
      setCellContent(model, "A4", "78");
      updateFilter(model, "A1", ["5"]);

      setCellContent(model, "B1", "Hello");
      setCellContent(model, "B2", '=""');
      setCellContent(model, "B3", "5");
      updateFilter(model, "B1", ["5"]);

      setCellContent(model, "C1", "56");
      setCellContent(model, "C2", "5");
      updateFilter(model, "C2", ["5"]);

      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });
  });

  test("Invalid ASCII characters are escaped in XML", async () => {
    const model = new Model({ sheets: [{ rowNumber: 200 }] });
    for (let i = 0; i < 127; i++) {
      setCellContent(model, toXC(0, i), String.fromCharCode(i));
    }
    expect(() => exportPrettifiedXlsx(model)).not.toThrow();
  });

  test("Cells with plain text format are exported in the shared strings", async () => {
    const model = new Model();
    setFormat(model, "A1", "@");
    setCellContent(model, "A1", "0006");

    expect(getCellContent(model, "A1")).toEqual("0006");
    const exportedXlsx = await exportPrettifiedXlsx(model);
    const sharedStrings = exportedXlsx.files.find(
      (file) => file.path === "xl/sharedStrings.xml"
    ) as XLSXExportXMLFile;
    expect(sharedStrings.content).toContain("0006");
  });

  describe("Header grouping export", () => {
    test.each<Dimension>(["ROW", "COL"])("Simple grouped headers %s", async (dim) => {
      const model = new Model();
      groupHeaders(model, dim, 0, 2);
      foldHeaderGroup(model, dim, 0, 2);

      const xlsxExport = await getExportedExcelData(model);
      const headers = dim === "COL" ? xlsxExport.sheets[0].cols : xlsxExport.sheets[0].rows;
      expect(headers).toMatchObject({
        0: { isHidden: true, outlineLevel: 1 },
        1: { isHidden: true, outlineLevel: 1 },
        2: { isHidden: true, outlineLevel: 1 },
        3: { isHidden: false, collapsed: true },
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });

    test.each<Dimension>(["COL", "ROW"])("Nested grouped headers %s", async (dim) => {
      const model = new Model();
      groupHeaders(model, dim, 0, 6);
      groupHeaders(model, dim, 1, 3);
      foldHeaderGroup(model, dim, 1, 3);

      const xlsxExport = await getExportedExcelData(model);
      const headers = dim === "COL" ? xlsxExport.sheets[0].cols : xlsxExport.sheets[0].rows;
      expect(headers).toMatchObject({
        0: { isHidden: false, outlineLevel: 1 },
        1: { isHidden: true, outlineLevel: 2 },
        2: { isHidden: true, outlineLevel: 2 },
        3: { isHidden: true, outlineLevel: 2 },
        4: { isHidden: false, outlineLevel: 1, collapsed: true },
        5: { isHidden: false, outlineLevel: 1 },
        6: { isHidden: false, outlineLevel: 1 },
      });
      expect(await exportPrettifiedXlsx(model)).toMatchSnapshot();
    });
  });

  test("Sheet names longer than 31 characters are sliced in the Excel Export", async () => {
    const model = new Model();
    const longSheetName = "a".repeat(40);
    const longSheetNameWithSpaces = "Hey " + "a".repeat(40);
    createSheet(model, { name: longSheetNameWithSpaces });
    createSheet(model, { name: longSheetName });
    setCellContent(model, "A1", `='${longSheetNameWithSpaces}'!A1`);
    createChart(model, {
      type: "bar",
      ...toChartDataSource({
        dataSets: [{ dataRange: `${longSheetName}!A1:A4` }],
        labelRange: `${longSheetName}!A1:A4`,
      }),
    });

    const fixedSheetName = "a".repeat(31);
    const fixedSheetNameWithSpaces = "Hey " + "a".repeat(27);
    const exportedData = await getExportedExcelData(model);
    expect(exportedData.sheets[1].name).toBe(fixedSheetName);
    expect(exportedData.sheets[0].cells["A1"]).toBe(`='${fixedSheetNameWithSpaces}'!A1`);
    expect(exportedData.sheets[0].cells["A1"]).toBe(`='${fixedSheetNameWithSpaces}'!A1`);
    expect(exportedData.sheets[0].charts[0].data.labelRange).toBe(`${fixedSheetName}!A2:A4`);
    expect(exportedData.sheets[0].charts[0].data.dataSets[0]).toEqual({
      label: {
        reference: `${fixedSheetName}!A1`,
      },
      range: `${fixedSheetName}!A2:A4`,
      rightYAxis: false,
    });
  });

  test("Avoid duplicated sheet names in excel export if multiple sliced names are the same", async () => {
    const model = new Model();
    createSheet(model, { name: "a".repeat(40) });
    createSheet(model, { name: "a".repeat(41) });
    createSheet(model, { name: "a".repeat(42) });
    const exportedExcelData = await getExportedExcelData(model);
    expect(exportedExcelData.sheets[1].name).toBe("a".repeat(31));
    expect(exportedExcelData.sheets[2].name).toBe("a".repeat(30) + "1");
    expect(exportedExcelData.sheets[3].name).toBe("a".repeat(30) + "2");
  });

  test("Cells whose content are the same as a too long sheet name are not changed", async () => {
    const model = new Model();
    const longFormula = "=A1+A2+A3+A4+A5+A6+A7+A8+A9+A10+A11+A12+A13+A14+A15+A16";
    createSheet(model, { name: longFormula });
    setCellContent(model, "A1", longFormula);
    const exportedExcelData = await getExportedExcelData(model);
    expect(exportedExcelData.sheets[1].name).toBe(longFormula.slice(0, 31));
    expect(exportedExcelData.sheets[0].cells["A1"]).toBe(longFormula);
    expect(exportedExcelData.sheets[0].cells["A1"]).toBe(longFormula);
  });

  test("Can export named ranges", async () => {
    const model = new Model();
    createSheet(model, { name: "Sheet 2", sheetId: "sh2Id" });
    createNamedRange(model, "MyNamedRange", "A1:B2");
    createNamedRange(model, "MySecondNamedRange", "C:C", "sh2Id");

    const exportedXlsx = await model.exportXLSX();
    const workbook = exportedXlsx.files.find((f) => f["contentType"] === "workbook")!["content"];
    const xml = parseXML(workbook);

    const namedRanges = xml.querySelectorAll("definedNames definedName");
    expect(namedRanges.length).toBe(2);
    expect(namedRanges[0].getAttribute("name")).toBe("MyNamedRange");
    expect(namedRanges[0].textContent).toBe("Sheet1!$A$1:$B$2");
    expect(namedRanges[1].getAttribute("name")).toBe("MySecondNamedRange");
    expect(namedRanges[1].textContent).toBe("'Sheet 2'!$C:$C");
  });

  test("src/xlsx/functions/cells.ts:108 — sheet name of a trim reference stays quoted", () => {
    expect(adaptFormulaToExcel("='My Sheet'!A1.:.B2")).toEqual("_xlfn._TRO_ALL('My Sheet'!A1:B2)");
  });

  test("src/helpers/range.ts:168 — named ranges are exported without trim operator", async () => {
    const model = new Model({
      sheets: [{ id: "sheet1", name: "Sheet1" }],
      namedRanges: { MyRange: "Sheet1!A1.:.B2" },
    });
    const exported = await exportPrettifiedXlsx(model);
    const workbook = exported.files.find((file) => file.path.endsWith("workbook.xml"))!;
    const xml = parseXML(workbook["content"]);
    expect(xml.querySelector("definedNames definedName")!.textContent).toBe("Sheet1!$A$1:$B$2");
  });

  test("src/helpers/range.ts:168 — chart ranges are exported without trim operator", async () => {
    const model = new Model();
    createChart(model, {
      ...toChartDataSource({ dataSets: [{ dataRange: "A1:A5" }], labelRange: "B1.:.B5" }),
      type: "bar",
    });
    const exported = await exportPrettifiedXlsx(model);
    const contents = exported.files.map((file) => file["content"] ?? "").join("");
    expect(contents).not.toContain(".:.");
  });
});

describe("XML parser", () => {
  test("simple xml", () => {
    const document = parseXML(escapeXml`<hello>Raoul</hello>`);
    expect(document.firstElementChild?.outerHTML).toBe("<hello>Raoul</hello>");
  });

  test("error on the first line", () => {
    expect(() => parseXML(escapeXml`<hello>Raoul/hello>`)).toThrow(
      `XML string could not be parsed: 1:19: unclosed tag: hello\n<hello>Raoul/hello>`
    );
  });

  test("error in the middle", () => {
    const xmlString = escapeXml/*xml*/ `<root>
        <hello>1</hello>
        <hello>2</hello>
        <hello>3</WRONG_TAG>
        <hello>4</hello>
        <hello>5</hello>
        <hello>6</hello>
      </root>
    `;
    const errorMessage = `XML string could not be parsed: 4:28: unexpected close tag.
        <hello>1</hello>
        <hello>2</hello>
        <hello>3</WRONG_TAG>
        <hello>4</hello>
        <hello>5</hello>`;
    expect(() => parseXML(xmlString)).toThrow(errorMessage);
  });

  test("error at the end", () => {
    const xmlString = escapeXml/*xml*/ `<root>
        <hello>1</hello>
        <hello>2</hello>
        <hello>3</hello>
      </WRONG_TAG>
    `;
    const errorMessage = `XML string could not be parsed: 5:18: unexpected close tag.
        <hello>2</hello>
        <hello>3</hello>
      </WRONG_TAG>`;
    expect(() => parseXML(xmlString)).toThrow(errorMessage);
  });
});
