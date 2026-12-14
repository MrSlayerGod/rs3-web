import { ByteReader, UnknownFormatError } from "./bytes.ts";
import type { Morph } from "./morph.ts";

/** Hit mark: config index 2, group 46, file = mark id. The number that pops up when something is hit or healed. */
export interface HitmarkType {
  font: number; colour: number;
  /** sprites from left to right; `middle` repeats under the text. -1 = none */
  icon: number; left: number; middle: number; right: number;
  /** "%1" stands for the amount, after `multiplier` / `divisor` */
  text: string; multiplier: number; divisor: number; textY: number;
  backgroundX: number; backgroundY: number;
  /** pixels it moves right and up over its life */
  driftX: number; driftY: number;
  /** client cycles of 20 ms it shows, and the cycle it starts to fade at (-1 = never) */
  duration: number; fadeStart: number;
  /** what a new mark may push out when all places are taken: -1 none, 0 the one ending first, 1 the smallest */
  replaces: number;
  /** show another mark, chosen by a player variable */
  morph: Morph | null;
}

const none = (id: number) => (id === 0xffff ? -1 : id);

export function decodeHitmarkType(data: Uint8Array): HitmarkType {
  const r = new ByteReader(data);
  const t: HitmarkType = { font: -1, colour: 0xffffff, icon: -1, left: -1, middle: -1, right: -1, text: "", multiplier: 1, divisor: 1, textY: 0,
    backgroundX: 0, backgroundY: 0, driftX: 0, driftY: 0, duration: 70, fadeStart: -1, replaces: -1, morph: null };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.font = r.spriteId(); break;
      case 2: t.colour = r.u24(); break;
      case 3: t.icon = r.spriteId(); break;
      case 4: t.left = r.spriteId(); break;
      case 5: t.middle = r.spriteId(); break;
      case 6: t.right = r.spriteId(); break;
      case 7: t.driftX = r.i16(); break;
      case 8: t.text = r.u8() ? "" : r.cstring(); break;
      case 9: t.duration = r.u16(); break;
      case 10: t.driftY = r.i16(); break;
      case 11: t.fadeStart = 0; break;
      case 12: t.replaces = r.u8(); break;
      case 13: t.textY = r.i16(); break;
      case 14: t.fadeStart = r.u16(); break;
      case 16: t.backgroundX = r.i16(); t.backgroundY = r.i16(); break;
      case 17: case 18: case 21: case 22: {
        const varbit = op > 20 ? r.u24() : none(r.u16()), varp = none(r.u16());
        const otherwise = op === 18 || op === 22 ? none(r.u16()) : -1;
        t.morph = { varbit: varbit === 0xffffff ? -1 : varbit, varp, otherwise, ids: Array.from({ length: r.u8() + 1 }, () => none(r.u16())) };
        break;
      }
      case 19: t.multiplier = r.i16(); break;
      case 20: t.divisor = r.i16(); break;
      default: throw new UnknownFormatError("hitmark", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("hitmark", `${r.remaining} trailing bytes`);
  return t;
}

export function hitmarkText({ text, multiplier, divisor }: HitmarkType, amount: number) {
  return text.replaceAll("%1", String(divisor ? Math.trunc((amount * multiplier) / divisor) : 0));
}
