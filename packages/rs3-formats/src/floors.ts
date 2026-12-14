import { ByteReader, UnknownFormatError } from "./bytes.ts";

/** Floor underlay config (config index 2, group 1). Opcode stream terminated by 0. */
export interface Underlay { color?: [number, number, number]; material?: number; materialTiling?: number; op4?: true; op5?: true }
/** Floor overlay config (config index 2, group 4). */
export interface Overlay {
  color?: [number, number, number]; materialByte?: number; material?: number; op5?: true; name?: string;
  secondaryColor?: [number, number, number]; op8?: true; materialTiling?: number; op10?: true;
  bleedPriority?: number; bleedToUnderlay?: true; tertiaryColor?: [number, number, number];
  op14?: number; op15?: number; op16?: number;
}

const rgb = (r: ByteReader): [number, number, number] => [r.u8(), r.u8(), r.u8()];

export function decodeUnderlay(data: Uint8Array): Underlay {
  const r = new ByteReader(data);
  const u: Underlay = {};
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: u.color = rgb(r); break;
      case 2: u.material = r.u16(); break;
      case 3: u.materialTiling = r.u16(); break;
      case 4: u.op4 = true; break;
      case 5: u.op5 = true; break;
      default: throw new UnknownFormatError("underlay", `unknown opcode ${op}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("underlay", `${r.remaining} trailing bytes`);
  return u;
}

export function decodeOverlay(data: Uint8Array): Overlay {
  const r = new ByteReader(data);
  const o: Overlay = {};
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: o.color = rgb(r); break;
      case 2: o.materialByte = r.u8(); break;
      case 3: o.material = r.u16(); break;
      case 5: o.op5 = true; break;
      case 6: o.name = r.cstring(); break;
      case 7: o.secondaryColor = rgb(r); break;
      case 8: o.op8 = true; break;
      case 9: o.materialTiling = r.u16(); break;
      case 10: o.op10 = true; break;
      case 11: o.bleedPriority = r.u8(); break;
      case 12: o.bleedToUnderlay = true; break;
      case 13: o.tertiaryColor = rgb(r); break;
      case 14: o.op14 = r.u8(); break;
      case 15: o.op15 = r.u16(); break;
      case 16: o.op16 = r.u8(); break;
      default: throw new UnknownFormatError("overlay", `unknown opcode ${op}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("overlay", `${r.remaining} trailing bytes`);
  return o;
}
