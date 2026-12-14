/** Field types of our packets and how each is written. All numbers are big-endian. */

export class WireError extends Error {}

const MAX_STRING_BYTES = 0xffff;
const utf8 = new TextEncoder();
const utf8Strict = new TextDecoder("utf-8", { fatal: true });

export class Writer {
  private readonly bytes: number[] = [];
  uint(value: number, size: 1 | 2 | 4) {
    if (!Number.isInteger(value) || value < 0 || value >= 2 ** (size * 8)) throw new WireError(`${value} does not fit in u${size * 8}`);
    for (let shift = size - 1; shift >= 0; shift--) this.bytes.push(Math.floor(value / 2 ** (shift * 8)) & 0xff);
  }
  string(value: string) {
    const data = utf8.encode(value);
    if (data.length > MAX_STRING_BYTES) throw new WireError(`string of ${data.length} bytes is too long`);
    this.uint(data.length, 2);
    for (const b of data) this.bytes.push(b);
  }
  finish() { return Uint8Array.from(this.bytes); }
}

export class Reader {
  private pos = 0;
  private readonly data: Uint8Array;
  constructor(data: Uint8Array) { this.data = data; }
  private take(length: number) {
    if (this.pos + length > this.data.length) throw new WireError("packet is too short");
    return this.data.subarray(this.pos, this.pos += length);
  }
  uint(size: 1 | 2 | 4) { return this.take(size).reduce((value, b) => value * 256 + b, 0); }
  string() {
    const data = this.take(this.uint(2));
    try { return utf8Strict.decode(data); } catch { throw new WireError("string is not valid UTF-8"); }
  }
  end() { if (this.pos !== this.data.length) throw new WireError(`${this.data.length - this.pos} unexpected bytes after the packet`); }
}

export interface FieldType<T> { write(w: Writer, value: T): void; read(r: Reader): T }

const uint = (size: 1 | 2 | 4): FieldType<number> => ({ write: (w, v) => w.uint(v, size), read: (r) => r.uint(size) });
export const u8 = uint(1), u16 = uint(2), u32 = uint(4);
export const i32: FieldType<number> = { write: (w, v) => { if ((v | 0) !== v) throw new WireError(`${v} does not fit in i32`); w.uint(v >>> 0, 4); }, read: (r) => r.uint(4) | 0 };
export const bool: FieldType<boolean> = { write: (w, v) => w.uint(v ? 1 : 0, 1), read: (r) => r.uint(1) !== 0 };
export const string: FieldType<string> = { write: (w, v) => w.string(v), read: (r) => r.string() };

const BITS_32 = 0xffffffffn;
/** A 64-bit number, which the language keeps as a bigint. */
export const i64: FieldType<bigint> = {
  write(w, v) {
    if (BigInt.asIntN(64, v) !== v) throw new WireError(`${v} does not fit in i64`);
    w.uint(Number((v >> 32n) & BITS_32), 4); w.uint(Number(v & BITS_32), 4);
  },
  read: (r) => BigInt.asIntN(64, (BigInt(r.uint(4)) << 32n) | BigInt(r.uint(4))),
};

/** A script argument: a whole number or a text. */
export const argument: FieldType<number | string> = {
  write(w, v) { const text = typeof v === "string"; bool.write(w, text); if (text) w.string(v); else i32.write(w, v); },
  read: (r) => (bool.read(r) ? r.string() : i32.read(r)),
};

/** Up to 65,535 values of one type. */
export const list = <T>(item: FieldType<T>): FieldType<T[]> => ({
  write(w, values) { w.uint(values.length, 2); for (const v of values) item.write(w, v); },
  read: (r) => Array.from({ length: r.uint(2) }, () => item.read(r)),
});

/** Several fields as one value, e.g. the entries of a list. */
export const record = <F extends Record<string, FieldType<any>>>(fields: F): FieldType<{ [K in keyof F]: F[K] extends FieldType<infer T> ? T : never }> => ({
  write(w, value) { for (const name in fields) fields[name].write(w, value[name]); },
  read(r) { const value: any = {}; for (const name in fields) value[name] = fields[name].read(r); return value; },
});
