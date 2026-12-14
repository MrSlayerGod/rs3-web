import assert from "node:assert/strict";
import test from "node:test";
import { floorOnRay, tilesWithGround, type LocFloor } from "../src/world/floorRay.ts";

/** A deck one tile high over x 10..12, y 5. */
const bridge = (over: Partial<LocFloor> = {}) => (x: number, y: number): LocFloor | null => (y === 5 && x >= 10 && x <= 12 ? { corners: [1, 1, 1, 1], solid: true, isSide: () => false, ...over } : null);
/** From 10 tiles south of the deck, towards a point of the ground behind it. */
const look = (x: number, y: number, floorAt: ReturnType<typeof bridge>) => {
  const from = { x: 11.5, y: -5, height: 8 }, length = Math.hypot(x - from.x, y - from.y, from.height);
  return floorOnRay(from, { x: (x - from.x) / length, y: (y - from.y) / length, height: -from.height / length }, length, floorAt);
};

test("a click on a deck is for the deck, not for the ground behind it", () => {
  assert.deepEqual(look(11.5, 7, bridge()), { x: 11, y: 5 });
  assert.deepEqual(look(13, 7, bridge()), { x: 12, y: 5 });
});

test("what is in front of a deck or far behind it is as without one", () => {
  assert.equal(look(11.5, 4, bridge()), null);
  assert.equal(look(11.5, 20, bridge()), null);
  assert.equal(look(20, 7, bridge()), null);
});

test("below the deck only its side counts, not what one sees through the arch", () => {
  assert.equal(look(11.5, 5.8, bridge()), null);
  assert.deepEqual(look(11.5, 5.8, bridge({ isSide: () => true })), { x: 11, y: 5 });
});

test("where heights alone do not tell, there is a floor when it is seen", () => {
  assert.equal(look(11.5, 7, bridge({ solid: false, isFloor: () => false })), null);
  assert.deepEqual(look(11.5, 7, bridge({ solid: false, isFloor: () => true })), { x: 11, y: 5 });
});

test("the tiles with ground are those that a triangle lies on", () => {
  // two triangles on 3200,3263 and one half of 3263,3200
  const ground = tilesWithGround([3200, 0, -3263, 3201, 0, -3263, 3200, 0, -3264, 3201, 0, -3264, 3263, 0, -3200, 3264, 0, -3200, 3263, 0, -3201], [0, 1, 2, 1, 3, 2, 4, 5, 6]);
  assert.deepEqual([...ground.keys()].filter((i) => ground[i]), [63, 63 * 64]);
});
