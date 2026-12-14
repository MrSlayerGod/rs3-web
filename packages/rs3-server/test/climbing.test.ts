import { test } from "node:test";
import assert from "node:assert/strict";
import { WalkRegions } from "../../rs3-collision/src/walkRegions.ts";
import { climb, passages, POCKET, roomFrom } from "../src/climbing.ts";
import { options } from "./island.ts";
import { store } from "../../../tools/ui/cache.ts";
import { approach, approaches, checkPassages, isPocket } from "../../../tools/check-passages.ts";

test("every passage has both endpoints, valid options, standable approaches and safe landings; pairs have reverses", options, async () => {
  assert.equal((await checkPassages()).length, passages.length);
});

test("the seven wrong destinations use their verified exit, including one-way Stronghold escapes", options, async () => {
  const ground = new WalkRegions(store);
  for (const [id, x, y, direction, tx, ty, plane] of [
    [32015, 3117, 9754, 1, 3092, 3362, 0], [32015, 3069, 10256, 1, 3017, 3849, 0],
    [1765, 3017, 3849, -1, 3069, 10256, 0], [3617, 2809, 3194, -1, 2805, 9590, 3],
    [16078, 2017, 5210, 1, 1902, 5222, 0], [16048, 2309, 5240, 1, 3081, 3420, 0], [16048, 2350, 5215, 1, 3081, 3420, 0],
  ]) {
    await ground.loadAround(x, y); await ground.loadAround(tx, ty);
    const loc = ground.map.near(x, y, 0, 0).find((l) => l.id === id)!;
    const result = climb(ground, approach(ground, loc)!, loc, direction > 0 ? "Climb-up" : "Climb-down");
    assert.ok(result && result !== "loading");
    assert.equal(result.plane, plane); assert.ok(Math.abs(result.x - tx) <= 2 && Math.abs(result.y - ty) <= 2, JSON.stringify(result));
  }
});

test("Draynor's coffin stairs do not borrow the oil-can ladder, and a missing exception endpoint refuses", options, async () => {
  const ground = new WalkRegions(store); await ground.loadAround(3115, 3356); await ground.loadAround(3080, 9772);
  const loc = ground.map.near(3115, 3356, 0, 0).find((l) => l.id === 47643)!, start = approach(ground, loc)!;
  const result = climb(ground, start, loc, "Walk-down"); assert.ok(result && result !== "loading" && result.x < 3090 && result.y > 9770);
  const end = ground.map.near(3080, 9772, 0, 0).find((l) => l.id === 164)!;
  ground.map.change([end], []);
  assert.equal(climb(ground, start, loc, "Walk-down"), null, "do not fall through to the wrong nearby ladder");
});

test("an exception loads its actual destination, not the geometric mirror; a closed endpoint remains valid for exit", options, async () => {
  const ground = new WalkRegions(store); await ground.loadAround(2017, 5210);
  const loc = ground.map.near(2017, 5210, 0, 0).find((l) => l.id === 16078)!, requests: number[][] = [];
  const pending = { map: ground.map, config: ground.config.bind(ground), ready: () => false, loadAround: (x: number, y: number) => requests.push([x, y]) };
  assert.equal(climb(pending, approach(ground, loc)!, loc, "Climb-up"), "loading");
  assert.deepEqual(requests, [[1902, 5222]]);
  await ground.loadAround(3237, 9866); await ground.loadAround(3237, 3458);
  const ladder = ground.map.near(3237, 9866, 0, 0).find((l) => l.id === 128335)!;
  assert.ok(ground.map.near(3237, 3458, 0, 0).some((l) => l.id === 881), "the cover is still closed");
  const result = climb(ground, approach(ground, ladder)!, ladder, "Climb-up");
  assert.ok(result && result !== "loading" && result.y < 3461);
});

test("long stairs land on the side one can walk away from, from whichever side they are climbed", options, async () => {
  const ground = new WalkRegions(store);
  for (const [id, x, y, plane, option, ex, ey, to] of [
    [164, 3080, 9772, 0, "Climb-up", 3115, 3356, 0], // Draynor Manor's coffin stairs
    [76538, 3299, 3155, 0, "Climb-up", 3300, 3160, 1], // Al Kharid's palace
    [2347, 3084, 3262, 0, "Climb-up", 3084, 3262, 1], [2347, 3091, 3251, 0, "Climb-up", 3091, 3251, 1], [2347, 3100, 3255, 0, "Climb-up", 3100, 3255, 1], // houses in Draynor
    [2347, 3092, 3281, 0, "Climb-up", 3092, 3281, 1], [2347, 3098, 3281, 0, "Climb-up", 3098, 3281, 1], [2347, 3100, 3266, 0, "Climb-up", 3100, 3266, 1],
    [45481, 3225, 3265, 0, "Climb-up", 3225, 3265, 1], [11734, 3018, 3343, 0, "Climb-up", 3019, 3343, 1], // Lumbridge, Falador
  ] as const) {
    await ground.loadAround(x, y); await ground.loadAround(ex, ey);
    const loc = ground.map.near(x, y, plane, 0).find((l) => l.id === id)!, tiles = approaches(ground, loc);
    assert.ok(tiles.length, `${id}`);
    for (const from of tiles) {
      const at = climb(ground, from, loc, option);
      assert.ok(at && at !== "loading" && at.plane === to, `${id} at ${x},${y}`);
      assert.ok(roomFrom(ground, at, POCKET) >= POCKET, `${id} at ${x},${y} from ${from.x},${from.y}: shut in at ${at.x},${at.y}`);
    }
  }
});

test("the check of the table tells a closed pocket from a place to land", options, async () => {
  const ground = new WalkRegions(store);
  await ground.loadAround(3115, 3356);
  const stairs = ground.map.near(3115, 3356, 0, 0).find((l) => l.id === 47643)!;
  assert.equal(isPocket(ground, { x: 3115, y: 3358, plane: 0 }, stairs), true);
  assert.equal(isPocket(ground, { x: 3115, y: 3355, plane: 0 }, stairs), false);
});

test("the Elemental Workshop stays shut until its quest is there, and all eight ladders of the Ice Queen's lair are paired", options, async () => {
  const ground = new WalkRegions(store);
  await ground.loadAround(2710, 3497); await ground.loadAround(2714, 9887);
  const stairs = ground.map.near(2710, 3497, 0, 0).find((l) => l.id === 3415)!;
  assert.equal(climb(ground, approach(ground, stairs)!, stairs, "Climb-down"), null);
  assert.equal(passages.filter((row) => row.from.id === 104425).length, 8);
  assert.equal(passages.filter((row) => row.from.id === 104424).length, 8);
});
