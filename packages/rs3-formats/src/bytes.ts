/** Big-endian byte reader for RS3 cache formats. No DOM / Node dependencies (worker-safe). */
export class ByteReader {
  pos = 0;
  readonly buf: Uint8Array;
  readonly dv: DataView;
  constructor(buf: Uint8Array, pos = 0) {
    this.buf = buf;
    this.dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    this.pos = pos;
  }
  get remaining() { return this.buf.length - this.pos; }
  private need(n: number) {
    if (this.pos + n > this.buf.length) throw new RangeError(`read past end: need ${n} at ${this.pos}/${this.buf.length}`);
  }
  u8() { this.need(1); return this.buf[this.pos++]; }
  i8() { this.need(1); return this.dv.getInt8(this.pos++); }
  u16() { this.need(2); const v = this.dv.getUint16(this.pos); this.pos += 2; return v; }
  i16() { this.need(2); const v = this.dv.getInt16(this.pos); this.pos += 2; return v; }
  u24() { this.need(3); const v = (this.buf[this.pos] << 16) | (this.buf[this.pos + 1] << 8) | this.buf[this.pos + 2]; this.pos += 3; return v; }
  i32() { this.need(4); const v = this.dv.getInt32(this.pos); this.pos += 4; return v; }
  u32() { this.need(4); const v = this.dv.getUint32(this.pos); this.pos += 4; return v; }
  i64() { this.need(8); const v = this.dv.getBigInt64(this.pos); this.pos += 8; return v; }
  f32() { this.need(4); const v = this.dv.getFloat32(this.pos); this.pos += 4; return v; }
  bool() { return this.u8() !== 0; }
  /** 1 byte if < 0x80, else 2 bytes: ((b0 & 0x7f) << 8) | b1. */
  varU16() { const b0 = this.u8(); return b0 & 0x80 ? ((b0 & 0x7f) << 8) | this.u8() : b0; }
  /** 2 bytes if < 0x8000, else 4 bytes: ((w0 & 0x7fff) << 16) | w1. */
  varU32() { const w0 = this.u16(); return w0 & 0x8000 ? ((w0 & 0x7fff) << 16) | this.u16() : w0; }
  /** varU32 in which the short form 0x7fff means "none" (-1). */
  spriteId() { const long = (this.buf[this.pos] & 0x80) !== 0, v = this.varU32(); return !long && v === 0x7fff ? -1 : v; }
  bytes(n: number) { this.need(n); const v = this.buf.subarray(this.pos, this.pos + n); this.pos += n; return v; }
  cstring() {
    const end = this.buf.indexOf(0, this.pos);
    const text = String.fromCharCode(...this.bytes((end < 0 ? this.buf.length : end) - this.pos)); // put together letter by letter it would take 20 bytes for each
    this.skip(1);
    return text;
  }
  skip(n: number) { this.need(n); this.pos += n; }
}

/** Thrown when a decoder meets an opcode or field value it does not know. Never guessed. */
export class UnknownFormatError extends Error {
  readonly where: string;
  constructor(where: string, message: string) { super(`${where}: ${message}`); this.where = where; }
}
