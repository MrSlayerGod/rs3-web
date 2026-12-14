import { test } from "node:test";
import assert from "node:assert/strict";
import { excavation } from "../src/archaeology.ts";
import { energyFor, enrichedMemories, enrichedPoints } from "../src/divination.ts";
import { growsAt, isGrowthTick } from "../src/farming.ts";

test("focus gives experience at 1%, more and precision at 40%, and a material at 100%", () => {
  assert.deepEqual([0, 1, 39, 40, 99].map((focus) => { const { xp, precision, material } = excavation(focus, 50); return [xp, precision, material]; }), [[1, 1, false], [1.1, 1, false], [1.1, 1, false], [1.2, 1.1, false], [1.2, 1.1, false]]);
  assert.deepEqual([1, 42, 43, 81, 82, 100, 101, 120].map((level) => excavation(100, level).precision), [2, 2, 3, 3, 4, 4, 5, 5]);
  assert.deepEqual(excavation(100, 50), { xp: 1.2, precision: 3, material: true, focus: 60 });
});

test("energy by level, to its ends", () => {
  assert.deepEqual([1, 44, 45, 74, 75, 120].map((level) => [energyFor(level, () => 0), energyFor(level, () => 0.9999)]), [[1, 3], [1, 3], [2, 3], [2, 3], [3, 3], [3, 3]]);
});

test("a chance over 100% is one enriched memory and a chance of another", () => {
  assert.deepEqual([38, 39, 58, 59, 78, 79, 98, 99].map(enrichedPoints), [0, 2, 2, 4, 4, 7, 7, 10]);
  assert.deepEqual([[150, 0.49], [150, 0.5], [100, 0], [30, 0.29], [30, 0.3]].map(([percent, roll]) => enrichedMemories(percent, () => roll)), [2, 1, 1, 1, 0]);
});

const at = (day: number, hours: number, minutes: number, seconds = 0) => Date.UTC(1970, 0, 1 + day, hours, minutes, seconds);
test("plants grow in the windows of the wiki's table", () => {
  assert.ok([[10, 0, 10], [20, 13, 40], [40, 11, 20], [80, 10, 40], [160, 2, 40], [160, 21, 20]].every(([cycle, h, m]) => growsAt(cycle, at(20000, h, m)) && growsAt(cycle, at(20000, h, m + 4, 59)) && !growsAt(cycle, at(20000, h, m + 5))));
  const starts = (cycle: number, days: number) => Array.from({ length: days }, (_, day) => Array.from({ length: 288 }, (_, i) => i * 5).filter((m) => growsAt(cycle, at(day, 0, m))).map((m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`));
  assert.deepEqual(starts(320, 2), [["0:00", "5:20", "10:40", "16:00", "21:20"], ["2:40", "8:00", "13:20", "18:40"]]);
  assert.deepEqual(starts(640, 4), [["0:00", "10:40", "21:20"], ["8:00", "18:40"], ["5:20", "16:00"], ["2:40", "13:20"]]);
  assert.ok(growsAt(5, at(3, 7, 33)));
});

test("a growth tick comes every 500 ticks, and not on entering", () => {
  assert.deepEqual([0, 499, 500, 501, 1000].map(isGrowthTick), [false, false, true, false, true]);
});
