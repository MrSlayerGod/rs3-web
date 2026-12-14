import type { DdsImage } from "../../rs3-formats/src/texture.ts";

/**
 * Cuts RS3 material textures (BC3 DDS, most with a 32 px wrap border on mip 0, those of water without) to their inner
 * image, still block-compressed, so they can be layers of a texture array that repeats.
 *
 * The border halves per mip; below 4 px it cannot be cropped on 4x4 block boundaries, so it is rounded to the nearest
 * block (up to 2 px of shift in the 32 px and 16 px mips).
 */
const BLOCK_BYTES = 16;

/** Crop the inner image (innerPx) out of a padded mip and tile it `tiles` x `tiles` times. */
function cropLevel(img: DdsImage["mips"][number], padPx: number, innerPx: number, tiles: number): Uint8Array {
  const bw = Math.ceil(img.width / 4), padB = Math.round(padPx / 4), innerB = innerPx / 4, outB = innerB * tiles;
  const out = new Uint8Array(outB * outB * BLOCK_BYTES);
  for (let ty = 0; ty < tiles; ty++) for (let by = 0; by < innerB; by++) {
    const src = ((padB + by) * bw + padB) * BLOCK_BYTES;
    const row = img.data.subarray(src, src + innerB * BLOCK_BYTES);
    for (let tx = 0; tx < tiles; tx++) out.set(row, ((ty * innerB + by) * outB + tx * innerB) * BLOCK_BYTES);
  }
  return out;
}

/** Mips from `size` px down; textures smaller than `size` are tiled `repeat` x `repeat` times. */
export interface PackedLayer { mips: Uint8Array[]; repeat: number }

/** One texture, `inner` px wide without its border, as one array layer, or null when it is not a square BC3 texture. */
export function packLayer(dds: DdsImage, inner: number, size: number, levels: number): PackedLayer | null {
  if (dds.format !== "BC3" || dds.width !== dds.height || dds.width < inner) return null;
  const border = (dds.width - inner) / 2, repeat = Math.max(1, size / inner);
  const mips: Uint8Array[] = [];
  for (let level = 0; level < levels; level++) {
    const srcMip = Math.log2((inner * repeat) / size) + level, m = dds.mips[srcMip], srcInner = inner >> srcMip;
    if (!m || srcInner < 4) return null;
    mips.push(cropLevel(m, border >> srcMip, srcInner, repeat));
  }
  return { mips, repeat };
}
