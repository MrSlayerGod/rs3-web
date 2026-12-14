import { footprint, sideOffset, type PlacedLoc, type WalkMap } from "./walkMap.ts";

/**
 * Whether someone on a tile can use a loc from there, as the classic client decides it.
 * `closedSides` are the sides it cannot be used from (loc config opcode 69: 1 north, 2 east, 4 south, 8 west,
 * before the loc is turned), e.g. the back of a staircase.
 */
export function canReach(map: WalkMap, x: number, y: number, plane: number, loc: PlacedLoc, closedSides = 0): boolean {
  if (plane !== loc.plane) return false;
  const [w, h] = footprint(loc);
  if (x >= loc.x && x < loc.x + w && y >= loc.y && y < loc.y + h) return true;
  if (loc.type <= 3) {
    // a wall: from its own tile, from across it, or along it when nothing stands between
    const [ox, oy] = sideOffset(loc.rotation), dx = x - loc.x, dy = y - loc.y;
    if (dx === ox && dy === oy) return true;
    return dx * ox + dy * oy === 0 && Math.abs(dx) + Math.abs(dy) === 1 && !wallTowards(map, x, y, plane, -dx, -dy);
  }
  const dx = x < loc.x ? 1 : x >= loc.x + w ? -1 : 0, dy = y < loc.y ? 1 : y >= loc.y + h ? -1 : 0;
  if (dx && dy) return false; // diagonal
  if ((dx > 0 ? loc.x - x : dx < 0 ? x - loc.x - w + 1 : dy > 0 ? loc.y - y : y - loc.y - h + 1) !== 1) return false;
  const closed = ((closedSides << loc.rotation) | (closedSides >> (4 - loc.rotation))) & 15;
  const standingOn = dx > 0 ? 8 : dx < 0 ? 2 : dy > 0 ? 4 : 1;
  return !(closed & standingOn) && !wallTowards(map, x, y, plane, dx, dy);
}

function wallTowards(map: WalkMap, x: number, y: number, plane: number, dx: number, dy: number) {
  return map.hasWall(x, y, plane, [0, 1, 2, 3].find((side) => sideOffset(side)[0] === dx && sideOffset(side)[1] === dy)!);
}
