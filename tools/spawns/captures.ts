// The NPCs of the project owner's own recordings of the live game, for tools/build-spawns.ts (docs/formats/captures.md §4).
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../../cache-service/src/pin.ts";
import { parseTranscript, partsOf, coverage, spawnOf, TEMPORARY_INDEX_MIN, VIEW_RADIUS, isNearIndexBoundary, type Capture, type ObservedNpc, type Tile } from "../../packages/rs3-captures/src/transcript.ts";
import { nameOf, stays, typeOf, type Spawn } from "./npcs.ts";

/** Who is there for some weeks only: the piles of snow of Christmas 2026, and a penguin spy, who is somewhere else every week. */
const SEASONAL = [30784, 30785, 30786, 30787, 30788, 30789, 30790, 30791, 30792, 30793, 14766];
/**
 * Worlds for players without membership. Nobody of the members' game is sent there, not even a shell that shows nobody: the same account gets
 * Chief Thief Robin on world 56 and not on 81, and Fort Forinthry is empty on 81 [C]. 81 is proven by its refusal at the Fort, 19 by who is missing [I].
 * A new one goes in here, or it would empty the world of everyone who is for members.
 */
const FREE_WORLDS = new Set([19, 81]);
/** Who was in view for so many ticks in all recordings together, and never took a step, stands still. MEASURED: who does walk never stood for more than 220 at a time, a handful for more than 100. */
const WATCHED = 250;
/** The tiles that one fishing spot goes to are at most so far apart. MEASURED: 3258,3158 and 3254,3181 in the swamp of Lumbridge. */
const SPOTS_APART = 24;
/**
 * Ticks of a recording that show a copy of the map, with the people of a quest: in a transcript its tiles look like the real ones. From the first to the last tick in it [C].
 * R13: the tutorial of this Christmas, then The Restless Ghost's graveyard, then Death's office and the City of Um in Necromancy!, until the quest is done.
 */
const COPIES: Record<string, [from: number, to: number][]> = { "R13": [[24, 124], [557, 593], [887, 2169]] };
/** A dungeon that each group gets to itself, in all recordings: whom its players meet there is not in the world. [C] R14 T60-T625. */
const isPrivate = ({ x, y }: Tile) => x >= 5248 && x < 5568 && y >= 8960 && y < 9280;
/** The tutorial island and its mine have their own file (tools/build-tutorial-spawns.ts). */
const isTutorial = ({ x, y }: Tile) => x >= 3648 && x < 3904 && y >= 4160 && y < 4352;

export const tileKey = ({ x, y, plane }: Tile) => `${x},${y},${plane}`;
const far = (a: Tile, b: Tile) => (a.plane === b.plane ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) : Infinity);
/** Each with another one, nearest first, of those that can go together. */
export function pairs<A, B>(as: readonly A[], bs: readonly B[], apart: (a: A, b: B) => number): [A, B][] {
  const all = as.flatMap((a) => bs.flatMap((b) => { const d = apart(a, b); return Number.isFinite(d) ? [{ a, b, d }] : []; })).sort((p, q) => p.d - q.d), done = new Set<A | B>();
  return all.flatMap(({ a, b }) => { if (done.has(a) || done.has(b)) return []; done.add(a); done.add(b); return [[a, b] as [A, B]]; });
}

/** For how many ticks a tile was in view. */
const ticksNear = ({ path, ticks }: Capture, at: Tile) => path.reduce((sum, t, i) => sum + (far(t, at) <= VIEW_RADIUS ? (path[i + 1]?.tick ?? ticks) - t.tick : 0), 0);

/** The tiles someone saw: only on the planes they walked on. Those of other planes come rarely: ten recordings beside Lumbridge Castle never show its duke. */
function seenFrom(steps: Capture["path"], radius = VIEW_RADIUS) {
  const tiles = new Set<string>();
  for (const plane of new Set(steps.map((t) => t.plane))) for (const tile of coverage(steps.filter((t) => t.plane === plane), radius)) tiles.add(`${tile},${plane}`);
  return tiles;
}

