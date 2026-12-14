import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * Sprite (index 8, group = sprite id, file 0), build 950. Spec: docs/formats/mapicons.md §4.
 * A frame is placed on its full canvas as RGBA (row-major, top-left origin).
 */
export interface SpriteImage { width: number; height: number; rgba: Uint8ClampedArray; frames: number }

export function decodeSprite(data: Uint8Array): SpriteImage { return decodeFrames(data, 1)[0]; }

/** Every frame of a sprite, each on the full canvas. */
export function decodeSpriteFrames(data: Uint8Array): SpriteImage[] { return decodeFrames(data, Infinity); }

function decodeFrames(data: Uint8Array, limit: number): SpriteImage[] {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tail = dv.getUint16(data.length - 2);
  if (tail & 0x8000) {
    // true-colour (§4.3)
    const r = new ByteReader(data);
    const type = r.u8();
    if (type !== 0) throw new UnknownFormatError("sprite", `true-colour type ${type}`);
    const flags = r.u8(), w = r.u16(), h = r.u16(), n = w * h;
    const rgba = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { rgba[i * 4] = r.u8(); rgba[i * 4 + 1] = r.u8(); rgba[i * 4 + 2] = r.u8(); rgba[i * 4 + 3] = 255; }
    if (flags & 1) for (let i = 0; i < n; i++) rgba[i * 4 + 3] = r.u8();
    if (r.remaining !== 2) throw new UnknownFormatError("sprite", `${r.remaining - 2} bytes before the tail`);
    return [{ width: w, height: h, rgba, frames: 1 }];
  }
  // palette format (§4.2): footer at the end, column-wise frame tables
  const n = tail;
  const footerStart = data.length - (7 + 8 * n);
  const f = new ByteReader(data, footerStart);
  const cw = f.u16(), ch = f.u16(), P = f.u8();
  const xs = Array.from({ length: n }, () => f.u16()), ys = Array.from({ length: n }, () => f.u16());
  const ws = Array.from({ length: n }, () => f.u16()), hs = Array.from({ length: n }, () => f.u16());
  const paletteStart = footerStart - 3 * P;
  const pal = (k: number) => [data[paletteStart + 3 * (k - 1)], data[paletteStart + 3 * (k - 1) + 1], data[paletteStart + 3 * (k - 1) + 2]];
  const images = Array.from({ length: Math.min(n, limit) }, () => ({ width: cw, height: ch, rgba: new Uint8ClampedArray(cw * ch * 4), frames: n }));
  const r = new ByteReader(data);
  for (let fi = 0; fi < n; fi++) {
    const w = ws[fi], h = hs[fi];
    if (!w || !h) continue;
    const flags = r.u8(), S = w * h;
    const idx = r.bytes(S), alpha = flags & 2 ? r.bytes(S) : null;
    if (fi >= images.length) continue;
    const { rgba } = images[fi];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = flags & 1 ? x * h + y : y * w + x;
      const k = idx[o];
      if (k === 0) continue;
      const [cr, cg, cb] = pal(k), d = ((ys[fi] + y) * cw + xs[fi] + x) * 4;
      rgba[d] = cr; rgba[d + 1] = cg; rgba[d + 2] = cb; rgba[d + 3] = alpha ? alpha[o] : 255;
    }
  }
  if (r.pos !== paletteStart) throw new UnknownFormatError("sprite", `frame data ends at ${r.pos}, palette at ${paletteStart}`);
  return images;
}
