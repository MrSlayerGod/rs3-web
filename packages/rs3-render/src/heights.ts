import { TILE_UNITS } from "../../rs3-formats/src/units.ts";
import { NXT_GRID, TileFlag, type NxtTiles } from "../../rs3-formats/src/tiles.ts";

/** Heights of one square on every level, docs/formats/terrain.md §2.2-2.3 (fine units, 512 per tile). */
export const HEIGHT_STEP = 32;
const G = NXT_GRID;
export const gridIndex = (x: number, z: number) => (x + 1) * G + (z + 1);

export interface SquareHeights {
  /** per level, per grid tile (66x66, local -1..64): drawn ground height (water tiles: river bed) */
  bed: Float64Array[];
  /** per level, per grid tile: water surface height, NaN when not water */
  water: Float64Array[];
}

export function computeHeights(tiles: NxtTiles): SquareHeights {
  const n = G * G;
  const bed: Float64Array[] = [], water: Float64Array[] = [];
  const acc = new Float64Array(n);
  for (let L = 0; L < 4; L++) {
    const t = tiles.levels[L];
    const b = new Float64Array(n), w = new Float64Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      const isWater = !!t && (t.flags[i] & TileFlag.Water) !== 0;
      const e = !t ? undefined : isWater ? (t.flags[i] & TileFlag.Visible ? t.waterHeight[i] : undefined) : t.height[i];
      if (e === undefined || e === 0) acc[i] += 30; else if (e !== 1) acc[i] += e;
      const y = acc[i] * HEIGHT_STEP;
      if (isWater) { w[i] = y; b[i] = y - t!.height[i] * HEIGHT_STEP; } else b[i] = y;
    }
    bed.push(b); water.push(w);
  }
  return { bed, water };
}

/** Bilinear ground height at local fine position (lx, lz in fine units from the square origin). */
export function groundHeight(h: SquareHeights, level: number, lx: number, lz: number, useWaterSurface = false): number {
  const tx = Math.floor(lx / TILE_UNITS), tz = Math.floor(lz / TILE_UNITS);
  const fx = lx / TILE_UNITS - tx, fz = lz / TILE_UNITS - tz;
  const cx = Math.max(-1, Math.min(64, tx)), cz = Math.max(-1, Math.min(64, tz));
  const lv = Math.max(0, Math.min(3, level));
  const at = (x: number, z: number, fallback: number) => {
    if (x < -1 || z < -1 || x > 64 || z > 64) return fallback;
    const i = gridIndex(x, z);
    return useWaterSurface && !Number.isNaN(h.water[lv][i]) ? h.water[lv][i] : h.bed[lv][i];
  };
  const y00 = at(cx, cz, 0), y01 = at(cx + 1, cz, y00), y10 = at(cx, cz + 1, y00), y11 = at(cx + 1, cz + 1, y00);
  return y00 * (1 - fx) * (1 - fz) + y01 * fx * (1 - fz) + y10 * (1 - fx) * fz + y11 * fx * fz;
}
