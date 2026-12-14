import { test } from "node:test";
import assert from "node:assert/strict";
import { WorldMap } from "../src/hud/worldMapCommands.ts";

const opened = () => {
  const map = new WorldMap({} as never), area = { x: 1856, y: 1344, right: 4863, top: 4543 };
  Object.assign(map, { maps: new Map([[28, { origin: 0, areas: [{ display: area }] }]]), id: 28 });
  return map;
};

test("100% is four pixels a tile, as in the game", () => {
  const sizes = [25, 50, 75, 100, 200].map((percent) => { const map = opened(); map.zoom = percent; return map.pixelsPerTile; });
  assert.deepEqual(sizes, [1, 2, 3, 4, 8]);
  const map = opened();
  map.zoom = 500; assert.equal(map.zoom, 200);
  map.zoom = 1; assert.equal(map.zoom, 25);
});

test("the first zoom comes at once, later ones little by little", () => {
  const map = opened();
  map.zoom = 75;
  assert.ok(map.isStill);
  map.zoom = 150;
  assert.equal(map.pixelsPerTile, 3);
  map.cycle();
  assert.ok(map.pixelsPerTile > 3 && map.pixelsPerTile < 6);
  for (let i = 0; i < 20; i++) map.cycle();
  assert.equal(map.pixelsPerTile, 6);
  assert.ok(map.isStill);
});

test("the map moves by whole tiles to where it is going and not past its edge", () => {
  const map = opened();
  map.zoom = 100;
  map.jumpTo({ x: 3200, y: 3200 });
  map.moveTo({ x: 3280, y: 3197 });
  map.cycle();
  assert.deepEqual(map.center, { x: 3210, y: 3199 });
  for (let i = 0; i < 60; i++) map.cycle();
  assert.deepEqual(map.center, { x: 3280, y: 3197 });
  map.jumpTo({ x: 0, y: 99999 });
  assert.deepEqual(map.center, { x: 1856, y: 4543 });
});

test("the overview has the whole map in its middle, and the part that is looked at follows the map and its zoom", () => {
  const map = opened(), box = { x: 10, y: 20, width: 221, height: 221 }, at = map.overviewOf(box);
  assert.deepEqual(at, { x: 17, y: 20, width: 207, height: 221 }); // the surface is 3008 by 3200 tiles
  map.zoom = 100; map.width = 1200; map.height = 800;
  map.jumpTo({ x: 1856 + 1504, y: 1344 + 1600 });
  assert.deepEqual(map.viewIn(at), { x: 17 + 93, y: 20 + 103, width: 20, height: 13 });
  map.jumpTo({ x: 1856 + 752, y: 1344 + 1600 });
  assert.equal(map.viewIn(at).x, 17 + 41);
  map.zoom = 50; for (let i = 0; i < 40; i++) map.cycle();
  assert.deepEqual([map.viewIn(at).width, map.viewIn(at).height], [41, 27]);
});

test("a click in the overview goes to that place at once, and one beside the picture to its edge", () => {
  const map = opened(), at = map.overviewOf({ x: 0, y: 0, width: 221, height: 221 });
  map.zoom = 75;
  map.jumpIn(at, at.x + at.width / 2, at.height / 4);
  assert.deepEqual(map.center, { x: 1856 + 1504, y: 1344 + 2400 });
  assert.ok(map.isStill);
  map.jumpIn(at, 0, 221);
  assert.deepEqual(map.center, { x: 1856, y: 1344 });
});