/**
 * Who the recordings show, how far each kind walks, and who was watched for long and never did (`still`). `seen` is every tile that was in view on a
 * members' world, `seenAtAll` on any: those of a free one prove the absence only of who exists on free worlds (`onFree` are those seen on one).
 * A later recording replaces what an earlier one saw of the same tiles, within the same limits; who may have been just out of its view stays.
 */
export function fromCaptures(dirs: readonly string[]) {
  const files = dirs.flatMap((d) => fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith(".txt")).map((f) => path.join(d, f)) : []).sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  const captures = files.flatMap((file) => {
    const stem = path.basename(file, ".txt"), copies = COPIES[stem] ?? [];
    return partsOf(fs.readFileSync(file, "utf8"), (tick, at) => !(at && isPrivate(at)) && !copies.some(([from, to]) => tick >= from && tick <= to)).map((part) => ({ stem, c: parseTranscript(part) }));
  }).filter(({ c }) => c.path.length);
  const isStatic = (n: ObservedNpc) => n.index < TEMPORARY_INDEX_MIN && !isTutorial(n.first) && !SEASONAL.includes(n.id);

  /** How far each kind walks from its spawn: as far as the widest walker of that name did in any capture. */
  const ranges = new Map<string | null, number>();
  for (const { c } of captures) for (const n of c.npcs.filter(isStatic)) {
    const name = nameOf(n.id);
    if (name && n.moved && !stays(n.id)) ranges.set(name, Math.max(ranges.get(name) ?? 0, spawnOf(n).walk));
  }
  const homes = [...new Map(captures.flatMap(({ c }) => c.npcs.filter((n) => isStatic(n) && n.home).map((n) => [JSON.stringify([n.id, n.home]), { id: n.id, at: n.home! }]))).values()];

  const isFreeWorld = ({ world }: Capture) => FREE_WORLDS.has(world ?? 0), onFree = new Set(captures.flatMap(({ c }) => (isFreeWorld(c) ? c.npcs.filter(isStatic).map((n) => n.id) : [])));
  const kinds = Map.groupBy(captures.flatMap(({ c }) => c.npcs.filter(isStatic)), (n) => n.id), still = new Set([...kinds].filter(([, all]) => !all.some((n) => n.moved) && all.reduce((sum, n) => sum + n.watched, 0) >= WATCHED).map(([id]) => id));

  /** Fishing spots: who can't walk and was seen on several tiles. All tiles of each kind. */
  const spots = new Map([...kinds].filter(([id, all]) => stays(id) && all.some((n) => n.seen.length > 1)).map(([id, all]) => [id, [...new Map(all.flatMap((n) => n.seen.map(({ x, y, plane }) => [tileKey({ x, y, plane }), { x, y, plane }]))).values()]]));

  /**
   * The index of each in the recordings so far, by build and whether the world is free. It tells who is the same one: MEASURED on build 952.1 from 8 to 14 December, an index seen
   * again was the same id on all members' worlds (516 times) and on all free ones (1058 times), though the two have different indices for one NPC.
   */
  const indices = new Map<Spawn, Map<string, number>>();
  let spawns: Spawn[] = [];
  const seen = new Set<string>(), seenAtAll = new Set<string>();
  for (const { stem, c } of captures) {
    const { major, minor } = c.build ?? {}, { build } = PINNED_CACHE;
    if (major !== build.major || minor !== build.minor) console.warn(`${stem}: captured on ${major}.${minor}, the pinned cache is ${build.major}.${build.minor}`);
    const doubtful = c.npcs.filter((n) => isNearIndexBoundary(n.index)).length;
    if (doubtful) console.warn(`${stem}: ${doubtful} NPC indices near ${TEMPORARY_INDEX_MIN}; static/temporary split may be wrong`);
    const here = c.npcs.filter((n) => isStatic(n) && typeOf(n.id)), steps = c.path.filter((t) => !isTutorial(t)), view = seenFrom(steps), inner = seenFrom(steps, VIEW_RADIUS - 2);
    for (const tile of view) { seenAtAll.add(tile); if (!isFreeWorld(c)) seen.add(tile); }
    const rangeOf = ({ id, walk = 0 }: { id: number; walk?: number }) => Math.max(walk, ranges.get(nameOf(id)) ?? 0);
    // who walks, and never had all of their range in view at once, may have been in the rest of it: the patrol of Al Kharid's palace, or two of the five giant spiders beside Lumbridge, which were 33 tiles off
    const maybeOut = (s: Spawn) => s.walk > 0 && !steps.some((t) => far(t, s) + rangeOf(s) <= VIEW_RADIUS);
    // and a fishing spot is on another of its tiles, unless somebody looked for long
    const maybeAway = (s: Spawn) => spots.has(s.id) && ticksNear(c, s) < WATCHED;
    const older = spawns.filter((s) => !view.has(tileKey(s)) || (isFreeWorld(c) && !onFree.has(s.id)) || maybeOut(s) || maybeAway(s)), outside = new Set(spawns.filter((s) => !view.has(tileKey(s))));
    // one whose spawn tile another capture showed: the nearest of its kind that was never out of its range of there
    const elsewhere = homes.filter(({ id, at }) => !here.some((n) => n.id === id && n.home && far(n.home, at) === 0)), homeless = here.filter((n) => !n.home);
    for (const [home, n] of pairs(elsewhere, homeless, (h, n) => (h.id === n.id && n.seen.every((t) => far(h.at, t) <= rangeOf(n)) ? far(h.at, spawnOf(n)) : Infinity))) n.home = home.at;
    // who each one seen here was in the older recordings: by its index, or else the nearest of its kind, of those just outside the view only one at its edge. Either tile can be as far from their own as they walk. Who is left over of those that may have been out of view stays
    const atEdge = new Set(here.filter((n) => n.seen.some((t) => !inner.has(tileKey(t)))));
    const reachOf = (s: Spawn, n: ObservedNpc) => (spots.has(s.id) ? SPOTS_APART : !outside.has(s) ? rangeOf(s) + rangeOf({ id: n.id, walk: spawnOf(n).walk }) : atEdge.has(n) ? rangeOf(n) : -1);
    const list = `${major}.${minor} ${isFreeWorld(c) ? "free" : "members"}`, known = (s: Spawn) => indices.get(s)?.get(list);
    const replaced = new Map(pairs(here, spawns, (n, s) => {
      if (s.id !== n.id || (known(s) ?? n.index) !== n.index) return Infinity;
      const apart = far(s, spawnOf(n));
      return known(s) !== undefined ? -1 : apart <= reachOf(s, n) ? apart : Infinity;
    })), same = new Set(replaced.values());
    const before = spawns.length;
    spawns = older.filter((s) => !same.has(s));
    // the tile of a spot that is kept was seen without it: it goes to one that was out of view, if there is any, and never where another is
    const isTaken = (t: Tile, but: Spawn) => here.some((n) => far(n.first, t) === 0) || spawns.some((s) => s !== but && far(s, t) === 0);
    for (const s of spawns) if (spots.has(s.id) && view.has(tileKey(s))) {
      const free = spots.get(s.id)!.filter((t) => far(t, s) <= SPOTS_APART && !isTaken(t, s)).sort((a, b) => Number(view.has(tileKey(a))) - Number(view.has(tileKey(b))) || far(a, s) - far(b, s))[0];
      if (free && (!view.has(tileKey(free)) || isTaken(s, s))) Object.assign(s, { x: free.x, y: free.y });
    }
    console.log(`${stem}${isFreeWorld(c) ? " (free world)" : ""}: ${here.length} NPCs, ${before - spawns.length} of older recordings replaced, ${view.size} tiles in view`);
    for (const n of here) {
      const { walk, ...at } = spawnOf(n), off = (t: Tile) => Math.hypot(t.x - at.x, t.y - at.y);
      // the middle of where it walked can be in a wall or, for a duck, on land: the nearest tile it was seen on is not
      if (!n.home && n.moved) Object.assign(at, n.seen.reduce((best, t) => (off(t) < off(best) ? t : best)));
      const spawn: Spawn = { id: n.id, ...at, walk, face: n.spawnAngle ?? undefined, note: stem };
      indices.set(spawn, new Map([...indices.get(replaced.get(n)!) ?? [], [list, n.index]]));
      spawns.push(spawn);
    }
  }
  return { spawns, seen, seenAtAll, onFree, still, ranges };
}
