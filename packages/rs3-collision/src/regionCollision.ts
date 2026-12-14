import { NXT_GRID, TileFlag, decodeNxtTiles } from "../../rs3-formats/src/tiles.ts";
import { decodeLocations } from "../../rs3-formats/src/locations.ts";
import { decodeLocType, type LocType } from "../../rs3-formats/src/locType.ts";
import { Index, MapSquareFile, mapSquareGroup } from "../../rs3-formats/src/archive.ts";

/**
 * RS3 collision input for one 64x64 region, in the shape TSPS's RegionManager consumes
 * (docs/formats/collision.md). Raw (not morphed) loc configs decide collision, as in the OSRS
 * client and RSMV (locs.md §3.5). Planes are already bridge-adjusted (a bridge flag on level 1
 * moves that column's level-1 data down to plane 0).
 */
export interface CollisionLoc {
  /** `plane` is where it blocks; `level` is where the map file has it (one higher on a bridge) */
  id: number; x: number; y: number; plane: number; level: number; type: number; rotation: number;
  sizeX: number; sizeY: number;      // footprint before rotation (TSPS swaps on odd rotation itself)
  solid: boolean;                     // blocks movement (OSRS clipType != 0): not op 17
  impenetrable: boolean;              // blocks projectiles / line of sight: not op 17 / op 18
  clippedDecoration: boolean;         // type 22 blocks only with op 27 (OSRS clipType == 1)
}
export interface RegionCollision {
  regionX: number; regionY: number;
  /** [plane][x*64+y] tile blocks movement (RS3 tile flag 2), bridge-adjusted */
  blocked: Uint8Array[];
  /** [plane][x*64+y] under a roof (tile flag 8), as stored (TSPS roof hiding) */
  roofed: Uint8Array[];
  /** [x*64+y] water to swim in on level 0: tile flag 16, and at least half of its corners are under water */
  water: Uint8Array;
  locs: CollisionLoc[];
  /** loc ids whose config was not available */
  missingLocs: number[];
}

/** How a loc config blocks, for a loc placed anywhere. */
export function blockingOf(c: LocType) {
  const walkable = c.walkable === true;
  return { sizeX: c.width ?? 1, sizeY: c.length ?? 1, solid: !walkable, impenetrable: !walkable && !c.letsMissilesPass, clippedDecoration: c.blocksMovement === true };
}

export interface CollisionSource {
  groupFiles(major: number, group: number): Map<number, Uint8Array> | undefined | null;
}

/** Undefined when required groups are not available yet; null when RS3 has no such square. */
export function buildRegionCollision(src: CollisionSource, regionX: number, regionY: number, build = 950): RegionCollision | undefined | null {
  const sq = src.groupFiles(Index.MapSquares, mapSquareGroup(regionX, regionY));
  if (sq === null) return null;
  if (sq === undefined) return undefined;
  const tileFile = sq.get(MapSquareFile.TilesNxt);
  if (!tileFile) return null;
  const tiles = decodeNxtTiles(tileFile, build);
  const at = (L: number, x: number, y: number) => tiles.levels[L]?.flags[(x + 1) * NXT_GRID + (y + 1)] ?? 0;

  /** of the water at a corner; a water tile can also be the dry bank (terrain.md §5) */
  const depth = (x: number, y: number) => (at(0, x, y) & TileFlag.Water ? tiles.levels[0]!.height[(x + 1) * NXT_GRID + (y + 1)] : 0);
  const bridge = (x: number, y: number) => (at(1, x, y) & TileFlag.Bridge) !== 0;
  const blocked = [0, 1, 2, 3].map(() => new Uint8Array(64 * 64));
  const roofed = [0, 1, 2, 3].map(() => new Uint8Array(64 * 64));
  const water = new Uint8Array(64 * 64);
  for (let L = 0; L < 4; L++) for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) {
    const f = at(L, x, y);
    if (f & TileFlag.Roofed) roofed[L][x * 64 + y] = 1;
    if (L === 0 && f & TileFlag.Water && [depth(x, y), depth(x + 1, y), depth(x, y + 1), depth(x + 1, y + 1)].filter((d) => d > 0).length >= 2) water[x * 64 + y] = 1;
    if (f & TileFlag.Blocking) {
      const p = L - (bridge(x, y) ? 1 : 0);
      if (p >= 0) blocked[p][x * 64 + y] = 1;
    }
  }

  const locFile = sq.get(MapSquareFile.Locations);
  const placements = locFile ? decodeLocations(locFile) : [];
  const configs = new Map<number, LocType | null>();
  const missingLocs: number[] = [];
  let unavailable = false;
  for (const id of new Set(placements.map((p) => p.id))) {
    const files = src.groupFiles(Index.Locs, id >> 8);
    if (files === undefined) { unavailable = true; continue; }
    const data = files?.get(id & 255);
    if (!data) { configs.set(id, null); missingLocs.push(id); continue; }
    configs.set(id, decodeLocType(data, build));
  }
  if (unavailable) return undefined;

  const locs: CollisionLoc[] = [];
  for (const p of placements) {
    const c = configs.get(p.id);
    if (!c) continue;
    const plane = p.plane - (bridge(p.x, p.z) ? 1 : 0);
    if (plane < 0) continue;
    locs.push({ id: p.id, x: p.x, y: p.z, plane, level: p.plane, type: p.type, rotation: p.rotation, ...blockingOf(c) });
  }
  return { regionX, regionY, blocked, roofed, water, locs, missingLocs };
}

/** All groups a region needs (for prefetching into the mirror). */
export function regionGroups(src: CollisionSource | null, regionX: number, regionY: number) {
  const out: [number, number][] = [[Index.MapSquares, mapSquareGroup(regionX, regionY)]];
  const sq = src?.groupFiles(Index.MapSquares, mapSquareGroup(regionX, regionY));
  const locFile = sq?.get(MapSquareFile.Locations);
  if (locFile) for (const g of new Set(decodeLocations(locFile).map((p) => p.id >> 8))) out.push([Index.Locs, g]);
  return out;
}
