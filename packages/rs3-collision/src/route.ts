import { DIRECTIONS } from "../../rs3-protocol/src/directions.ts";
import type { WalkMap } from "./walkMap.ts";

/** Searched area: this many tiles to each side of the start. */
const REACH = 64, SIZE = REACH * 2;
/** An unreachable target is replaced by the nearest reachable tile at most this far from it. */
const NEAR = 10;
const UNSEEN = -1;

/**
 * Shortest walk from a tile to a target, as directions (indices into DIRECTIONS). When the target cannot be
 * reached, the walk goes to the reachable tile nearest to it; empty when there is none or it is the start.
 * `arrived` replaces the target tile as the goal: the nearest tile it accepts, e.g. any from which a door can be used.
 */
export function findRoute(map: WalkMap, fromX: number, fromY: number, plane: number, toX: number, toY: number,
  arrived: (x: number, y: number) => boolean = (x, y) => x === toX && y === toY): number[] {
  const baseX = fromX - REACH, baseY = fromY - REACH;
  const cameBy = new Int8Array(SIZE * SIZE).fill(UNSEEN);
  const distance = new Uint16Array(SIZE * SIZE);
  const queue = new Uint16Array(SIZE * SIZE);
  const start = REACH * SIZE + REACH;
  // a target outside the searched area counts as its nearest edge
  const targetX = Math.min(SIZE - 1, Math.max(0, toX - baseX)), targetY = Math.min(SIZE - 1, Math.max(0, toY - baseY));
  let head = 0, tail = 0, end = UNSEEN;
  cameBy[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const at = queue[head++], x = Math.floor(at / SIZE), y = at % SIZE;
    if (arrived(baseX + x, baseY + y)) { end = at; break; }
    for (let d = 0; d < DIRECTIONS.length; d++) {
      const nx = x + DIRECTIONS[d][0], ny = y + DIRECTIONS[d][1], next = nx * SIZE + ny;
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || cameBy[next] !== UNSEEN || !map.canStep(baseX + x, baseY + y, plane, d)) continue;
      cameBy[next] = d;
      distance[next] = distance[at] + 1;
      queue[tail++] = next;
    }
  }
  if (end === UNSEEN) end = nearest();
  const route: number[] = [];
  for (let at = end; at !== UNSEEN && at !== start;) {
    const d = cameBy[at];
    route.push(d);
    at -= DIRECTIONS[d][0] * SIZE + DIRECTIONS[d][1];
  }
  return route.reverse();

  /** Closest seen tile to the target, the shorter walk winning a tie. */
  function nearest() {
    let best = UNSEEN, bestGap = Infinity;
    for (let x = Math.max(0, targetX - NEAR); x <= Math.min(SIZE - 1, targetX + NEAR); x++) {
      for (let y = Math.max(0, targetY - NEAR); y <= Math.min(SIZE - 1, targetY + NEAR); y++) {
        const at = x * SIZE + y, gap = (x - targetX) ** 2 + (y - targetY) ** 2;
        if (cameBy[at] === UNSEEN || gap > bestGap || (gap === bestGap && distance[at] >= distance[best])) continue;
        best = at; bestGap = gap;
      }
    }
    return best;
  }
}
