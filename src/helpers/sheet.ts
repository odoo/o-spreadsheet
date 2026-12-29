import { _t } from "../translation";
import { Dimension, Getters, HeaderIndex, Row } from "../types";
import { getUnquotedSheetName, isDefined } from "./misc";

export function createDefaultRows(rowNumber: number): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < rowNumber; i++) {
    const row = {
      cells: {},
    };
    rows.push(row);
  }
  return rows;
}

export function moveHeaderIndexesOnHeaderAddition(
  indexHeaderAdded: HeaderIndex,
  numberAdded: number,
  headers: HeaderIndex[]
): HeaderIndex[] {
  return headers.map((header) => {
    if (header >= indexHeaderAdded) {
      return header + numberAdded;
    }
    return header;
  });
}

export function moveHeaderIndexesOnHeaderDeletion(
  deletedHeaders: HeaderIndex[],
  headers: HeaderIndex[]
): HeaderIndex[] {
  deletedHeaders = [...deletedHeaders].sort((a, b) => b - a);
  return headers
    .map((header) => {
      for (const deletedHeader of deletedHeaders) {
        if (header > deletedHeader) {
          header--;
        } else if (header === deletedHeader) {
          return undefined;
        }
      }
      return header;
    })
    .filter(isDefined);
}

export function getNumberOfHeadersToInsert(getters: Getters, dimension: Dimension): number {
  let toInsert: number;
  const activeHeaders = dimension === "ROW" ? getters.getActiveRows() : getters.getActiveCols();
  if (activeHeaders.size) {
    toInsert = activeHeaders.size;
  } else {
    const { top, bottom, left, right } = getters.getSelectedZones()[0];
    toInsert = dimension === "ROW" ? bottom - top + 1 : right - left + 1;
  }
  const quantityAllowed = getters.getAllowedQuantityForAddingHeaders(
    getters.getActiveSheetId(),
    dimension
  );
  return Math.min(toInsert, quantityAllowed);
}

export function getNextSheetName(existingNames: string[], baseName: string = "Sheet"): string {
  let i = 1;
  let name = `${baseName}${i}`;
  while (existingNames.includes(name)) {
    name = `${baseName}${i}`;
    i++;
  }
  return name;
}

export function getDuplicateSheetName(nameToDuplicate: string, existingNames: string[]): string {
  let i = 1;
  const baseName = _t("Copy of %s", nameToDuplicate);
  let name = baseName.toString();
  while (existingNames.includes(name)) {
    name = `${baseName} (${i})`;
    i++;
  }
  return name;
}

export function isSheetNameEqual(name1: string | undefined, name2: string | undefined): boolean {
  if (name1 === undefined || name2 === undefined) {
    return false;
  }
  return (
    getUnquotedSheetName(name1.trim().toUpperCase()) ===
    getUnquotedSheetName(name2.trim().toUpperCase())
  );
}
