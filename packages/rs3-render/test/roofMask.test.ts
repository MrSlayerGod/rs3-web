import { test } from "node:test";
import assert from "node:assert/strict";
import { RoofMask } from "../src/roofMask.ts";

test("an open building loses what is above the player's floor, bit by bit, and gets it back", () => {
  const roofs = new RoofMask();
  roofs.set([{ x: 3208, y: 3214 }], 0);
  roofs.update(50);
  assert.equal(roofs.hides(3208, 3214, 1), false); // still fading
  roofs.update(200);
  assert.equal(roofs.hides(3208, 3214, 1), true);
  assert.equal(roofs.hides(3208, 3214, 0), false);
  assert.equal(roofs.hides(3209, 3214, 1), false);
  roofs.set([], 0);
  roofs.update(200);
  assert.equal(roofs.hides(3208, 3214, 1), false);
});
