import { positions, toXC, toZone } from "../../helpers";
import {
  XLSXCell,
  XLSXColumn,
  XLSXConditionalFormat,
  XLSXDataValidation,
  XLSXFigure,
  XLSXFileStructure,
  XLSXFormula,
  XLSXHyperLink,
  XLSXImportFile,
  XLSXOutlineProperties,
  XLSXPivotTable,
  XLSXRow,
  XLSXSheetFormat,
  XLSXSheetProperties,
  XLSXSheetState,
  XLSXSheetView,
  XLSXSheetWorkbookInfo,
  XLSXTable,
  XLSXTheme,
  XLSXWorksheet,
} from "../../types/xlsx";
import { EXCEL_DEFAULT_COL_WIDTH, EXCEL_DEFAULT_ROW_HEIGHT } from "../constants";
import { CELL_TYPE_CONVERSION_MAP } from "../conversion";
import { XLSXImportWarningManager } from "../helpers/xlsx_parser_error_manager";
import { XlsxBaseExtractor } from "./base_extractor";
import { XlsxCfExtractor } from "./cf_extractor";
import { XlsxDataValidationExtractor } from "./data_validation_extractor";
import { XlsxFigureExtractor } from "./figure_extractor";
import { XlsxPivotExtractor } from "./pivot_extractor";
import { XlsxTableExtractor } from "./table_extractor";

export class XlsxSheetExtractor extends XlsxBaseExtractor {
  theme?: XLSXTheme;

  constructor(
    sheetFile: XLSXImportFile,
    xlsxStructure: XLSXFileStructure,
    warningManager: XLSXImportWarningManager,
    theme: XLSXTheme | undefined
  ) {
    super(sheetFile, xlsxStructure, warningManager);
    this.theme = theme;
  }

  getSheet(): XLSXWorksheet {
    return this.mapOnElements(
      { query: "worksheet", parent: this.rootFile.file.xml },
      (sheetElement): XLSXWorksheet => {
        const sheetWorkbookInfo = this.getSheetWorkbookInfo();
        return {
          sheetName: this.extractSheetName(),
          sheetViews: this.extractSheetViews(sheetElement),
          sheetFormat: this.extractSheetFormat(sheetElement),
          sheetProperties: this.extractSheetProperties(sheetElement),
          cols: this.extractCols(sheetElement),
          rows: this.extractRows(sheetElement),
          sharedFormulas: this.extractSharedFormulas(sheetElement),
          merges: this.extractMerges(sheetElement),
          cfs: this.extractConditionalFormats(),
          dataValidations: this.extractDataValidations(),
          figures: this.extractFigures(sheetElement),
          hyperlinks: this.extractHyperLinks(sheetElement),
          tables: this.extractTables(sheetElement),
          pivotTables: this.extractPivotTables(),
          isVisible: sheetWorkbookInfo.state === "visible",
        };
      }
    )[0];
  }

  private extractSheetViews(worksheet: Element): XLSXSheetView[] {
    return this.mapOnElements(
      { parent: worksheet, query: "sheetView" },
      (sheetViewElement): XLSXSheetView => {
        const paneElement = this.querySelector(sheetViewElement, "pane");
        return {
          tabSelected: this.extractAttr(sheetViewElement, "tabSelected", {
            default: false,
          }).asBool(),
          showFormulas: this.extractAttr(sheetViewElement, "showFormulas", {
            default: false,
          }).asBool(),
          showGridLines: this.extractAttr(sheetViewElement, "showGridLines", {
            default: true,
          }).asBool(),
          showRowColHeaders: this.extractAttr(sheetViewElement, "showRowColHeaders", {
            default: true,
          }).asBool(),
          pane: {
            xSplit: paneElement
              ? this.extractAttr(paneElement, "xSplit", { default: 0 }).asNum()
              : 0,
            ySplit: paneElement
              ? this.extractAttr(paneElement, "ySplit", { default: 0 }).asNum()
              : 0,
          },
        };
      }
    );
  }

