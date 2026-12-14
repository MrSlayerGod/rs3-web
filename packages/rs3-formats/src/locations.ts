import { ByteReader, UnknownFormatError } from "./bytes.ts";

/** Map square file 0: loc placements. Spec: docs/formats/locs.md §1. */
export interface PlacementExtra {
  rotation?: [number, number, number, number];
  translate?: [number | undefined, number | undefined, number | undefined];
  scale?: number;
  scaleXYZ?: [number | undefined, number | undefined, number | undefined];
}
export interface Placement { id: number; x: number; z: number; plane: number; rotation: number; type: number; extra?: PlacementExtra }

function tailedVarU16(r: ByteReader) {
  let sum = 0;
  for (;;) { const v = r.varU16(); sum += v; if (v !== 0x7fff) return sum; }
}

export function decodeLocations(data: Uint8Array): Placement[] {
  const r = new ByteReader(data);
  const out: Placement[] = [];
  let id = -1;
  for (;;) {
    const d = tailedVarU16(r);
    if (d === 0) break;
    id += d;
    let pos = 0;
    for (;;) {
      const p = r.varU16();
      if (p === 0) break;
      pos += p - 1;
      const b = r.u8();
      const pl: Placement = { id, z: pos & 63, x: (pos >> 6) & 63, plane: (pos >> 12) & 3, rotation: b & 3, type: (b >> 2) & 31 };
      if (b & 0x80) {
        const f = r.u8();
        const e: PlacementExtra = {};
        if (f & 0x01) e.rotation = [r.i16(), r.i16(), r.i16(), r.i16()];
        if (f & 0x0e) e.translate = [f & 0x02 ? r.i16() : undefined, f & 0x04 ? r.i16() : undefined, f & 0x08 ? r.i16() : undefined];
        if (f & 0x10) e.scale = r.u16();
        if (f & 0xe0) e.scaleXYZ = [f & 0x20 ? r.u16() : undefined, f & 0x40 ? r.u16() : undefined, f & 0x80 ? r.u16() : undefined];
        pl.extra = e;
      }
      out.push(pl);
    }
  }
  if (r.remaining) throw new UnknownFormatError("locations", `${r.remaining} trailing bytes`);
  return out;
}
