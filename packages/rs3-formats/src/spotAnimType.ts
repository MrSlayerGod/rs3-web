import { ByteReader, UnknownFormatError } from "./bytes.ts";

/** Spot animation ("graphic"): index 21, 256 per group. A model that plays its own sequence once or in a loop. */
export interface SpotAnimType {
  model: number; sequence: number;
  /** 1/128ths, across and up */
  scaleXZ: number; scaleY: number;
  /** degrees */
  rotation: number;
  ambient: number;
  recolor: [number, number][]; retexture: [number, number][];
}

export function decodeSpotAnimType(data: Uint8Array): SpotAnimType {
  const r = new ByteReader(data);
  const t: SpotAnimType = { model: -1, sequence: -1, scaleXZ: 128, scaleY: 128, rotation: 0, ambient: 0, recolor: [], retexture: [] };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.model = r.varU32(); break;
      case 2: t.sequence = r.varU32(); break;
      case 4: t.scaleXZ = r.u16(); break;
      case 5: t.scaleY = r.u16(); break;
      case 6: t.rotation = r.u16(); break;
      case 7: t.ambient = r.i8(); break;
      case 8: r.u8(); break; // contrast, which the client skips
      case 10: case 46: break;
      case 40: case 41: {
        const pairs = op === 40 ? t.recolor : t.retexture, n = r.u8();
        for (let i = 0; i < n; i++) pairs.push([r.u16(), r.u16()]);
        break;
      }
      case 44: r.u16(); break;
      default: throw new UnknownFormatError("spotanim", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("spotanim", `${r.remaining} trailing bytes`);
  return t;
}