  /** Id of the relationship of the workbook targeting this sheet */
  private getWorkbookRelationshipId(): string {
    const workbook = this.xlsxFileStructure.workbook;
    const workbookRels = this.extractRelationships(workbook.file, workbook.rels!);
    return workbookRels.find((rel) => rel.target === this.rootFile.file.fileName)!.id;
  }

  private extractSheetName(): string {
    const relId = this.getWorkbookRelationshipId();

    // Having a namespace in the attributes names mess with the querySelector, and the behavior is not the same
    // for every XML parser. So we'll search manually instead of using a querySelector to search for an attribute value.
    for (const sheetElement of this.querySelectorAll(
      this.xlsxFileStructure.workbook.file.xml,
      "sheet"
    )) {
      if (sheetElement.attributes["r:id"].value === relId) {
        return sheetElement.attributes["name"].value;
      }
    }
    throw new Error("Missing sheet name");
  }

  private getSheetWorkbookInfo(): XLSXSheetWorkbookInfo {
    const relId = this.getWorkbookRelationshipId();

    const workbookSheets = this.mapOnElements(
      { parent: this.xlsxFileStructure.workbook.file.xml, query: "sheet" },
      (sheetElement): XLSXSheetWorkbookInfo => {
        return {
          relationshipId: this.extractAttr(sheetElement, "r:id", { required: true }).asString(),
          sheetId: this.extractAttr(sheetElement, "sheetId", { required: true }).asString(),
          sheetName: this.extractAttr(sheetElement, "name", { required: true }).asString(),
          state: this.extractAttr(sheetElement, "state", {
            default: "visible",
          }).asString() as XLSXSheetState,
        };
      }
    );

    const info = workbookSheets.find((info) => info.relationshipId === relId);
    if (!info) {
      throw new Error("Cannot find corresponding workbook sheet");
    }
    return info;
  }

  private extractConditionalFormats(): XLSXConditionalFormat[] {
    return new XlsxCfExtractor(
      this.rootFile,
      this.xlsxFileStructure,
      this.warningManager,
      this.theme
    ).extractConditionalFormattings();
  }

  private extractDataValidations(): XLSXDataValidation[] {
    return new XlsxDataValidationExtractor(
      this.rootFile,
      this.xlsxFileStructure,
      this.warningManager,
      this.theme
    ).extractDataValidations();
  }

  private extractFigures(worksheet: Element): XLSXFigure[] {
    const figures = this.mapOnElements(
      { parent: worksheet, query: "drawing" },
      (drawingElement): XLSXFigure[] => {
        const drawingId = this.extractAttr(drawingElement, "r:id", { required: true })?.asString();
        const drawingFile = this.getTargetXmlFile(this.relationships[drawingId])!;

        return new XlsxFigureExtractor(
          drawingFile,
          this.xlsxFileStructure,
          this.warningManager
        ).extractFigures();
      }
    )[0];

    return figures || [];
  }

  private extractTables(worksheet: Element): XLSXTable[] {
    return this.mapOnElements(
      { query: "tablePart", parent: worksheet },
      (tablePartElement): XLSXTable => {
        const tableId = this.extractAttr(tablePartElement, "r:id", { required: true })?.asString();
        const tableFile = this.getTargetXmlFile(this.relationships[tableId])!;

        const tableExtractor = new XlsxTableExtractor(
          tableFile,
          this.xlsxFileStructure,
          this.warningManager
        );
        return tableExtractor.getTable();
      }
    );
  }

  private extractPivotTables(): XLSXPivotTable[] {
    try {
      return Object.values(this.relationships)
        .filter((relationship) => relationship.type.endsWith("pivotTable"))
        .map((pivotRelationship) => {
          const pivotFile = this.getTargetXmlFile(pivotRelationship)!;
          return new XlsxPivotExtractor(
            pivotFile,
            this.xlsxFileStructure,
            this.warningManager
          ).getPivotTable();
        });
    } catch (e) {
      this.catchErrorOnElement(e);
      return [];
    }
  }

