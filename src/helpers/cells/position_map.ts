import { CellPosition, UID, Zone } from "../../types/misc";
import { deepEquals } from "../misc";

export class PositionMap<T> {
  private map: Record<UID, Record<number, Record<number, T>>> = {};

  constructor(entries: Iterable<readonly [CellPosition, T]> = []) {
    for (const [position, value] of entries) {
      this.set(position, value);
    }
  }

  set({ sheetId, col, row }: CellPosition, value: T) {
    const map = this.map;
    if (!map[sheetId]) {
      map[sheetId] = {};
    }
    if (!map[sheetId][col]) {
      map[sheetId][col] = {};
    }
    map[sheetId][col][row] = value;
  }

  setMany(values: Iterable<[CellPosition, T]>) {
    for (const [position, value] of values) {
      this.set(position, value);
    }
  }

  get({ sheetId, col, row }: CellPosition): T | undefined {
    return this.map[sheetId]?.[col]?.[row];
  }

  getSheet(sheetId: UID): Record<number, Record<number, T>> | undefined {
    return this.map[sheetId];
  }

  clearSheet(sheetId: UID) {
    delete this.map[sheetId];
  }

  clearZone(sheetId: UID, zone: Zone) {
    const sheet = this.map[sheetId];
    if (!sheet) {
      return;
    }
    const { left, right, top, bottom } = zone;
    for (let col = left; col <= right; col++) {
      if (!sheet[col]) {
        continue;
      }
      for (let row = top; row <= bottom; row++) {
        delete sheet[col]?.[row];
      }
    }
  }

  has({ sheetId, col, row }: CellPosition): boolean {
    return this.map[sheetId]?.[col]?.[row] !== undefined;
  }

  delete({ sheetId, col, row }: CellPosition) {
    delete this.map[sheetId]?.[col]?.[row];
  }

  *keys(): Generator<CellPosition> {
    const map = this.map;
    for (const sheetId in map) {
      for (const col in map[sheetId]) {
        for (const row in map[sheetId][col]) {
          yield { sheetId, col: parseInt(col), row: parseInt(row) };
        }
      }
    }
    return;
  }

  length(): number {
    let count = 0;
    const map = this.map;
    for (const sheetId in map) {
      for (const col in map[sheetId]) {
        for (const _ in map[sheetId][col]) {
          count++;
        }
      }
    }
    return count;
  }

  *keysForSheet(sheetId: UID): Generator<CellPosition> {
    const map = this.map[sheetId];
    if (!map) {
      return [];
    }
    for (const col in map) {
      for (const row in map[col]) {
        yield { sheetId, col: parseInt(col), row: parseInt(row) };
      }
    }
    return;
  }

  *entries(): IterableIterator<[CellPosition, T]> {
    const map = this.map;
    for (const position of this.keys()) {
      const { sheetId, col, row } = position;
      yield [position, map[sheetId][col][row]];
    }
  }

  isEmpty(): boolean {
    const map = this.map;
    for (const sheetId in map) {
      for (const col in map[sheetId]) {
        for (const _ in map[sheetId][col]) {
          return false;
        }
      }
    }
    return true;
  }
}

export function arePositionMapEqual(a: PositionMap<any>, b: PositionMap<any>): boolean {
  const aKeys = Array.from(a.keys());
  const bKeys = Array.from(b.keys());
  if (aKeys.length !== bKeys.length) {
    return false;
  }
  for (const key of aKeys) {
    if (!b.has(key)) {
      return false;
    }
    const aValue = a.get(key);
    const bValue = b.get(key);
    if (!deepEquals(aValue, bValue)) {
      return false;
    }
  }
  return true;
}
