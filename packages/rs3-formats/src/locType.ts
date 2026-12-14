import { ByteReader, UnknownFormatError } from "./bytes.ts";
import { readMorphSet, readParams, type Params } from "./configParts.ts";
import { readMorph, type Morph } from "./morph.ts";

/** Loc config (index 16, group id >> 8, file id & 255), build 950. Spec: docs/formats/locs.md §2. */
export interface LocType {
  name?: string;
  models?: { type: number; models: number[] }[];
  modelsAlt?: { type: number; models: number[] }[];
  width?: number; length?: number;
  followFloor?: true; ceilingOffset?: number;
  recolor?: [number, number][]; retexture?: [number, number][];
  mirror?: true;
  scale?: [number | undefined, number | undefined, number | undefined];
  translate?: [number | undefined, number | undefined, number | undefined];
  morph?: Morph;
  walkable?: true; blocksMovement?: true; animation?: number; mapscene?: number;
  /** particle systems (index 61) and where they are on the model */
  effects?: { id: number; at: [number, number, number] }[];
  description?: string;
  /** menu options 1 to 5, those for members (opcodes 150 to 154) included: everyone here is one. `menuOptions` leaves out the hidden ones */
  options?: (string | null)[];
  /** whether it can be clicked; without it that depends on its options */
  interactive?: boolean;
  /** added to how light its colours are (lighting.md section 4.4) */
  ambient?: number;
  /** solid to walkers, but missiles fly over it */
  letsMissilesPass?: true;
  /** items on its tiles lie on top of it, as on a table */
  holdsItems?: boolean;
  /** sides (1 north, 2 east, 4 south, 8 west) it cannot be used from, as it was before it was turned */
  closedSides?: number;
  /** what the map shows for it (mapicons.md) */
  mapElement?: number;
  /** sounds near it (audio.md section 5): one without end, and now and then one of some others */
  sound?: { sound: number; range: number };
  randomSounds?: { minDelay: number; maxDelay: number; range: number; sounds: number[] };
  soundVolume?: number; soundRate?: [number, number]; soundFullRange?: number;
  params?: Params;
  /** every other opcode that was read, kept so nothing is silently dropped */
  other: Record<number, unknown>;
}

function viI16(r: ByteReader) {
  const b0 = r.u8();
  if (!(b0 & 0x80)) return b0 & 0x40 ? b0 - 0x80 : b0;
  const v = ((b0 & 0x7f) << 8) | r.u8();
  return v & 0x4000 ? v - 0x8000 : v;
}

