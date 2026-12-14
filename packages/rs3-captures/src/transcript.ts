/**
 * Reads an RSProx RS3 transcript (the text form of the project owner's own live-game captures; docs/formats/captures.md)
 * and extracts what a capture can tell us about the world: the local player's path, the area that was in view, and
 * the NPCs seen in it. Only facts are extracted; account data (names, stats) is ignored and never returned.
 */

export interface Tile { x: number; y: number; plane: number }

export interface ObservedNpc {
  /** server NPC index (per world session; only used to tell NPCs apart within one capture) */
  index: number;
  id: number;
  first: Tile & { tick: number };
  /** facing when added (north, north-east, ...), as the transcript states it */
  spawnAngle: string | null;
  /** bounding box of every position seen (adds, walks, runs, crawls, teleports) */
  min: Tile; max: Tile;
  /** every tile it was seen on */
  seen: Tile[];
  moved: boolean;
  /** for how many ticks it was in view, all times together */
  watched: number;
  /** where it came back after it had died, amid the view and looking south: that is its spawn tile (always the same one, 14 of 14) */
  home: Tile | null;
}

export interface Capture {
  build: { major: number; minor: number } | null;
  world: number | null;
  ticks: number;
  /** local player's positions, one per tick where the transcript states it */
  path: (Tile & { tick: number })[];
  npcs: ObservedNpc[];
}

/** NPCs are sent within this Chebyshev distance of the local player, on every plane (measured: docs/formats/captures.md §3). */
export const VIEW_RADIUS = 32;

const NPC = String.raw`npc=\(index=(\d+), id=\S+ \((\d+)\), coord=\((\d+), (\d+), (\d+)\)\)`;
const reNpcLine = new RegExp(String.raw`^\s*\[(add|del|walk|run|crawl|teleport|idle)\] ${NPC}(?:, newcoord=\((\d+), (\d+), (\d+)\))?(?:, spawnangle=([a-z-]+))?`);

/** Ticks after which all NPCs around a player who has just arrived were sent. */
const SETTLED = 5;
const chebyshev = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * The parts of a transcript whose ticks count, each a transcript of its own with the same header and the same numbers of ticks. Where a copy of the
 * map or a place of somebody's own begins and ends, the game sends everybody around anew, so each part is whole by itself.
 */
export function partsOf(text: string, counts: (tick: number, at: Tile | undefined) => boolean): string[] {
  const [header, ...ticks] = text.split(/^(?=\[\d+\]\s*$)/m), me = /^local player index: (\d+)/m.exec(header)?.[1];
  const tile = new RegExp(String.raw`player=\(index=${me}, name=[^,]*, coord=\((\d+), (\d+), (\d+)\)\)(?:, newcoord=\((\d+), (\d+), (\d+)\))?`);
  const parts: string[][] = [];
  let at: Tile | undefined, isOpen = false;
  for (const block of ticks) {
    const m = tile.exec(block);
    if (m) { const [x, y, plane] = (m[4] ? m.slice(4) : m.slice(1)).map(Number); at = { x, y, plane }; }
    const wasOpen = isOpen;
    if (!(isOpen = counts(Number(/\d+/.exec(block)![0]), at))) continue;
    if (!wasOpen) parts.push([header]);
    parts.at(-1)!.push(block);
  }
  return parts.map((part) => part.join(""));
}

