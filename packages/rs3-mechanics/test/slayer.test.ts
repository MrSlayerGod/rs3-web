import { test } from "node:test";
import assert from "node:assert/strict";
import { slayerPoints, weighted } from "../src/slayer.ts";

test("points for a streak, with the wiki's table of Jacquelyn and Vannaka", () => {
  const streaks = [1, 4, 5, 9, 10, 49, 50, 100];
  assert.deepEqual(streaks.map((n) => slayerPoints(1, n, true)), [0, 0, 1, 1, 5, 1, 15, 15]);
  assert.deepEqual(streaks.map((n) => slayerPoints(1, n, false)), [0, 0, 1, 1, 2, 1, 7, 7]);
  assert.deepEqual(streaks.map((n) => slayerPoints(2, n, true)), [0, 0, 2, 2, 10, 2, 30, 30]);
});

test("a pool gives each by its weight", () => {
  const pool = [{ name: "a", weight: 15 }, { name: "b", weight: 10 }], got = Array.from({ length: 25 }, (_, i) => weighted(pool, () => i / 25)!.name);
  assert.deepEqual([got.filter((n) => n === "a").length, got.filter((n) => n === "b").length], [15, 10]);
  assert.equal(weighted([], () => 0), undefined);
});
