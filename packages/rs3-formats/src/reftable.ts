/**
 * JS5 reference table (archive 255, group = archive id) and RS3 master index (255.255).
 * Parsed only as far as the cache service needs: group ids, crc, version, child counts.
 * The parser checks it consumed the whole buffer so a misread layout fails loudly.
 */
export const RefFlags = { Named: 0x1, Digests: 0x2, Lengths: 0x4, UncompressedCrc: 0x8 } as const;

/** `crc` is of the container as the server sends it, `contentCrc` of the unpacked group, `packedSize` and `size` the bytes of both. */
export interface RefGroup { id: number; crc: number; contentCrc?: number; packedSize?: number; size?: number; version: number; nameHash?: number; childIds: number[] }
export interface RefTable { format: number; version?: number; flags: number; groups: Map<number, RefGroup> }

class Reader {
  pos = 0;
  dv: DataView;
  buf: Uint8Array;
  constructor(buf: Uint8Array) { this.buf = buf; this.dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); }
  u8() { return this.buf[this.pos++]; }
  u16() { const v = this.dv.getUint16(this.pos); this.pos += 2; return v; }
  i32() { const v = this.dv.getInt32(this.pos); this.pos += 4; return v; }
  u32() { const v = this.dv.getUint32(this.pos); this.pos += 4; return v; }
  smart32() { return this.buf[this.pos] & 0x80 ? this.i32() & 0x7fffffff : this.u16(); }
  skip(n: number) { this.pos += n; }
}

export function parseRefTable(data: Uint8Array): RefTable {
  const r = new Reader(data);
  const format = r.u8();
  if (format < 5 || format > 7) throw new Error(`unsupported reference table format ${format}`);
  const version = format >= 6 ? r.i32() : undefined;
  const flags = r.u8();
  const unknownFlags = flags & ~0xf;
  if (unknownFlags) throw new Error(`unknown reference table flags 0x${unknownFlags.toString(16)}`);
  const count = () => (format >= 7 ? r.smart32() : r.u16());
  const n = count();
  const ids: number[] = [];
  for (let i = 0, acc = 0; i < n; i++) ids.push((acc += count()));
  const groups = ids.map((id) => ({ id, crc: 0, version: 0, childIds: [] as number[] } as RefGroup));
  if (flags & RefFlags.Named) for (const g of groups) g.nameHash = r.i32();
  for (const g of groups) g.crc = r.u32();
  if (flags & RefFlags.UncompressedCrc) for (const g of groups) g.contentCrc = r.u32();
  if (flags & RefFlags.Digests) r.skip(64 * n);
  if (flags & RefFlags.Lengths) for (const g of groups) { g.packedSize = r.u32(); g.size = r.u32(); }
  for (const g of groups) g.version = r.u32();
  const childCounts = groups.map(() => count());
  groups.forEach((g, i) => { for (let j = 0, acc = 0; j < childCounts[i]; j++) g.childIds.push((acc += count())); });
  if (flags & RefFlags.Named) for (const g of groups) r.skip(4 * g.childIds.length);
  if (r.pos !== data.length) throw new Error(`reference table: consumed ${r.pos} of ${data.length} bytes`);
  return { format, version, flags, groups: new Map(groups.map((g) => [g.id, g])) };
}

export interface MasterEntry { archive: number; crc: number; version: number; groupCount: number; size: number }

/** RS3 master index (255.255 payload): u8 count, then per archive crc/version/groups/size + 64-byte whirlpool; RSA-signed trailer. */
export function parseMasterIndex(data: Uint8Array): MasterEntry[] {
  const r = new Reader(data);
  const n = r.u8();
  const out: MasterEntry[] = [];
  for (let i = 0; i < n; i++) {
    out.push({ archive: i, crc: r.u32(), version: r.u32(), groupCount: r.u32(), size: r.u32() });
    r.skip(64);
  }
  return out;
}