  private extractMerges(worksheet: Element): string[] {
    return this.mapOnElements({ parent: worksheet, query: "mergeCell" }, (mergeElement): string => {
      return this.extractAttr(mergeElement, "ref", { required: true }).asString();
    });
  }

  private extractSheetFormat(worksheet: Element): XLSXSheetFormat | undefined {
    const formatElement = this.querySelector(worksheet, "sheetFormatPr");
    if (!formatElement) {
      return undefined;
    }

    return {
      defaultColWidth: this.extractAttr(formatElement, "defaultColWidth", {
        default: EXCEL_DEFAULT_COL_WIDTH.toString(),
      }).asNum()!,
      defaultRowHeight: this.extractAttr(formatElement, "defaultRowHeight", {
        default: EXCEL_DEFAULT_ROW_HEIGHT.toString(),
      }).asNum()!,
    };
  }

  private extractSheetProperties(worksheet: Element): XLSXSheetProperties | undefined {
    const propertiesElement = this.querySelector(worksheet, "sheetPr");
    if (!propertiesElement) {
      return undefined;
    }

    return {
      outlinePr: this.extractSheetOutlineProperties(propertiesElement),
      tabColor: this.extractColor(this.querySelector(propertiesElement, "tabColor"), this.theme),
    };
  }

  private extractSheetOutlineProperties(
    sheetProperties: Element
  ): XLSXOutlineProperties | undefined {
    const properties = this.querySelector(sheetProperties, "outlinePr");
    if (!properties) {
      return undefined;
    }

    return {
      summaryBelow: this.extractAttr(properties, "summaryBelow", { default: true }).asBool()!,
      summaryRight: this.extractAttr(properties, "summaryRight", { default: true }).asBool()!,
    };
  }
  private extractCols(worksheet: Element): XLSXColumn[] {
    return this.mapOnElements(
      { parent: worksheet, query: "cols col" },
      (colElement): XLSXColumn => {
        return {
          width: this.extractAttr(colElement, "width")?.asNum(),
          customWidth: this.extractAttr(colElement, "customWidth")?.asBool(),
          bestFit: this.extractAttr(colElement, "bestFit")?.asBool(),
          hidden: this.extractAttr(colElement, "hidden")?.asBool(),
          min: this.extractAttr(colElement, "min", { required: true })?.asNum(),
          max: this.extractAttr(colElement, "max", { required: true })?.asNum(),
          styleIndex: this.extractAttr(colElement, "style")?.asNum(),
          outlineLevel: this.extractAttr(colElement, "outlineLevel")?.asNum(),
          collapsed: this.extractAttr(colElement, "collapsed")?.asBool(),
        };
      }
    );
  }

  private extractRows(worksheet: Element): XLSXRow[] {
    const spilledCells = new Set<string>();
    return this.mapOnElements(
      { parent: worksheet, query: "sheetData row" },
      (rowElement): XLSXRow => {
        return {
          index: this.extractAttr(rowElement, "r", { required: true })?.asNum(),
          cells: this.extractCells(rowElement, spilledCells),
          height: this.extractAttr(rowElement, "ht")?.asNum(),
          customHeight: this.extractAttr(rowElement, "customHeight")?.asBool(),
          hidden: this.extractAttr(rowElement, "hidden")?.asBool(),
          styleIndex: this.extractAttr(rowElement, "s")?.asNum(),
          outlineLevel: this.extractAttr(rowElement, "outlineLevel")?.asNum(),
          collapsed: this.extractAttr(rowElement, "collapsed")?.asBool(),
        };
      }
    );
  }

