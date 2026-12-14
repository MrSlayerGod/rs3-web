import { ByteReader } from "./bytes.ts";

/** The type of a text, among the numbers of the game's variable types. */
export const STRING = 36;
export type Value = number | string;
export type Column = { types: number[]; values?: Value[] };

export const smart = (r: ByteReader) => { const first = r.u8(); return first < 128 ? first : ((first - 128) << 8) | r.u8(); };

export const valuesOf = (r: ByteReader, types: number[]) => Array.from({ length: smart(r) }, () => types.map((type): Value => (type === STRING ? r.cstring() : r.i32()))).flat();

/** A row of the cache's small database: config index 2, group 41. A column can have several values in each of its fields. */
export function decodeRow(bytes: Uint8Array): { table: number; columns: Map<number, Column> } {
  const r = new ByteReader(bytes);
  const columns = new Map<number, Column>();
  let table = -1;
  for (let op; (op = r.u8()) !== 0;) {
    if (op === 3) {
      r.u8(); // how many columns the table has
      for (let column; (column = r.u8()) !== 255;) { const types = Array.from({ length: r.u8() }, () => smart(r)); columns.set(column, { types, values: valuesOf(r, types) }); }
    }
    else if (op === 4) for (let byte = 128, value = 0, shift = 0; byte & 128; shift += 7) { byte = r.u8(); value |= (byte & 127) << shift; table = value; }
    else throw new Error(`Unknown database row opcode ${op}`);
  }
  if (r.remaining) throw new Error("Trailing database row bytes");
  return { table, columns };
}
