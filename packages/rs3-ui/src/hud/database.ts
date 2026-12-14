import { ByteReader } from "../../../rs3-formats/src/bytes.ts";
import { decodeRow, smart, STRING, valuesOf, type Column, type Value } from "../../../rs3-formats/src/databaseRow.ts";

/** The cache's small database: config index 2, group 40 describes the tables, group 41 holds the rows. */
const TABLES = 40, ROWS = 41;
const INT = 0, BOOLEAN = 1;
type Files = { file(major: number, group: number, file: number): Uint8Array | null | undefined; groupFiles(major: number, group: number): ReadonlyMap<number, Uint8Array> };

/** Opcode 2: length (u32), column count, then per column its id and a list of fields: 1 types, 2 default values. */
export function decodeTable(bytes: Uint8Array): Map<number, Column> {
  const r = new ByteReader(bytes), columns = new Map<number, Column>();
  for (let op; (op = r.u8()) !== 0;) {
    if (op !== 2) throw new Error(`Unknown database table opcode ${op}`);
    r.i32(); r.u8();
    for (let column; (column = r.u8()) !== 255;) {
      const of: Column = { types: [] };
      for (let field; (field = r.u8()) !== 0;) {
        if (field === 1) of.types = Array.from({ length: r.u8() }, () => smart(r));
        else if (field === 2) of.values = valuesOf(r, of.types);
        else throw new Error(`Unknown database column opcode ${field}`);
      }
      columns.set(column, of);
    }
  }
  if (r.remaining) throw new Error("Trailing database table bytes");
  return columns;
}

/** Whether a row is wanted. */
export type Filter = (row: number) => boolean;
/** How `db_filter_value` compares, by number [I, from how scripts use them]. */
const COMPARISONS: ((a: Value, b: Value) => boolean)[] = [(a, b) => a !== b, (a, b) => a < b, (a, b) => a <= b, (a, b) => a === b, (a, b) => a >= b, (a, b) => a > b];

const EQUAL = 3;

/** Answers the scripts' db_… commands. A column reference is table << 12 | column << 4 | place in the tuple (0 is all). */
export class Database {
  private readonly cache: Files;
  private readonly tables = new Map<number, Map<number, Column>>();
  private readonly rows = new Map<number, ReturnType<typeof decodeRow> | null>();
  private byTable: Map<number, number[]> | null = null;
  private found: number[] = [];
  private next = 0;

  constructor(cache: Files) { this.cache = cache; }

  private row(id: number) {
    const known = this.rows.get(id);
    if (known !== undefined) return known;
    const data = this.cache.file(2, ROWS, id), row = data ? decodeRow(data) : null;
    this.rows.set(id, row);
    return row;
  }
  private table(id: number) {
    let table = this.tables.get(id);
    if (!table) { const data = this.cache.file(2, TABLES, id); this.tables.set(id, (table = data ? decodeTable(data) : new Map())); }
    return table;
  }
  private rowsOf(table: number) {
    if (!this.byTable) {
      const byTable = new Map<number, number[]>();
      for (const id of this.cache.groupFiles(2, ROWS).keys()) {
        const of = this.row(id)!.table, list = byTable.get(of);
        if (list) list.push(id); else byTable.set(of, [id]);
      }
      this.byTable = byTable;
    }
    return this.byTable.get(table) ?? [];
  }

  tableOf(id: number) { return this.row(id)?.table ?? -1; }

  /** A row's values for the `index`th entry of a column, filled in from the table or with "nothing". */
  field(id: number, reference: number, index: number): Value[] {
    const column = (reference >> 4) & 0xff, place = (reference & 15) - 1;
    const own = this.row(id)?.columns.get(column), standard = this.table(reference >>> 12).get(column);
    const types = own?.types ?? standard?.types ?? [INT], values = own?.values ?? standard?.values ?? [];
    const entry = types.map((type, i) => values[index * types.length + i] ?? (type === STRING ? "" : type === INT || type === BOOLEAN ? 0 : -1));
    return place < 0 ? entry : [entry[place]];
  }
  fieldCount(id: number, reference: number) {
    const column = (reference >> 4) & 0xff, own = this.row(id)?.columns.get(column) ?? this.table(reference >>> 12).get(column);
    return own?.values ? own.values.length / own.types.length : 0;
  }

  listAll(table: number) { return this.keep(this.rowsOf(table)); }
  find(reference: number, value: Value) { return this.keep(this.rowsOf(reference >>> 12).filter(this.matching(reference, value, EQUAL))); }
  /** Goes on with what was found before. */
  refine(reference: number, value: Value) { return this.keep(this.found.filter(this.matching(reference, value, EQUAL))); }
  /** Rows of a column's table in the order of that column; `most` -1 for all. */
  findBy(wanted: Filter, reference: number, ascending: boolean, most: number, skip: number) {
    const valueOf = (id: number) => this.field(id, reference, 0)[0], up = ascending ? 1 : -1;
    const rows = this.rowsOf(reference >>> 12).filter(wanted).map((id) => ({ id, value: valueOf(id) })).sort((a, b) => (a.value < b.value ? -up : a.value > b.value ? up : 0));
    return this.keep(rows.slice(skip, most < 0 ? undefined : skip + most).map(({ id }) => id));
  }
  private keep(rows: number[]) { this.found = rows; this.next = 0; return rows.length; }
  /** Whether one of a row's values in a column compares to this one. */
  matching(reference: number, value: Value, how: number): Filter {
    const compare = COMPARISONS[how];
    if (!compare) throw new Error(`no database comparison ${how}`);
    return this.holding(reference, (v) => compare(v, value));
  }
  /** Whether one of a row's values in a column passes a test. */
  holding(reference: number, test: (value: Value) => boolean): Filter {
    const column = (reference >> 4) & 0xff, place = Math.max(0, (reference & 15) - 1);
    return (id) => {
      const of = this.row(id)?.columns.get(column);
      const values = of?.values?.length ? of.values.filter((_, i) => i % of.types.length === place) : this.field(id, reference, 0).slice(place, place + 1);
      return values.some(test);
    };
  }
  findNext() { return this.found[this.next++] ?? -1; }
  foundAt(index: number) { return this.found[index] ?? -1; }
}
