/**
 * RS3 player look shared by the server (validation) and the client worker (model building).
 * docs/formats/appearance.md §4.3 (slots), §5.3 (colours). Our own wire form: one
 * entry per wear slot, `{kit}` or `{item}` (no 16-bit packing).
 */
export type LookSlot = { kit: number } | { item: number } | null;
export interface PlayerLook {
  female: boolean;
  slots: LookSlot[];   // 16 wear slots
  colours: { hair: number; body: number; legs: number; feet: number; skin: number };
}

export const SLOT_COUNT = 16;
export const WearSlot = { Helm: 0, Cape: 1, Neck: 2, Weapon: 3, Body: 4, Shield: 5, Arms: 6, Legs: 7, Hair: 8, Hands: 9, Feet: 10, Beard: 11, Ring: 12, Ammo: 13, Aura: 14, Pocket: 15 } as const;

/** Wear slot -> identity-kit body part (§4.3); -1 = no kit for that slot. */
export const KIT_PART_MALE = [-1, -1, -1, -1, 2, -1, 3, 5, 0, 4, 6, 1, -1, -1, -1, -1];
export const KIT_PART_FEMALE = [-1, -1, -1, -1, 9, -1, 10, 12, 7, 11, 13, -1, -1, -1, -1, -1];

/** Palette sizes at build 950 (§5.3): indices must be below these. */
export const PALETTE_SIZE = { hair: 25, skin: 12, clothes: 229, feet: 206 }; // index bounds (clothes and feet have a few holes)

/** Stable key for caching a built model. */
export const lookKey = (l: PlayerLook) => JSON.stringify([l.female ? 1 : 0, l.slots.map((s) => (!s ? 0 : "kit" in s ? `k${s.kit}` : `i${s.item}`)), l.colours]);

/** Packed HSL from 24-bit RGB: what gives colour 0 of every palette the colour the kits are made in (§5.3). */
export function rgbToPackedHsl(rgb: number): number {
  const r = ((rgb >> 16) & 255) / 255, g = ((rgb >> 8) & 255) / 255, b = (rgb & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  if (h < 0) h += 1;
  return (Math.min(63, Math.floor(h * 64)) << 10) | (Math.round(s * 7) << 7) | Math.min(127, Math.round(l * 128));
}

export interface Palettes { hair: number[]; skin: number[]; clothes: number[]; feet: number[] }
/** (colour enum, order enum) pairs (§5.3). */
export const PALETTE_ENUMS = { hair: [2343, 2345], skin: [746, 748], clothes: [2347, 3282], feet: [753, 3297] } as const;

/** Palette: for each (key k -> index v) of the order enum, colour enum[k] as packed HSL stored at v. */
export function buildPalette(colour: Map<number, number | string>, order: Map<number, number | string>): number[] {
  const out: number[] = [];
  for (const [k, v] of order) { const c = colour.get(k); if (typeof c === "number" && typeof v === "number") out[v] = rgbToPackedHsl(c); }
  return out;
}

/** The 12 global player recolour pairs (§5.3 source table). */
export function lookColourPairs(look: PlayerLook, p: Palettes): [number, number][] {
  const c = look.colours, pairs: [number, number][] = [];
  const add = (from: number[], to: number | undefined) => { if (to !== undefined) for (const f of from) pairs.push([f, to]); };
  add([6798, 55232], p.hair[c.hair]);
  add([4533, 4540, 4550, 4554], p.skin[c.skin]);
  add([8741, 9104], p.clothes[c.body]);
  add([25485, 25238], p.clothes[c.legs]);
  add([4620, 4626], p.feet[c.feet]);
  return pairs;
}

/** Shape check for untrusted input (server side); content checks (kit parts, item slots) are done with cache data. */
export function isLookShape(x: any): x is PlayerLook {
  if (!x || typeof x !== "object" || typeof x.female !== "boolean" || !Array.isArray(x.slots) || x.slots.length !== SLOT_COUNT) return false;
  for (const s of x.slots) if (s !== null && !(typeof s === "object" && (Number.isInteger(s.kit) || Number.isInteger(s.item)))) return false;
  const c = x.colours, ok = (v: unknown, n: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;
  return !!c && ok(c.hair, PALETTE_SIZE.hair) && ok(c.skin, PALETTE_SIZE.skin) && ok(c.body, PALETTE_SIZE.clothes) && ok(c.legs, PALETTE_SIZE.clothes) && ok(c.feet, PALETTE_SIZE.feet);
}
