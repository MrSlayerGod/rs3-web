import { test } from "node:test";
import assert from "node:assert/strict";
import { canReach } from "../src/reach.ts";
import type { CollisionLoc } from "../src/regionCollision.ts";
import { WalkMap } from "../src/walkMap.ts";

const loc = (p: Partial<CollisionLoc>): CollisionLoc => ({ id: 1, x: 10, y: 10, plane: 0, level: 0, type: 0, rotation: 0, sizeX: 1, sizeY: 1, solid: true, impenetrable: true, clippedDecoration: false, ...p });
const planes = () => [0, 1, 2, 3].map(() => new Uint8Array(4096));
const mapOf = (...locs: CollisionLoc[]) => { const m = new WalkMap(); m.add({ regionX: 0, regionY: 0, blocked: planes(), roofed: planes(), water: new Uint8Array(4096), locs, missingLocs: [] }); return m; };
/** Tiles around 10,10 from which the loc can be used. */
function from(m: WalkMap, l: CollisionLoc, closed = 0) {
  const out: string[] = [];
  for (let x = 7; x <= 14; x++) for (let y = 7; y <= 14; y++) if (canReach(m, x, y, 0, l, closed)) out.push(`${x},${y}`);
  return out;
}

test("a door is used from both its sides and along its wall", () => {
  const door = loc({ rotation: 2 });
  assert.deepEqual(from(mapOf(door), door), ["10,10", "10,11", "10,9", "11,10"].sort((a, b) => from(mapOf(door), door).indexOf(a) - from(mapOf(door), door).indexOf(b)));
  const fenced = mapOf(door, loc({ id: 2, rotation: 1 }));
  assert.ok(!canReach(fenced, 10, 11, 0, door), "a wall in between");
});

test("an object is used from beside it, not diagonally, through a wall or from a closed side", () => {
  const stairs = loc({ type: 10, sizeX: 1, sizeY: 2, rotation: 1 }); // turned: covers 10,10 and 11,10
  const around = from(mapOf(stairs), stairs);
  assert.deepEqual(new Set(around), new Set(["10,10", "11,10", "9,10", "12,10", "10,9", "11,9", "10,11", "11,11"]));
  assert.ok(!from(mapOf(stairs, loc({ id: 2, x: 9, rotation: 2 })), stairs).includes("9,10"));
  // closed all round but south (1 north, 2 east, 8 west) before turning: only west is left once turned
  assert.deepEqual(new Set(from(mapOf(stairs), stairs, 11)), new Set(["10,10", "11,10", "9,10"]));
  assert.ok(!canReach(mapOf(stairs), 9, 10, 1, stairs), "other plane");
});

test("changing a loc keeps the walls that shared its tile", () => {
  const door = loc({ rotation: 0 }), wall = loc({ id: 2, rotation: 0 });
  const m = mapOf(door, wall);
  m.change([m.find(door)!], [loc({ x: 9, rotation: 1 })]);
  assert.ok(m.hasWall(10, 10, 0, 0), "the second wall still stands");
  assert.ok(m.hasWall(9, 10, 0, 1) && !m.hasWall(9, 10, 0, 3));
  m.change([m.find(wall)!], []);
  assert.ok(!m.hasWall(10, 10, 0, 0));
});
