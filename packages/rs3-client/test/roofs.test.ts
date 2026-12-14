import { test } from "node:test";
import assert from "node:assert/strict";
import { Roofs } from "../src/roofs.ts";

test("only the building over the player, or between them and the camera, is opened", async () => {
  const roofed = [0, 1, 2, 3].map(() => new Uint8Array(64 * 64));
  const house = (from: number, to: number) => { for (let x = from; x < to; x++) for (let y = from; y < to; y++) roofed[0][x * 64 + y] = 1; };
  house(10, 14);
  house(30, 34);
  const roofs = new Roofs(async () => ({ roofed }) as never);
  const open = (from: [number, number], to: [number, number], plane = 0) => new Set(roofs.open({ x: from[0], y: from[1], plane }, { x: to[0], y: to[1] }).map(({ x, y }) => `${x},${y}`));
  open([1, 1], [2, 2]); // starts loading the region
  await new Promise((r) => setTimeout(r));
  const inside = open([11.5, 11.5], [11.5, 2.5]);
  assert.equal(inside.size, 36, "the house and a tile around it");
  assert.ok(inside.has("9,9") && inside.has("14,14") && !inside.has("30,30"));
  assert.deepEqual(open([11.5, 20.5], [11.5, 6.5]), inside, "behind the house");
  assert.equal(open([11.5, 20.5], [11.5, 30.5]).size, 0, "with the house further on");
  assert.equal(open([11.5, 20.5], [11.5, 6.5], 1).size, 0, "on the floor above");
});
