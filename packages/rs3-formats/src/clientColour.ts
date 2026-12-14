/**
 * The RS3 client's colour handling for packed HSL (6-bit hue, 3-bit saturation, 7-bit lightness), as reproduced by
 * the project owner's OpenRS engine (OpenRS.Assets/JagexColor.cs and Config/ModelColourAdjust.cs):
 * a 65536-entry HSL -> RGB table with a 0.7 brightening gamma, the overlay RGB -> HSL "fudge", the underlay
 * lightness scale, and the loc/NPC lightness scale. See docs/formats/lighting.md §4.4.
 */
const GAMMA = 0.7; // the client jitters this by +-0.015; we use the centre value as OpenRS does

function hue(p: number, q: number, t: number) {
  if (t > 1) t -= 1;
  if (t < 0) t += 1;
  if (6 * t < 1) return p + (q - p) * 6 * t;
  if (2 * t < 1) return q;
  if (3 * t < 2) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}
const channel = (c: number) => Math.min(255, Math.max(0, Math.floor(256 * Math.max(c, 0) ** GAMMA)));

let table: Uint32Array | null = null;
function buildTable() {
  const t = new Uint32Array(0x10000);
  for (let i = 0; i < t.length; i++) {
    const l = (i & 0x7f) / 128, s = ((i >> 7) & 7) / 8 + 1 / 16, h = (i >> 10) / 64 + 1 / 128;
    const q = l >= 0.5 ? l + s - s * l : (s + 1) * l, p = 2 * l - q;
    t[i] = (channel(hue(p, q, h + 1 / 3)) << 16) | (channel(hue(p, q, h)) << 8) | channel(hue(p, q, h - 1 / 3));
  }
  return t;
}

/** Packed HSL -> [r, g, b] bytes through the client's table. */
export function clientHslToRgb(packed: number): [number, number, number] {
  const c = (table ??= buildTable())[packed & 0xffff];
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

/** RGB 0xRRGGBB -> packed HSL as the client does for floor overlays (ColourFudge) before the table. */
export function rgbToClientHsl(rgb: number): number {
  const r = ((rgb >> 16) & 255) / 256, g = ((rgb >> 8) & 255) / 256, b = (rgb & 255) / 256;
  const min = Math.min(r, g, b), max = Math.max(r, g, b), l = (min + max) / 2;
  let s = 0, h = 0;
  if (min !== max) {
    s = l < 0.5 ? (max - min) / (max + min) : (max - min) / (2 - max - min);
    h = r === max ? (g - b) / (max - min) : g === max ? 2 + (b - r) / (max - min) : 4 + (r - g) / (max - min);
  }
  const hu = Math.floor((h / 6) * 256) & 255, sa = Math.min(255, Math.max(0, Math.floor(s * 256))), li = Math.min(255, Math.max(0, Math.floor(l * 256)));
  return ((hu >> 2) << 10) | ((sa >> 5) << 7) | (li >> 1);
}

/** Underlay vertex colours have their lightness scaled by 74/127 (client integer arithmetic). */
export function scaleUnderlayLightness(packed: number): number {
  const l74 = 74 * (packed & 0x7f);
  const x = Number((33818641n * BigInt(l74)) >> 32n);
  const light = (((l74 - x) >>> 1) + x) >>> 6;
  return (packed & ~0x7f) | light;
}

/**
 * Loc/NPC/spot-anim lightness scale (loc op 29, NPC op 100 as signed bytes; default 0): every model colour's lightness
 * becomes min(127, ((64 + ambient) * L) >> 7), i.e. halved by default. Players and items too (op 113).
 */
export function scaleLightness(packed: number, ambient: number): number {
  const scale = (64 + ambient) & 0xffff;
  const light = Math.min(127, (scale * (packed & 0x7f)) >> 7);
  return (packed & 0xff80) | light;
}