export function decodeLocType(data: Uint8Array, build = 950): LocType {
  const r = new ByteReader(data);
  const t: LocType = { other: {} };
  const ref = () => (build >= 670 ? r.varU32() : r.u16());
  const modelLists = () => {
    const n = r.u8(), lists: { type: number; models: number[] }[] = [];
    for (let i = 0; i < n; i++) { const type = r.u8(), m = r.u8(); const models: number[] = []; for (let k = 0; k < m; k++) models.push(ref()); lists.push({ type, models }); }
    return lists;
  };
  const pairs = () => { const n = r.varU16(), p: [number, number][] = []; for (let i = 0; i < n; i++) p.push([r.u16(), r.u16()]); return p; };
  const locOrNone = () => { const id = ref(); return id === 0x7fff || id === 0xffff ? -1 : id; };
  const morph = (wideVarbit: boolean, withOtherwise: boolean) => readMorph(r, build, locOrNone, { wideVarbit, withOtherwise });
  const bool = (op: number) => { const b = r.u8(); if (b > 1) throw new UnknownFormatError("loc", `op ${op} bool ${b}`); return b === 1; };
  const xyz = (cur: LocType["scale"], i: number, v: number): LocType["scale"] => { const a = cur ?? [undefined, undefined, undefined]; a[i] = v; return a; };

  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.models = modelLists(); break;
      case 2: t.name = r.cstring(); break;
      case 5: { t.modelsAlt = modelLists(); const k = r.u8(); const tail: number[] = []; for (let i = 0; i < k * 2; i++) tail.push(ref()); t.other[5] = tail; break; }
      case 14: t.width = r.u8(); break;
      case 15: t.length = r.u8(); break;
      case 17: t.walkable = true; break;
      case 21: t.followFloor = true; break;
      case 24: t.animation = r.varU32(); break;
      case 27: t.blocksMovement = true; break;
      case 40: t.recolor = pairs(); break;
      case 41: t.retexture = pairs(); break;
      case 62: t.mirror = true; break;
      case 65: case 66: case 67: t.scale = xyz(t.scale, op - 65, r.i16()); break;
      case 70: case 71: case 72: t.translate = xyz(t.translate, op - 70, r.i16()); break;
      case 77: t.morph = morph(false, false); break;
      case 92: t.morph = morph(false, true); break;
      case 95: t.ceilingOffset = build >= 596 ? r.i16() : 0; break;
      case 102: t.mapscene = r.u16(); break;
      case 207: t.morph = morph(true, false); break;
      case 208: t.morph = morph(true, true); break;
      case 3: t.description = r.cstring(); break;
      case 18: t.letsMissilesPass = true; break;
      case 29: t.ambient = r.i8(); break;
      case 30: case 31: case 32: case 33: case 34: (t.options ??= [null, null, null, null, null])[op - 30] = r.cstring(); break;
      case 69: t.closedSides = r.u8() & 15; break;
      case 78: t.sound = { sound: r.u16(), range: r.u8() }; break;
      case 79: t.randomSounds = { minDelay: r.u16(), maxDelay: r.u16(), range: r.u8(), sounds: Array.from({ length: r.varU16() }, () => r.u16()) }; break;
      case 104: t.soundVolume = r.u8(); break;
      case 107: t.mapElement = r.u16(); break;
      case 173: t.soundRate = [r.u16(), r.u16()]; break;
      case 178: t.soundFullRange = r.u8(); break;
      // ---- read and kept raw (meaning unknown or not used for rendering) ----
      // in cache 20261212 none has an ordinary option in the same place, so which of the two would win is not known
      case 150: case 151: case 152: case 153: case 154: (t.options ??= [null, null, null, null, null])[op - 150] = t.other[op] = r.cstring(); break;
      case 22: case 23: case 54: case 55: case 56: case 57: case 64: case 73: case 74: case 82: case 88: case 89: case 90: case 91:
      case 94: case 96: case 97: case 98: case 103: case 105: case 108: case 109: case 110: case 111: case 168: case 169: case 177:
      case 188: case 189: case 198: case 199: case 200: case 203: t.other[op] = true; break;
      case 19: t.interactive = bool(op); break;
      case 75: t.holdsItems = bool(op); break;
      case 28: case 81: case 99: case 101: case 113: case 186: case 196: case 197: case 202: t.other[op] = r.u8(); break;
      case 39: t.other[op] = r.i8(); break;
      case 42: { const n = r.varU16(); const a: number[] = []; for (let i = 0; i < n; i++) a.push(r.i8()); t.other[op] = a; break; }
      case 44: case 45: case 60: case 68: case 100: case 166: case 167: case 190: case 191: case 192: case 193: case 194: case 195: t.other[op] = r.u16(); break;
      case 93: t.other[op] = [r.i8(), r.i8()]; break;
      case 106: { const n = r.varU16(); const a: number[][] = []; for (let i = 0; i < n; i++) a.push([r.varU32(), r.u8()]); t.other[op] = a; break; }
      case 160: { const n = r.varU16(); const a: number[] = []; for (let i = 0; i < n; i++) a.push(r.u16()); t.other[op] = a; break; }
      case 162: t.other[op] = r.i32(); break;
      case 163: t.other[op] = Array.from(r.bytes(4)); break;
      case 164: case 165: t.other[op] = r.i16(); break;
      case 170: case 171: t.other[op] = r.varU16(); break;
      case 201: t.other[op] = [viI16(r), viI16(r), viI16(r), viI16(r), viI16(r), viI16(r)]; break;
      case 204: t.effects = Array.from({ length: r.u8() }, () => {
        const id = r.u16();
        r.skip(1); // 0 or 1, unknown
        const at: [number, number, number] = [r.f32(), r.f32(), r.f32()];
        r.skip(12); // probably how it is turned; always 0 where it was looked at
        return { id, at };
      }); break;
      case 205: case 209: t.other[op] = readMorphSet(r, build); break;
      case 206: { const len = r.u16(); const n = r.varU16(); t.other[op] = { len, records: Array.from({ length: n }, () => Array.from(r.bytes(37))) }; break; }
      case 249: t.params = readParams(r); break;
      default: throw new UnknownFormatError("loc", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("loc", `${r.remaining} trailing bytes`);
  return t;
}
