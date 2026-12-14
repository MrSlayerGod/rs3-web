import { canReach } from "../../rs3-collision/src/reach.ts";
import { footprint, type PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import { DIRECTIONS } from "../../rs3-protocol/src/index.ts";
import { hasOption, type Ground } from "./ground.ts";
import { definitions } from "./definitions.ts";

const UP = /^(climb|walk)[- ]?up$/i, DOWN = /^(climb|walk)[- ]?down$/i, BOTH = /^climb$/i;
const TOP = /^climb[- ]?(to[- ])?top( floor)?$/i, BOTTOM = /^climb[- ]?(to[- ])?bottom( floor)?$/i;

/** Cellars and dungeons lie this far north of what is above them. */
const UNDERGROUND = 6400;
/** The two ends of a ladder or staircase are at most this far apart. */
const SHIFT = 4;

export interface Tile { x: number; y: number; plane: number }
export interface PassageEnd extends Tile { id: number; aliases?: number[] }
export interface Passage { place: string; from: PassageEnd; to: PassageEnd; option: string; oneWay?: boolean; note?: string }
export const passages = definitions<Passage>("wiki/passages");
const matches = (end: PassageEnd, loc: PlacedLoc) => end.x === loc.x && end.y === loc.y && end.plane === loc.plane && [end.id, ...end.aliases ?? []].includes(loc.id);

/** What data/rs3/wiki/passages.json has for a loc where it stands, also while it is open. */
export const passageFrom = (loc: PlacedLoc) => passages.find((row) => matches(row.from, loc));

export const isClimb = (option: string) => [UP, DOWN, TOP, BOTTOM].some((o) => o.test(option));

/**
 * Where someone ends up who climbs a ladder or staircase: beside its other end, as near as possible to where they
 * were. "loading" while the map there is on its way; null when it leads nowhere we know of.
 */
export function climb(ground: Ground, from: Tile, loc: PlacedLoc, option: string): Tile | "loading" | null {
  const direction = UP.test(option) || TOP.test(option) ? 1 : -1;
  let end = otherEnd(ground, loc, direction);
  if (TOP.test(option) || BOTTOM.test(option)) {
    for (let next = end; next && next !== "loading"; next = otherEnd(ground, next, direction)) end = next;
  }
  return end && end !== "loading" ? landing(ground, from, end) : end;
}

function otherEnd(ground: Ground, loc: PlacedLoc, direction: 1 | -1): PlacedLoc | "loading" | null {
  const passage = passages.find((r) => matches(r.from, loc) && (UP.test(r.option) ? 1 : -1) === direction);
  if (passage) {
    const end = passage.to;
    if (!ground.ready(end.x, end.y)) { ground.loadAround(end.x, end.y); return "loading"; }
    // A known exception never falls through to a coincidental ladder when its endpoint is absent.
    return ground.map.near(end.x, end.y, end.plane, 0).find((l) => matches(end, l)) ?? null;
  }
  const back = direction > 0 ? DOWN : UP;
  const at = (y: number, plane: number) => ground.map.near(loc.x, y, plane, SHIFT)
    .filter((l) => hasOption(ground.config(l.id), back) || hasOption(ground.config(l.id), BOTH))
    .sort((a, b) => gap(a, loc.x, y) - gap(b, loc.x, y))[0] ?? null;
  const direct = at(loc.y, loc.plane + direction);
  if (direct) return direct;
  const y = loc.y - direction * UNDERGROUND; // up is south, down is north
  if (loc.plane !== 0 || y < 0) return null;
  if (!ground.ready(loc.x, y)) { ground.loadAround(loc.x, y); return "loading"; }
  return at(y, 0);
}

const gap = (l: PlacedLoc, x: number, y: number) => Math.abs(l.x - x) + Math.abs(l.y - y);

/** Who can walk over fewer tiles than this from where they arrive, stands on the sealed side of long stairs: a ledge or a gap behind them. */
export const POCKET = 16;

/** The nearest tile beside the other end, but none from which one gets nowhere while another side of it is open. DERIVED from the map: the live game's own tile is known for none of them. */
function landing(ground: Ground, from: Tile, loc: PlacedLoc): Tile | null {
  const [w, h] = footprint(loc), sides = ground.config(loc.id)?.closedSides;
  const y0 = Math.abs(from.y - loc.y) > UNDERGROUND / 2 ? from.y + Math.sign(loc.y - from.y) * UNDERGROUND : from.y;
  const tiles: (Tile & { gap: number })[] = [];
  for (let x = loc.x - 1; x <= loc.x + w; x++) for (let y = loc.y - 1; y <= loc.y + h; y++) {
    if (ground.map.canStand(x, y, loc.plane) && canReach(ground.map, x, y, loc.plane, loc, sides)) tiles.push({ x, y, plane: loc.plane, gap: (x - from.x) ** 2 + (y - y0) ** 2 });
  }
  tiles.sort((a, b) => a.gap - b.gap);
  const best = tiles.find((tile) => roomFrom(ground, tile, POCKET) >= POCKET) ?? tiles[0];
  return best ? { x: best.x, y: best.y, plane: best.plane } : null;
}

/** Over how many tiles one can walk from a tile without opening anything, counted up to `most`. */
export function roomFrom({ map }: Ground, { x, y, plane }: Tile, most: number): number {
  const tiles: [number, number][] = [[x, y]], seen = new Set([`${x},${y}`]);
  for (let i = 0; i < tiles.length && tiles.length < most; i++) DIRECTIONS.forEach(([dx, dy], direction) => {
    const [fromX, fromY] = tiles[i], key = `${fromX + dx},${fromY + dy}`;
    if (seen.has(key) || !map.canStep(fromX, fromY, plane, direction)) return;
    seen.add(key); tiles.push([fromX + dx, fromY + dy]);
  });
  return tiles.length;
}
