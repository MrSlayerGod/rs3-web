import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeWorldMap, decodeWorldMapLabels, displayTile, mapOf, worldMapLocations, worldMapPng, inShape, worldMapShapes } from "../src/worldMap.ts";

const tile = (plane: number, x: number, y: number) => (plane << 28) | (x << 14) | y;

const fixture = (listed = 1) => {
  const header = Buffer.alloc(12);
  header.writeUInt32BE(tile(2, 100, 200));
  header.set([listed, 75, 0, 1], 8);
  const area = Buffer.alloc(17);
  area[0] = 2;
  [100, 200, 103, 206, 300, 400, 303, 406].forEach((value, index) => area.writeUInt16BE(value, 1 + index * 2));
  return decodeWorldMap(Buffer.concat([Buffer.from("fixture\0Test map\0"), header, area]));
};

test("world-map areas translate inclusive source tiles to display tiles, also of what is above their floor", () => {
  const map = fixture();
  assert.equal(map.zoom, 75);
  assert.deepEqual(displayTile(map, map.origin), { x: 300, y: 400 });
  assert.deepEqual(displayTile(map, tile(2, 103, 206)), { x: 303, y: 406 });
  assert.deepEqual(displayTile(map, tile(3, 103, 206)), { x: 303, y: 406 });
  assert.equal(displayTile(map, tile(1, 103, 206)), undefined);
  assert.equal(displayTile(map, tile(2, 104, 206)), undefined);
});

test("the map of a place is the first listed one that has it, on any floor", () => {
  const maps = [[4, fixture(0)], [7, fixture()], [9, fixture()]] as [number, ReturnType<typeof fixture>][];
  assert.equal(mapOf(maps, 103, 206), 7);
  assert.equal(mapOf(maps, 104, 206), -1);
});

test("world-map image length leaves the trailing tile data out of the picture", () => {
  const bytes = Uint8Array.of(0, 0, 0, 4, 137, 80, 78, 71, 1, 2);
  assert.deepEqual(worldMapPng(bytes), Uint8Array.of(137, 80, 78, 71));
  assert.throws(() => worldMapPng(bytes.subarray(0, 7)), RangeError);
});

test("static world-map labels preserve the packed source tile and resolve by map element id", () => {
  const data = Buffer.alloc(9);
  data.writeUInt16BE(1);
  data.writeInt32BE(tile(2, 100, 200), 2);
  data.writeUInt16BE(560, 6);
  data[8] = 1;
  assert.deepEqual(decodeWorldMapLabels(data), [{ tile: tile(2, 100, 200), element: 560, flags: 1 }]);
  assert.throws(() => decodeWorldMapLabels(Buffer.concat([data, Buffer.of(0)])), /trailing bytes/);
});

test("world-map chunks decode locs on different tile layers in display coordinates", () => {
  const header = [0, 0, 1, 50, 50, 4, 2, 0]; // empty palettes, region (50,50), chunk (4,2)
  const firstTile = [0x1b, 0, 0x80, 0xa4, 0, 1, 0x00, 0x53, 0x80, 0, 1, 0, 1, 0x80, 1, 0x2c, 0xaf, 0];
  const data = Uint8Array.from([...header, ...firstTile, ...Array(63).fill(0xf8)]);
  assert.deepEqual([...worldMapLocations(data)], [{ x: 3232, y: 3216, loc: 83, type: 0, rotation: 2 }, { x: 3232, y: 3216, loc: 76975, type: 0, rotation: 0 }]);
});

test("the tiles with two colours follow the picture, with their shape and how it is turned", () => {
  const data = Buffer.alloc(4 + 3 + 14);
  data.writeUInt32BE(3);
  data.writeUInt32BE(2 * 10 + 7, 7); // third row of a picture 10 wide
  data.writeUInt32BE(0xff112233, 11);
  data.writeUInt32BE(0x80445566, 15);
  data.set([1, (3 << 6) | 6], 19);
  assert.deepEqual([...worldMapShapes(data, 10)], [{ x: 7, y: 2, under: 0xff112233, colour: 0x80445566, blend: true, shape: 5, rotation: 3 }]);
});

test("a shape covers the same part of a tile however it is turned", () => {
  const rows = (shape: number, rotation: number) => Array.from({ length: 4 }, (_, y) => Array.from({ length: 4 }, (_, x) => (inShape(shape, rotation, x, y, 4) ? "#" : ".")).join(""));
  assert.deepEqual(rows(0, 0), ["#...", "##..", "###.", "####"]);
  assert.deepEqual(rows(0, 2), ["####", ".###", "..##", "...#"]);
  for (let shape = 0; shape < 8; shape++) {
    const share = [0, 1, 2, 3].map((rotation) => rows(shape, rotation).join("").replaceAll(".", "").length);
    assert.ok(Math.max(...share) - Math.min(...share) <= 4, `shape ${shape}: ${share}`);
  }
});
