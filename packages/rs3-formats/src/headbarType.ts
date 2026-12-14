import { ByteReader, UnknownFormatError } from "./bytes.ts";

/** Head bar: config index 2, group 72, file = bar id. The bars above heads: health, adrenaline, progress. */
export interface HeadbarType {
  fill: number; background: number;
  /** drawn centred over the bar, and centred on the end of the filled part; -1 = none */
  overlay: number; marker: number;
  /** client cycles of 20 ms it stays after an update, and the cycle it starts to fade at (-1 = never) */
  duration: number; fadeStart: number;
  /** pixels to the next bar above */
  gap: number;
}

export function decodeHeadbarType(data: Uint8Array): HeadbarType {
  const r = new ByteReader(data);
  const t: HeadbarType = { fill: -1, background: -1, overlay: -1, marker: -1, duration: 70, fadeStart: -1, gap: 2 };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: case 6: r.u16(); break;
      case 2: case 3: r.u8(); break;
      case 4: t.fadeStart = 0; break;
      case 5: t.duration = r.u16(); break;
      case 7: t.fill = r.spriteId(); break;
      case 8: t.background = r.spriteId(); break;
      case 9: case 10: case 12: case 13: r.spriteId(); break; // the same two for other styles
      case 11: t.fadeStart = r.u16(); break;
      case 14: t.overlay = r.spriteId(); break;
      case 15: t.marker = r.spriteId(); break;
      case 16: break;
      case 17: t.gap = r.u8(); break;
      default: throw new UnknownFormatError("headbar", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("headbar", `${r.remaining} trailing bytes`);
  return t;
}
