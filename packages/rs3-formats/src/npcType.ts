import { ByteReader, UnknownFormatError } from "./bytes.ts";
import { menuOptions, readMorphSet, readParams, type Params } from "./configParts.ts";
import { NO_VARS, readMorph, shownId, type Morph } from "./morph.ts";

/** NPC config (index 18, group id >> 7, file id & 127), build 950. Spec: docs/formats/npcs.md. */
export interface NpcType {
  name?: string;
  models?: number[]; headModels?: number[];
  size?: number; combat?: number; scaleXZ?: number; scaleY?: number;
  options: (string | null)[];       // 5 slots (ops 30-34), members slots 150-154 kept apart
  membersOptions: (string | null)[];
  recolor?: [number, number][]; retexture?: [number, number][];
  morph?: Morph;
  bas?: number; respawnDirection?: number; movement?: number;
  drawMapDot: boolean; clickable: boolean;
  /** added to how light its colours are (lighting.md section 4.4) */
  ambient?: number;
  /** "Attack" is never the first option, however weak it is */
  attackNotFirst?: true;
  /** walks at half the speed */
  crawls?: true;
  params: Params;
  other: Record<number, unknown>;
}

function vari16(r: ByteReader) {
  const b0 = r.u8();
  if (!(b0 & 0x80)) return b0 & 0x40 ? b0 - 0x80 : b0;
  const v = ((b0 & 0x7f) << 8) | r.u8();
  return v & 0x4000 ? v - 0x8000 : v;
}
function vari32(r: ByteReader) {
  const w0 = r.u16();
  if (!(w0 & 0x8000)) return w0 & 0x4000 ? w0 - 0x8000 : w0;
  const v = ((w0 & 0x7fff) << 16) | r.u16();
  return v & 0x40000000 ? v - 0x80000000 : v;
}

export function decodeNpcType(data: Uint8Array, build = 950): NpcType {
  const r = new ByteReader(data);
  const t: NpcType = { options: [null, null, null, null, null], membersOptions: [null, null, null, null, null], drawMapDot: true, clickable: true, params: {}, other: {} };
  const ref = () => (build >= 669 ? r.varU32() : r.u16());
  const list = () => { const n = r.varU16(); const a: number[] = []; for (let i = 0; i < n; i++) a.push(ref()); return a; };
  const pairs = () => { const n = r.varU16(), p: [number, number][] = []; for (let i = 0; i < n; i++) p.push([r.u16(), r.u16()]); return p; };
  const npcOrNone = () => { const id = r.u16(); return id === 0xffff ? -1 : id; };
  const morph = (wideVarbit: boolean, withOtherwise: boolean) => {
    const read = readMorph(r, build, npcOrNone, { wideVarbit, withOtherwise });
    if (withOtherwise || build >= 525) r.u16(); // unknown
    return read;
  };

  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.models = list(); break;
      case 2: t.name = r.cstring(); break;
      case 12: t.size = r.u8(); break;
      case 30: case 31: case 32: case 33: case 34: t.options[op - 30] = r.cstring(); break;
      case 150: case 151: case 152: case 153: case 154: t.membersOptions[op - 150] = r.cstring(); break;
      case 40: t.recolor = pairs(); break;
      case 41: t.retexture = pairs(); break;
      case 60: t.headModels = list(); break;
      case 93: t.drawMapDot = false; break;
      case 95: t.combat = r.u16(); break;
      case 97: t.scaleXZ = r.u16(); break;
      case 98: t.scaleY = r.u16(); break;
      case 106: t.morph = morph(false, false); break;
      case 107: t.clickable = false; break;
      case 118: t.morph = morph(false, true); break;
      case 119: t.movement = r.i8(); break;
      case 125: t.respawnDirection = r.i8(); break;
      case 127: t.bas = r.u16(); break;
      case 187: t.morph = morph(true, false); break;
      case 188: t.morph = morph(true, true); break;
      case 100: t.ambient = r.i8(); break;
      case 159: t.attackNotFirst = true; break;
      case 128: if (r.i8() === 0) t.crawls = true; break;
      // ---- read and kept raw ----
      case 3: t.other[op] = r.cstring(); break;
      case 8: case 11: case 140: case 163: case 165: case 168: case 180: case 183: case 184: case 219: case 253: t.other[op] = r.u8(); break;
      case 13: case 14: case 26: case 27: case 44: case 45: case 102: case 103: case 122: case 123: case 137: case 142: t.other[op] = r.u16(); break;
      case 17: t.other[op] = [r.u16(), r.u16(), r.u16(), r.u16()]; break;
      case 42: { const n = r.varU16(); const a: number[] = []; for (let i = 0; i < n; i++) a.push(r.i8()); t.other[op] = a; break; }
      case 99: case 141: case 143: case 158: case 162: case 178: case 182: case 185: t.other[op] = true; break;
      case 109: case 111: case 169: t.other[op] = false; break;
      case 101: t.other[op] = r.i8(); break;
      case 113: t.other[op] = [r.u16(), r.u16()]; break;
      case 114: t.other[op] = [r.i8(), r.i8()]; break;
      case 115: t.other[op] = [r.u8(), r.u8()]; break;
      case 120: t.other[op] = [r.u16(), r.u16(), r.u16(), r.u8()]; break;
      case 121: { const n = r.varU16(); t.other[op] = Array.from({ length: n }, () => Array.from(r.bytes(4))); break; }
      case 134: t.other[op] = [r.u16(), r.u16(), r.u16(), r.u16(), r.u8()]; break;
      case 135: case 136: t.other[op] = [r.u8(), r.u16()]; break;
      case 138: t.other[op] = vari32(r); break;
      case 155: t.other[op] = [r.i8(), r.i8(), r.i8(), r.i8()]; break;
      case 160: { const n = r.varU16(); const a: number[] = []; for (let i = 0; i < n; i++) a.push(r.u16()); t.other[op] = a; break; }
      case 164: t.other[op] = [r.u16(), r.u16()]; break;
      case 170: case 171: case 172: case 173: case 174: case 175: t.other[op] = r.u16(); break;
      case 179: t.other[op] = [vari16(r), vari16(r), vari16(r), vari16(r), vari16(r), vari16(r)]; break;
      case 181: t.other[op] = [r.u16(), r.u8()]; break;
      case 186: case 189: t.other[op] = readMorphSet(r, build); break;
      case 249: readParams(r, t.params); break;
      default: throw new UnknownFormatError("npc", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("npc", `${r.remaining} trailing bytes`);
  return t;
}

/** Menu options for an NPC: slots 0-4, "Hidden"/empty/absent = no option (docs/formats/npcs.md section 4.2). */
export const npcMenuOptions = (t: NpcType) => menuOptions(t.options);

/**
 * The type a multi-NPC (docs/formats/npcs.md section 4.6) shows to a new player, or else the first it can show, never nothing.
 * -1 for an NPC that is not one.
 */
export function npcMorphChild({ morph }: NpcType): number {
  if (!morph) return -1;
  const child = shownId(morph, NO_VARS);
  return child >= 0 ? child : morph.ids.find((id) => id >= 0) ?? -1;
}