export function parseTranscript(text: string): Capture {
  const lines = text.split(/\r?\n/);
  let build: Capture["build"] = null, world: number | null = null, me = -1, tick = -1;
  const path: Capture["path"] = [];
  const npcs = new Map<number, ObservedNpc>();
  /** the tick since when each is in view */
  const inView = new Map<ObservedNpc, number>();
  const leave = (n: ObservedNpc) => { n.watched += tick - (inView.get(n) ?? tick); inView.delete(n); };
  let rePlayer: RegExp | null = null;
  let inNpcInfo = false;
  /** Whether a tile has been well within view for a while, so that nobody could have walked there unseen; NPCs still arrive some ticks after the player does. */
  const inSight = (t: Tile) => {
    const before = path.findLastIndex((p) => p.tick <= tick - SETTLED);
    return before >= 0 && path.slice(before).every((p) => chebyshev(p, t) < VIEW_RADIUS - 2);
  };

  for (const line of lines) {
    let m: RegExpExecArray | null;
    if ((m = /^\[(\d+)\]\s*$/.exec(line))) { tick = +m[1]; inNpcInfo = false; continue; }
    if (tick < 0) {
      if ((m = /^version: (\d+)\.(\d+)/.exec(line))) build = { major: +m[1], minor: +m[2] };
      else if ((m = /^world: (\d+)/.exec(line))) world = +m[1];
      else if ((m = /^local player index: (\d+)/.exec(line))) {
        me = +m[1];
        rePlayer = new RegExp(String.raw`player=\(index=${me}, name=[^,]*, coord=\((\d+), (\d+), (\d+)\)\)(?:, newcoord=\((\d+), (\d+), (\d+)\))?`);
      }
      continue;
    }
    if (/^ {4}\[/.test(line)) inNpcInfo = /^ {4}\[npc_info/.test(line); // top-level packet of this tick
    if (rePlayer && (m = rePlayer.exec(line))) {
      const t = m[4] ? { x: +m[4], y: +m[5], plane: +m[6] } : { x: +m[1], y: +m[2], plane: +m[3] };
      path.push({ ...t, tick });
      continue;
    }
    if (!inNpcInfo || !(m = reNpcLine.exec(line))) continue;
    const [, kind, idx, id, x, y, p, nx, ny, np, angle] = m;
    const index = +idx;
    const at: Tile = { x: +x, y: +y, plane: +p };
    let n = npcs.get(index);
    // a removal says nothing new, and after a move to another instance its tile is in the old one's coordinates
    if (kind === "del") { if (n) leave(n); continue; }
    if (!n || (kind === "add" && n.id !== +id)) {
      // index reuse by a different NPC: keep the first; a later one under the same index gets a synthetic key
      if (n && n.id !== +id) { npcs.set(-npcs.size - 1, n); leave(n); }
      n = { index, id: +id, first: { ...at, tick }, spawnAngle: kind === "add" ? angle ?? null : null, min: { ...at }, max: { ...at }, seen: [], moved: false, watched: 0, home: null };
      npcs.set(index, n);
    }
    if (!inView.has(n)) inView.set(n, tick);
    if (kind === "add" && angle === "south" && inSight(at)) n.home = at;
    const seen = (t: Tile) => {
      if (!n!.seen.some((s) => s.x === t.x && s.y === t.y && s.plane === t.plane)) n!.seen.push(t);
      n!.min = { x: Math.min(n!.min.x, t.x), y: Math.min(n!.min.y, t.y), plane: Math.min(n!.min.plane, t.plane) };
      n!.max = { x: Math.max(n!.max.x, t.x), y: Math.max(n!.max.y, t.y), plane: Math.max(n!.max.plane, t.plane) };
    };
    seen(at);
    if (nx !== undefined) { const t = { x: +nx, y: +ny, plane: +np }; seen(t); if (t.x !== at.x || t.y !== at.y) n.moved = true; }
  }
  for (const n of [...inView.keys()]) leave(n);
  return { build, world, ticks: tick + 1, path, npcs: [...npcs.values()] };
}

/**
 * Static world NPCs vs temporary ones (pets, followers, quest/event instances, guides). The live server numbers world
 * spawns in blocks as areas load (first capture: blocks at 8,430, 21,430, 22,766 ... 24,246) and temporary NPCs far
 * higher (34,203 and up) [C first capture; I that the split is at half the 16-bit index space].
 */
export const TEMPORARY_INDEX_MIN = 32768;
/** Indices this close to the boundary make the split doubtful; the spawn builder warns about them. */
export const isNearIndexBoundary = (index: number) => Math.abs(index - TEMPORARY_INDEX_MIN) < 1024;

/** Tiles (any plane) that were within view at some tick; path points are joined so a missed tick leaves no hole, unless the player went too far for a walk. */
export function coverage(path: Capture["path"], radius = VIEW_RADIUS): Set<string> {
  const out = new Set<string>();
  const pts: Tile[] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[i], b = path[i + 1];
    pts.push(a);
    if (!b) continue;
    const steps = chebyshev(a, b);
    for (let s = 1; s < steps && steps <= radius; s++) pts.push({ x: Math.round(a.x + ((b.x - a.x) * s) / steps), y: Math.round(a.y + ((b.y - a.y) * s) / steps), plane: a.plane });
  }
  // add a square around each point; dedupe points first, since the player idles for many ticks
  const done = new Set<string>();
  for (const p of pts) {
    const k = `${p.x},${p.y}`;
    if (done.has(k)) continue;
    done.add(k);
    for (let dx = -radius; dx <= radius; dx++) for (let dy = -radius; dy <= radius; dy++) out.add(`${p.x + dx},${p.y + dy}`);
  }
  return out;
}

/** Half the side of the area an NPC was seen in: it walks at least so far from its spawn. */
const rangeOf = (n: ObservedNpc) => Math.ceil(Math.max(n.max.x - n.min.x, n.max.y - n.min.y) / 2);

/** The spawn tile of one observed NPC: where it came back, or where it stood if it never moved; else [I] the middle of its range. */
export function spawnOf(n: ObservedNpc): Tile & { walk: number } {
  const { x, y } = n.home ?? (n.moved ? { x: Math.round((n.min.x + n.max.x) / 2), y: Math.round((n.min.y + n.max.y) / 2) } : n.first);
  return { x, y, plane: n.first.plane, walk: n.moved ? Math.max(2, rangeOf(n)) : 0 };
}
