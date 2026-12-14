import { footprint, type PlacedLoc, type WalkMap } from "../../rs3-collision/src/walkMap.ts";
import { canReach } from "../../rs3-collision/src/reach.ts";
import { apart, nearestTiles, type Actor, type Area, type Tile } from "./actor.ts";

/** What a player is told who can't get there. */
export const TOO_FAR = "I can't reach that!";

/** What a player is told whose item someone else took. From memory of the game: no recording has it. */
export const TAKEN = "Too late - it's gone!";

/** Something a player walks to, and what happens there. */
export interface Errand {
  /** where it is now; someone may walk on meanwhile */
  readonly target: Tile;
  /** looked at on the way */
  readonly who?: Actor;
  /** whether it is still there: someone else may have been first */
  valid(): boolean;
  /** what the player is told when it is not */
  readonly gone?: string;
  /** whether it can be done from this tile */
  reached(x: number, y: number): boolean;
  act(): void;
  /** Who attacks takes this way to the target, and begins on the very tick in which a step brings it in reach. MEASURED: T726, T929. */
  charge?(): number[];
}

/** Whether a tile is this near to a loc, whatever is in between. */
export function within(loc: PlacedLoc, tiles: number, x: number, y: number): boolean {
  const [width, height] = footprint(loc);
  return Math.max(loc.x - x, x - loc.x - width + 1, loc.y - y, y - loc.y - height + 1) <= tiles;
}

/** Whether someone on a tile stands next to an NPC or a player, not diagonally and with no wall between. */
export function beside(map: WalkMap, x: number, y: number, who: Actor): boolean {
  if (x >= who.x && x < who.x + who.size && y >= who.y && y < who.y + who.size) return false;
  const square = { x: who.x, y: who.y, plane: who.plane, type: 10, rotation: 0, sizeX: who.size, sizeY: who.size } as PlacedLoc;
  return canReach(map, x, y, who.plane, square);
}

/** Whether one can hit an NPC by hand, and it them. A blade reaches over a fence too, and diagonally (seen in the recording). */
export const atHand = (map: WalkMap, from: Tile, npc: Actor) => beside(map, from.x, from.y, npc) || (apart(from, npc) === 1 && canSee(map, from, npc));

/** Whether nothing that stops arrows and spells stands between two: walls, and objects one can't see over. Of who is bigger than a tile the nearest one counts. */
export function canSee(map: WalkMap, one: Area, other: Area): boolean {
  const [from, to] = nearestTiles(one, other);
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  const at = (i: number) => ({ x: Math.round(from.x + ((to.x - from.x) * i) / steps), y: Math.round(from.y + ((to.y - from.y) * i) / steps) });
  const near = map.near(from.x, from.y, from.plane, steps + 1).filter((l) => l.impenetrable);
  for (let i = 1; i <= steps; i++) {
    const a = at(i - 1), b = at(i);
    for (const l of near) {
      const crosses = l.type === 0 ? wallBetween(l, a, b) : l.type >= 9 && l.type <= 11 && i < steps && l.x <= b.x && b.x < l.x + l.sizeX && l.y <= b.y && b.y < l.y + l.sizeY;
      if (crosses) return false;
    }
  }
  return true;
}

/** Whether a straight wall stands on the side of one tile that faces the other. Rotations: 0 west, 1 north, 2 east, 3 south. */
function wallBetween(wall: PlacedLoc, a: { x: number; y: number }, b: { x: number; y: number }) {
  const [dx, dy] = [[-1, 0], [0, 1], [1, 0], [0, -1]][wall.rotation & 3];
  const across = (from: { x: number; y: number }, to: { x: number; y: number }) =>
    wall.x === from.x && wall.y === from.y && ((dx !== 0 && to.x - from.x === dx) || (dy !== 0 && to.y - from.y === dy));
  return across(a, b) || across(b, a);
}
