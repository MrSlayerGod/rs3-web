import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeAt } from "../src/minimap.ts";

test("a hint off the map stops at the map's edge, which for a square map is further away in the corners", () => {
  const map = { x: 0, y: 0, width: 200, height: 200 }, stop = (right: number, down: number, round: boolean) => { const edge = edgeAt(map, right, down, round); return [right * edge, down * edge]; };
  const [side] = stop(500, 0, false);
  assert.ok(side > 80 && side <= 100);
  assert.deepEqual(stop(500, -500, false), [side, -side]);
  const [x, y] = stop(500, -500, true);
  assert.ok(Math.abs(Math.hypot(x, y) - side) < 1e-9);
  assert.ok(edgeAt(map, 20, 20, false) > 1, "near enough to be on the map");
});
