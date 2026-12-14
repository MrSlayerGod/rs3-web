import { ByteReader, UnknownFormatError } from "./bytes.ts";
import { readParams, type Params } from "./configParts.ts";

/**
 * Item config ("obj"): index 19, group id >> 8, file id & 255, build 950. Spec: docs/formats/items.md.
 * Opcodes may repeat; the last occurrence wins (§2). Template items (noted/lent/...) are links only;
 * resolve them with `resolveItem` (§5.2).
 */
export interface ItemType {
  name?: string;
  wearpos?: number; wearpos2?: number; wearpos3?: number;
  maleModels: (number | undefined)[];   // ops 23, 24, 78
  femaleModels: (number | undefined)[]; // ops 25, 26, 79
  maleHeads: (number | undefined)[]; femaleHeads: (number | undefined)[];
  recolor?: [number, number][]; retexture?: [number, number][];
  maleOffset?: [number, number, number]; femaleOffset?: [number, number, number]; // model units (i8 x 4)
  invModels?: number[];
  stackable?: 1 | 2; members: boolean;
  params: Params;
  certLink?: number; certTemplate?: number; lentLink?: number; lentTemplate?: number;
  bindLink?: number; bindTemplate?: number; shardLink?: number; shardTemplate?: number;
  description?: string;
  /** menu options 1 to 5 in the backpack and on the ground */
  options?: (string | null)[]; groundOptions?: (string | null)[];
  /** in coins */
  value?: number;
  category?: number; nameColour?: number; exchanged?: true;
  /** added to how light its colours are (lighting.md section 4.4) */
  ambient?: number;
  /** size on the ground and (across) worn, 128 = as the model is */
  scaleX?: number; scaleY?: number;
  /** what it is called as a shard of something */
  shardName?: string;
  view: ItemView;
  /** items whose model shows more of it, each from an amount on */
  piles: { item: number; from: number }[];
  other: Record<number, unknown>;
}

