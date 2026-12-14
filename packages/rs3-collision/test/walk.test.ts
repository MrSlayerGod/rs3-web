import { test } from "node:test";
import assert from "node:assert/strict";
import { DIRECTIONS } from "../../rs3-protocol/src/directions.ts";
import type { CollisionLoc, RegionCollision } from "../src/regionCollision.ts";
import { findRoute } from "../src/route.ts";
import { WalkMap } from "../src/walkMap.ts";

const [WEST, EAST, SOUTH, NORTH, , SE, NW, NE] = [0, 1, 2, 3, 4, 5, 6, 7];
const planes = () => [0, 1, 2, 3].map(() => new Uint8Array(4096));
const loc = (p: Partial<CollisionLoc>): CollisionLoc => ({ id: 1, x: 0, y: 0, plane: 0, level: 0, type: 0, rotation: 0, sizeX: 1, sizeY: 1, solid: true, impenetrable: true, clippedDecoration: false, ...p });
function region(locs: CollisionLoc[], blocked: [number, number][] = [], regionX = 1): RegionCollision {
  const b = planes();
  for (const [x, y] of blocked) b[0][x * 64 + y] = 1;
  return { regionX, regionY: 1, blocked: b, roofed: planes(), water: new Uint8Array(4096), locs, missingLocs: [] };
}
/** Coordinates in tests are local to region 1,1. */
const at = (v: number) => v + 64;
function mapOf(...regions: RegionCollision[]) { const m = new WalkMap(); regions.forEach((r) => m.add(r)); return m; }
const can = (m: WalkMap, x: number, y: number, d: number) => m.canStep(at(x), at(y), 0, d);
function walk(m: WalkMap, from: [number, number], to: [number, number]) {
  const route = findRoute(m, at(from[0]), at(from[1]), 0, at(to[0]), at(to[1]));
  let [x, y] = from;
  for (const d of route) { assert.ok(can(m, x, y, d), `step from ${x},${y}`); x += DIRECTIONS[d][0]; y += DIRECTIONS[d][1]; }
  return { length: route.length, end: [x, y] };
}

test("a wall blocks the crossing from both sides and diagonals around it, nothing else", () => {
  for (const [rotation, across, dx, dy] of [[0, WEST, -1, 0], [1, NORTH, 0, 1], [2, EAST, 1, 0], [3, SOUTH, 0, -1]]) {
    const m = mapOf(region([loc({ x: 10, y: 10, rotation })]));
    const back = [EAST, WEST, NORTH, SOUTH][across];
    assert.ok(!can(m, 10, 10, across) && !can(m, 10 + dx, 10 + dy, back), `rotation ${rotation}`);
    assert.equal(DIRECTIONS.filter((_, d) => can(m, 10, 10, d)).length, 5, "the wall side and its two diagonals");
  }
});

test("corner pillars block only their diagonal; an L wall blocks two sides", () => {
  const corner = mapOf(region([loc({ x: 10, y: 10, type: 1, rotation: 0 })]));
  assert.deepEqual([NW, NORTH, WEST, NE].map((d) => can(corner, 10, 10, d)), [false, true, true, true]);
  assert.ok(!can(corner, 9, 11, SE));
  const ell = mapOf(region([loc({ x: 10, y: 10, type: 2, rotation: 3 })]));
  assert.deepEqual([WEST, EAST, SOUTH, NORTH].map((d) => can(ell, 10, 10, d)), [false, true, false, true]);
});

test("objects cover their turned footprint, blocked floor and decoration stop, walkable locs do not", () => {
  const m = mapOf(region([loc({ x: 10, y: 10, type: 10, rotation: 1, sizeX: 1, sizeY: 3 }), loc({ x: 20, y: 20, type: 22, solid: false, clippedDecoration: true }), loc({ x: 30, y: 30, type: 10, solid: false })], [[40, 40]]));
  assert.deepEqual([10, 11, 12, 13].map((x) => can(m, x, 9, NORTH)), [false, false, false, true]);
  assert.ok(can(m, 10, 11, NORTH));
  assert.deepEqual([[20, 19], [30, 29], [40, 39]].map(([x, y]) => can(m, x, y, NORTH)), [false, true, false]);
});

test("regions that are not loaded cannot be entered, and walls on a border count for both regions", () => {
  const border = region([loc({ x: 63, y: 5, rotation: 2 })]);
  const m = mapOf(border);
  assert.ok(!can(m, 63, 6, EAST), "unloaded neighbour");
  m.add(region([], [], 2));
  assert.deepEqual([can(m, 63, 6, EAST), can(m, 63, 5, EAST), can(m, 64, 5, WEST)], [true, false, false]);
});

test("routes are shortest, go around walls, and end nearest to an unreachable target", () => {
  const free = mapOf(region([]));
  assert.deepEqual(walk(free, [10, 10], [15, 12]), { length: 5, end: [15, 12] });
  assert.deepEqual(walk(free, [10, 10], [10, 10]), { length: 0, end: [10, 10] });
  const wall = mapOf(region(Array.from({ length: 11 }, (_, i) => loc({ x: 20, y: 5 + i, rotation: 0 }))));
  assert.deepEqual(walk(wall, [19, 10], [20, 10]).end, [20, 10]);
  assert.ok(walk(wall, [19, 10], [20, 10]).length > 10);
  const barrel = mapOf(region([loc({ x: 30, y: 30, type: 10 })]));
  assert.deepEqual(walk(barrel, [25, 30], [30, 30]), { length: 4, end: [29, 30] });
  assert.deepEqual(walk(free, [10, 10], [300, 10]).end, [63, 10], "far away: as far as the map goes");
});
