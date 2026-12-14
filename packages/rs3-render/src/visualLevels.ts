import { NXT_GRID, TileFlag, type NxtTiles } from "../../rs3-formats/src/tiles.ts";
import { gridIndex } from "./heights.ts";

/**
 * Visual level per tile and level (docs/formats/terrain.md §2.5): which per-level mesh a tile (and
 * the locs on it) belongs to. Roofs raise the visual level of everything above them; a bridge flag on
 * level 1 shifts the roof lookup down one level; force-draw resets the run.
 */
export function computeVisualLevels(tiles: NxtTiles): Uint8Array[] {
  const n = NXT_GRID * NXT_GRID;
  const vis = [0, 1, 2, 3].map(() => new Uint8Array(n));
  const flags = (L: number, i: number) => (L < 0 || L > 3 ? 0 : tiles.levels[L]?.flags[i] ?? 0);
  for (let z = -1; z <= 64; z++) for (let x = -1; x <= 64; x++) {
    const i = gridIndex(x, z);
    let run = 0;
    const off = flags(1, i) & TileFlag.Bridge ? -1 : 0;
    for (let L = 0; L < 4; L++) {
      const eff = L + off;
      if (flags(L, i) & TileFlag.ForceDraw) run = 0;
      const roof = (flags(eff, i) & TileFlag.Roofed) !== 0;
      vis[L][i] = Math.max(vis[L][i], run);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz;
        if (nx < -1 || nz < -1 || nx > 64 || nz > 64) continue;
        const j = gridIndex(nx, nz);
        if (!(flags(L, j) & TileFlag.ForceDraw)) vis[L][j] = Math.max(vis[L][j], run);
      }
      if (roof) run = eff + 1;
    }
  }
  return vis;
}