export function decodeItemType(data: Uint8Array, build = 950): ItemType {
  const r = new ByteReader(data);
  const t: ItemType = { maleModels: [], femaleModels: [], maleHeads: [], femaleHeads: [], members: false, params: {}, view: { zoom: 2000, angle: { x: 0, y: 0, z: 0 }, offset: { x: 0, y: 0 } }, piles: [], other: {} };
  const model = () => (build >= 670 ? r.varU32() : r.u16());
  const pairs = () => { const n = r.varU16(), p: [number, number][] = []; for (let i = 0; i < n; i++) p.push([r.u16(), r.u16()]); return p; };
  const off = (): [number, number, number] => [r.i8() * 4, r.i8() * 4, r.i8() * 4];
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.invModels = [model()]; break;
      case 2: t.name = r.cstring(); break;
      case 9: { const n = r.u8(); t.invModels = Array.from({ length: n }, model); break; }
      case 11: t.stackable = 1; break;
      case 165: t.stackable = 2; break;
      case 13: t.wearpos = r.u8(); break;
      case 14: t.wearpos2 = r.u8(); break;
      case 27: t.wearpos3 = r.u8(); break;
      case 16: t.members = true; break;
      case 23: t.maleModels[0] = model(); if (build < 502) r.u8(); break;
      case 24: t.maleModels[1] = model(); break;
      case 78: t.maleModels[2] = model(); break;
      case 25: t.femaleModels[0] = model(); if (build < 502) r.u8(); break;
      case 26: t.femaleModels[1] = model(); break;
      case 79: t.femaleModels[2] = model(); break;
      case 90: t.maleHeads[0] = model(); break;
      case 92: t.maleHeads[1] = model(); break;
      case 91: t.femaleHeads[0] = model(); break;
      case 93: t.femaleHeads[1] = model(); break;
      case 40: t.recolor = pairs(); break;
      case 41: t.retexture = pairs(); break;
      case 125: t.maleOffset = off(); break;
      case 126: t.femaleOffset = off(); break;
      case 201: t.certLink = r.u24(); break;
      case 202: t.certTemplate = r.u24(); break;
      case 203: t.lentLink = r.u24(); break;
      case 204: t.lentTemplate = r.u24(); break;
      case 205: t.bindLink = r.u24(); break;
      case 206: t.bindTemplate = r.u24(); break;
      case 207: t.shardLink = r.u24(); break;
      case 208: t.shardTemplate = r.u24(); break;
      case 249: readParams(r, t.params); break;
      case 3: t.description = r.cstring(); break;
      case 4: t.view.zoom = r.u16(); break;
      case 5: t.view.angle.x = r.u16(); break;
      case 6: t.view.angle.y = r.u16(); break;
      case 95: t.view.angle.z = r.u16(); break;
      case 7: t.view.offset.x = r.i16(); break;
      case 8: t.view.offset.y = r.i16(); break;
      case 12: t.value = r.i32(); break;
      case 181: t.value = r.i32() * 2 ** 32 + r.u32(); break;
      case 30: case 31: case 32: case 33: case 34: (t.groundOptions ??= [null, null, null, null, null])[op - 30] = r.cstring(); break;
      case 35: case 36: case 37: case 38: case 39: (t.options ??= [null, null, null, null, null])[op - 35] = r.cstring(); break;
      case 43: t.nameColour = r.i32(); break;
      case 65: t.exchanged = true; break;
      case 94: t.category = r.u16(); break;
      case 110: t.scaleX = r.u16(); break;
      case 111: t.scaleY = r.u16(); break;
      case 113: t.ambient = r.i8(); break;
      case 164: t.shardName = r.cstring(); break;
      case 100: case 101: case 102: case 103: case 104: case 105: case 106: case 107: case 108: case 109: t.piles.push({ item: r.u16(), from: r.u16() }); break;
      case 190: case 191: case 192: case 193: case 194: case 195: case 196: case 197: case 198: case 199: t.piles.push({ item: r.u24(), from: r.u16() }); break;
      // ---- read and kept raw (items.md §3) ----
      case 10: case 18: case 112: case 163: t.other[op] = r.u16(); break;
      case 69: t.other[op] = r.i32(); break;
      case 15: case 156: case 157: case 167: case 168: case 178: t.other[op] = true; break;
      case 44: case 45: t.other[op] = r.u16(); break;
      case 96: case 115: case 134: t.other[op] = r.u8(); break;
      case 114: t.other[op] = r.i8(); break;
      case 97: case 98: case 121: case 122: case 139: case 140: case 161: case 162: t.other[op] = r.u16(); break;
      case 127: case 128: case 129: case 130: t.other[op] = [r.u8(), r.u16()]; break;
      case 132: { const n = r.u8(); t.other[op] = Array.from({ length: n }, () => r.u16()); break; }
      case 142: case 143: case 144: case 145: case 146: case 150: case 151: case 152: case 153: case 154: t.other[op] = r.u16(); break;
      case 182: t.other[op] = r.u24(); break;
      default: throw new UnknownFormatError("item", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("item", `${r.remaining} trailing bytes`);
  return t;
}

const present = (models: (number | undefined)[]) => models.filter((m): m is number => m !== undefined);
/** Worn models for a gender (absent positions dropped). */
export const wornModels = (t: ItemType, female: boolean) => present(female ? t.femaleModels : t.maleModels);
/** The same for the wearer's talking head, e.g. a helmet. */
export const headModels = (t: ItemType, female: boolean) => present(female ? t.femaleHeads : t.maleHeads);

/** How an item is looked at in a 32 pixel wide picture: angles in 1/2048 turns, the offset and zoom in 1/128 tile. */
export interface ItemView { zoom: number; angle: { x: number; y: number; z: number }; offset: { x: number; y: number } }

/** The item whose model shows this many of it, e.g. a bigger pile of coins. */
export function itemShownFor(t: ItemType, id: number, amount: number): number {
  return t.piles.reduce((shown, { item, from }) => (from !== 0 && amount >= from ? item : shown), id);
}

/**
 * Wear fields of a derived item (items.md §5.2): lent and bind items wear exactly like their link;
 * noted items and shards are never worn. Returns the item whose wear fields apply, or null.
 */
export function wearSource(t: ItemType, linkOf: (id: number) => ItemType | undefined): ItemType | null {
  if (t.certTemplate !== undefined || t.shardTemplate !== undefined) return null;
  if (t.lentTemplate !== undefined) return t.lentLink !== undefined ? linkOf(t.lentLink) ?? null : null;
  if (t.bindTemplate !== undefined) return t.bindLink !== undefined ? linkOf(t.bindLink) ?? null : null;
  return t;
}