  private extractCells(row: Element, spilledCells: Set<string>): XLSXCell[] {
    return this.mapOnElements({ parent: row, query: "c" }, (cellElement): XLSXCell => {
      const xc = this.extractAttr(cellElement, "r", { required: true })?.asString();
      const formula = this.extractCellFormula(cellElement);
      const cellType =
        CELL_TYPE_CONVERSION_MAP[this.extractAttr(cellElement, "t", { default: "n" }).asString()];

      if (formula?.ref && formula.sharedIndex === undefined) {
        const zone = toZone(formula.ref);
        for (const { col, row } of positions(zone)) {
          const followerXc = toXC(col, row);
          if (followerXc !== xc) {
            spilledCells.add(followerXc);
          }
        }
      }
      let cellValue: string | undefined;

      const isSpilled = spilledCells.has(xc);
      if (!isSpilled) {
        const textSelector = cellType === "inlineStr" ? "is" : "v";
        cellValue = this.extractChildTextContent(cellElement, textSelector) ?? undefined;
      }

      return {
        xc,
        styleIndex: this.extractAttr(cellElement, "s")?.asNum(),
<<<<<<< f09ca1786354afbc98977e0fb362ecec839794bf
        type: CELL_TYPE_CONVERSION_MAP[
          this.extractAttr(cellElement, "t", { default: "n" })?.asString()
        ],
        value: isSpilled ? undefined : this.extractChildTextContent(cellElement, "v") ?? undefined,
||||||| 8b8dba8952cfc59b45f93efeb32d43c6df410787
        type: CELL_TYPE_CONVERSION_MAP[
          this.extractAttr(cellElement, "t", { default: "n" }).asString()
        ],
        value: isSpilled ? undefined : this.extractChildTextContent(cellElement, "v") ?? undefined,
=======
        type: cellType,
        value: cellValue,
>>>>>>> 12f624abbafcd0ae364a01e2ebaa560ccf515143
        formula: isSpilled ? undefined : formula,
      };
    });
  }

  private extractCellFormula(cellElement: Element): XLSXFormula | undefined {
    const formulaElement = this.querySelector(cellElement, "f");
    if (!formulaElement) {
      return undefined;
    }
    const content = this.extractTextContent(formulaElement);
    const sharedIndex = this.extractAttr(formulaElement, "si")?.asNum();
    const ref = this.extractAttr(formulaElement, "ref")?.asString();

    // This is the case of spilled cells of array formulas where <f> is empty
    if ((content === undefined || content.trim() === "") && sharedIndex === undefined) {
      return undefined;
    }
    return { content, sharedIndex, ref };
  }

  private extractHyperLinks(worksheet: Element): XLSXHyperLink[] {
    return this.mapOnElements(
      { parent: worksheet, query: "hyperlink" },
      (linkElement): XLSXHyperLink => {
        const relId = this.extractAttr(linkElement, "r:id")?.asString();
        return {
          xc: this.extractAttr(linkElement, "ref", { required: true })?.asString(),
          location: this.extractAttr(linkElement, "location")?.asString(),
          display: this.extractAttr(linkElement, "display")?.asString(),
          relTarget: relId ? this.relationships[relId].target : undefined,
        };
      }
    );
  }

  private extractSharedFormulas(worksheet: Element): string[] {
    const sfElements = this.querySelectorAll(worksheet, `f[si][ref]`);
    const sfMap: Record<number, string> = {};
    for (const sfElement of sfElements) {
      const index = this.extractAttr(sfElement, "si", { required: true }).asNum();
      const formula = this.extractTextContent(sfElement, { required: true });
      sfMap[index] = formula;
    }

    const sfs: string[] = [];
    for (let i = 0; i < Object.keys(sfMap).length; i++) {
      if (!sfMap[i]) {
        this.warningManager.addParsingWarning(
          `Missing shared formula ${i}, replacing it by empty formula`
        );
        sfs.push("");
      } else {
        sfs.push(sfMap[i]);
      }
    }
    return sfs;
  }
}
