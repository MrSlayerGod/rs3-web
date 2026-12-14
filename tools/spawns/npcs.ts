// What the pinned cache says about NPCs, for tools/build-spawns.ts.
import { cacheDir, fetchAll, namesOf as cacheNames } from "../ui/cache.ts";
import { PINNED_CACHE } from "../../cache-service/src/pin.ts";
import { SyncMirror } from "../../packages/rs3-collision/src/syncMirror.ts";
import { buildRegionCollision, type CollisionSource } from "../../packages/rs3-collision/src/regionCollision.ts";
import { WalkMap } from "../../packages/rs3-collision/src/walkMap.ts";
import { Index, MapSquareFile } from "../../packages/rs3-formats/src/archive.ts";
import { decodeNpcType, npcMenuOptions, npcMorphChild } from "../../packages/rs3-formats/src/npcType.ts";
import { decodeNxtTiles, NXT_GRID, TileFlag } from "../../packages/rs3-formats/src/tiles.ts";
import { DIRECTIONS as STEPS } from "../../packages/rs3-protocol/src/directions.ts";
import { FLYERS } from "../../packages/rs3-server/src/gameData.ts";
import type { Tile } from "../../packages/rs3-captures/src/transcript.ts";

/** `face` as the game names directions; `note` says what else there is to know about where it comes from. */
export interface Spawn extends Tile { id: number; walk: number; face?: string; note?: string }

await fetchAll([Index.Npcs, Index.Locs, Index.MapSquares], "maps, NPCs and locs"); // what follows reads without waiting
const mirror = new SyncMirror(cacheDir), { build } = PINNED_CACHE;
function remember<K, T>(read: (key: K) => T) {
  const known = new Map<K, T>();
  return (key: K) => { if (!known.has(key)) known.set(key, read(key)); return known.get(key)!; };
}

const group = remember((id: number) => mirror.groupFiles(Index.Npcs, id));
export const typeOf = remember((id: number) => { const data = group(id >> 7)?.get(id & 127); return data && decodeNpcType(data, build.major); });
/** Who stands there for someone without any variables, or else the first who ever does: many are only a shell for others. */
const shownOf = remember((id: number) => { const type = typeOf(id), child = type ? npcMorphChild(type) : -1; return child >= 0 ? typeOf(child) ?? type : type; });
export const nameOf = (id: number) => { const name = shownOf(id)?.name ?? typeOf(id)?.name; return name && name !== "null" ? name : null; };
const optionsOf = remember((id: number) => { const type = shownOf(id); return type ? npcMenuOptions(type).flatMap((o) => o ?? []) : []; });
export const fights = (id: number) => optionsOf(id).includes("Attack");
/** Somebody to deal with, of whom there is one. */
export const isPerson = (id: number) => !fights(id) && optionsOf(id).some((o) => /talk|trade|bank/i.test(o));
export const isShop = (id: number) => optionsOf(id).some((o) => /^(trade|shop|bank|exchange)$/i.test(o));

/** Whom the cache's own names call a thing of a holiday, a beach party or an anniversary, a pet, or a shape that players take; not the two druids beside their stone at Taverley, who stayed after Easter 2013. */
const PASSING = /xmas|easter|hween|valentine|birthday|anniversary|mtxbeach|^event\d|removal_event|_pet(_|$)|_follower$|(postbag|fairy)_transmog/, STAYED = /^easter13/;
const called = await cacheNames("npc");
export const isPassing = (id: number) => { const name = called.get(id) ?? ""; return PASSING.test(name) && !STAYED.test(name); };

/** Bits of op 119 (docs/formats/npcs.md §4.8). A shell does not have it: how its child moves counts. */
const WANDERS = 2, SWIMS = 4;
const movement = (id: number) => typeOf(id)?.movement ?? shownOf(id)?.movement ?? WANDERS;
export const stays = (id: number) => (movement(id) & WANDERS) === 0;
export const swims = (id: number) => (movement(id) & SWIMS) !== 0;

/** Op 125 counts from north, clockwise (docs/formats/npcs.md §4.8). */
const DIRECTIONS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const faceOf = (id: number) => DIRECTIONS[typeOf(id)?.respawnDirection ?? shownOf(id)?.respawnDirection ?? -1];

const allIds = () => [...mirror.refTable(Index.Npcs)!.groups.keys()].flatMap((g) => [...group(g)?.keys() ?? []].map((file) => (g << 7) | file));
/** Everybody who can be attacked. */
export const fighters = () => allIds().filter((id) => !typeOf(id)!.morph && fights(id));
/** The shells that show an NPC to some players. */
const shells = (() => {
  const found = new Map<number, number[]>();
  for (const id of allIds()) {
    const { morph } = typeOf(id)!;
    if (morph) for (const child of new Set([...morph.ids, morph.otherwise])) if (child >= 0) found.set(child, [...found.get(child) ?? [], id]);
  }
  return found;
})();
export const shellsOf = (id: number) => shells.get(id) ?? [];
/** The names an NPC ever has. */
export const namesOf = (id: number) => { const { morph } = typeOf(id) ?? {}; return new Set([id, ...morph ? [...morph.ids, morph.otherwise] : []].flatMap((i) => nameOf(i)?.toLowerCase() ?? [])); };

/**
 * File 2 of a map square: who stands on it, 4 bytes each, `level << 14 | x << 7 | y` and the id. Only some squares have it.
 * The level is the map file's, one higher than the plane one walks on wherever the map has a bridge, as in all of Canifis
 * and Daemonheim.
 */
