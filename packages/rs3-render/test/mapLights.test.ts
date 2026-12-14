import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeLightWave, decodeMapLights, waveAt, type LightWave } from "../src/mapLights.ts";
import { PointLights, type PlacedLight } from "../src/pointLights.ts";

/** One light record of map square file 7, radius 1 tile. */
function record({ kind = 0, phase = 0, config = 0, enabled = true } = {}) {
  const b = Buffer.alloc(80);
  let at = 0;
  const u8 = (v: number) => { at = b.writeUInt8(v, at); }, u16 = (v: number) => { at = b.writeUInt16BE(v, at); }, f32 = (v: number) => { at = b.writeFloatBE(v, at); };
  u8(2 | 8); u16(10.5 * 512); u16(20 * 512); u16(512); u8(1);
  for (let row = 0; row < 3; row++) u16(0x0103);
  u16(127); u8(kind | phase); u16(0);
  if (kind === 31) u16(config);
  f32(3); f32(20); f32(0.25); u8(1); f32(0.5); u8(enabled ? 1 : 0);
  at += 4 * 4 + 3 * 2 + 1;
  return b.subarray(0, at);
}

test("lights of a map square are read one after the other, whatever their kind", () => {
  const flicker: LightWave = { shape: 3, speed: 1, offset: 2, amplitude: 3 };
  const lights = decodeMapLights(Buffer.concat([Buffer.of(3), record({ kind: 14, phase: 0x40 }), record({ kind: 31, config: 7 }), record({ enabled: false })]), new Map([[7, flicker]]));
  assert.equal(lights.length, 3);
  const { x, z, height, plane, above, below, radius, rows, intensity, falloff, wrap, phase } = lights[0];
  assert.deepEqual({ x, z, height, plane, above, below, radius, rows, intensity, falloff, wrap, phase }, { x: 10.5, z: 20, height: 1, plane: 2, above: true, below: false, radius: 1.5, rows: [[1, 2], [1, 2], [1, 2]], intensity: 3, falloff: 10, wrap: 0.25, phase: 512 });
  assert.deepEqual(lights[0].wave, { shape: 1, speed: 2048, offset: 1280, amplitude: 768 });
  assert.equal(lights[1].wave, flicker);
  assert.deepEqual(lights.map((l) => l.enabled), [true, true, false]);
});

test("a light config and the strength over time", () => {
  const square = decodeLightWave(Uint8Array.of(1, 4, 2, 8, 0, 3, 4, 0, 4, 4, 0, 0));
  assert.deepEqual(square, { shape: 4, speed: 2048, offset: 1024, amplitude: 1024 });
  assert.equal(waveAt(square, 0, 0), 0.5);
  assert.equal(waveAt(square, 1024, 0), 1);
  assert.equal(waveAt(square, 0, 25), 1, "half a turn of 50 ms");
});

/** Light a tile (east, north, floor) is told about, strongest first. */
function lightsAt(lights: PlacedLight[], x: number, y: number, floor = 0) {
  const all = new PointLights(), at = ((floor * 512 + (y & 511)) * 512 + (x & 511)) * 4;
  all.set(lights);
  return [...(all.uniforms.uLightTiles.value.image.data as Uint8Array).subarray(at, at + 4)].filter((i) => i !== 255);
}
const light = (x: number, intensity: number, other: Partial<PlacedLight> = {}): PlacedLight => ({ x, y: 1, z: -4.5, floors: [0, 0], radius: 1.5, rows: [[0, 3], [0, 3], [0, 3]], colour: [1, 1, 1], intensity, falloff: 2, wrap: 0, wave: { shape: 0, speed: 0, offset: 0, amplitude: 2048 }, phase: 0, ...other });

test("a tile knows the strongest lights that reach it", () => {
  const lights = [light(3.5, 1), light(3.5, 2), light(3.5, 5), light(3.5, 4), light(3.5, 3), light(100.5, 9)];
  assert.deepEqual(lightsAt(lights, 3, 4), [2, 3, 4, 1]);
  assert.deepEqual(lightsAt(lights, 50, 4), []);
  assert.deepEqual(lightsAt(lights, 100, 4), [5]);
});

test("a light reaches only its own floors", () => {
  const on = (floors: [number, number]) => [0, 1, 2, 3].filter((floor) => lightsAt([light(3.5, 1, { floors })], 3, 4, floor).length);
  assert.deepEqual(on([1, 1]), [1]);
  assert.deepEqual(on([0, 2]), [0, 1, 2]);
});

test("a light reaches only the tiles of its rows, which go from south to north", () => {
  const lights = [light(3.5, 1, { rows: [[0, 3], [2, 1], [0, 0]] })];
  const reached = [3, 4, 5].map((y) => [1, 2, 3, 4, 5].filter((x) => lightsAt(lights, x, y).length));
  assert.deepEqual(reached, [[2, 3, 4], [4], []]);
});