const NPCS = 2, SQUARE = 64, ACROSS = 128;
export function cacheSpawns(): Spawn[] {
  return [...mirror.refTable(Index.MapSquares)!.groups].filter(([, { childIds }]) => [...childIds].includes(NPCS)).flatMap(([g]) => {
    const files = mirror.groupFiles(Index.MapSquares, g)!, data = files.get(NPCS)!, view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const upstairs = decodeNxtTiles(files.get(MapSquareFile.TilesNxt)!, build.major).levels[1]?.flags, isBridge = (x: number, y: number) => ((upstairs?.[(x + 1) * NXT_GRID + y + 1] ?? 0) & TileFlag.Bridge) !== 0;
    return Array.from({ length: data.length >> 2 }, (_, i) => {
      const at = view.getUint16(4 * i), id = view.getUint16(4 * i + 2), level = at >> 14, x = (at >> 7) & 63, y = at & 63;
      return { id, x: (g % ACROSS) * SQUARE + x, y: Math.floor(g / ACROSS) * SQUARE + y, plane: level && isBridge(x, y) ? level - 1 : level, walk: 0 };
    });
  });
}

const map = new WalkMap(), locs = remember((id: number) => mirror.groupFiles(Index.Locs, id)); // the same few on every square
const source: CollisionSource = { groupFiles: (index, id) => (index === Index.Locs ? locs(id) : mirror.groupFiles(index, id)) };
/** Whether the cache has a map square; from then on `map` knows it. */
const regionOf = remember((square: number) => {
  const region = buildRegionCollision(source, square >> 8, square & 255, build.major);
  if (region) map.add(region);
  return region;
});
const hasSquare = (square: number) => !!regionOf(square);
const squareAt = (x: number, y: number) => ((x >> 6) << 8) | (y >> 6);
export const isOnMap = ({ x, y }: Tile) => x >= 0 && y >= 0 && x >> 6 < ACROSS && y >> 6 < 256 && hasSquare(squareAt(x, y));
/** The tiles at most so far away, the nearest first. */
const around = remember((reach: number) => {
  const steps = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach);
  return steps.flatMap((dx) => steps.map((dy) => [dx, dy])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
});
const flies = (id: number) => FLYERS.test(nameOf(id) ?? "");
/** Whether an NPC can be there: a tile this near is free, or it flies or swims. Clerks stand on blocked ones: behind a counter, or amid several as at the Grand Exchange. */
const NEXT_TO = 1, AT_THE_COUNTER = 3;
export function fitsIn({ id, x, y, plane }: Spawn) {
  const tiles = around(isPerson(id) ? AT_THE_COUNTER : NEXT_TO).map(([dx, dy]) => ({ x: x + dx, y: y + dy, plane }));
  return flies(id) || tiles.filter(isOnMap).some(isFree) || (swims(id) && map.isWater(x, y));
}
/** Whether one that walks has room on all the tiles it covers, and a way to go: else it would be in a wall for good. */
function hasRoom({ id, x, y, plane }: Spawn) {
  const size = shownOf(id)?.size ?? 1, body = Array.from({ length: size * size }, (_, i) => ({ x: x + Math.floor(i / size), y: y + (i % size), plane }));
  return body.every((t) => isOnMap(t) && isFree(t)) && STEPS.some((_, direction) => body.every((t) => map.canStep(t.x, t.y, plane, direction)));
}
/** The nearest place with room for who walks: the older lists and the wiki are some tiles off for the big ones. Nothing if there is none within a step more than its size. People stay behind their counters. */
export function roomFor(s: Spawn): Spawn | undefined {
  if (stays(s.id) || isPerson(s.id) || swims(s.id) || flies(s.id) || hasRoom(s)) return s;
  const at = around((shownOf(s.id)?.size ?? 1) + 1).map(([dx, dy]) => ({ ...s, x: s.x + dx, y: s.y + dy })).find(hasRoom);
  return at && { ...at, note: `tile: no room at ${s.x},${s.y}` };
}
/** The tiles of a map square, by the level of its file; level 1 also says where its bridges are. */
const levelsOf = remember((square: number) => decodeNxtTiles(mirror.groupFiles(Index.MapSquares, ((square & 255) << 7) | (square >> 8))!.get(MapSquareFile.TilesNxt)!, build.major).levels);
const tileAt = (x: number, y: number) => ((x & 63) + 1) * NXT_GRID + (y & 63) + 1;
/** Whether there is something to stand on up there: a floor beside it, or what could be one, in a place with this many things around. The ground floor always is. */
const THINGS = 5, AROUND = 6;
export function hasFloor({ x, y, plane }: Tile) {
  if (!plane) return true;
  const square = squareAt(x, y), levels = levelsOf(square);
  for (let tileX = x - 1; tileX <= x + 1; tileX++) for (let tileY = y - 1; tileY <= y + 1; tileY++) {
    const i = tileAt(tileX, tileY), level = levels[plane + ((levels[1]?.flags[i] ?? 0) & TileFlag.Bridge ? 1 : 0)];
    if (squareAt(tileX, tileY) === square && level && (level.underlay[i] || level.overlay[i])) return true;
  }
  return regionOf(square)!.locs.filter((l) => l.plane === plane && Math.max(Math.abs(l.x - (x & 63)), Math.abs(l.y - (y & 63))) <= AROUND).length >= THINGS;
}
export const isFree = ({ x, y, plane }: Tile) => map.canStand(x, y, plane);
