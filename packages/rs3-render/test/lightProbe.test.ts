import { test } from "node:test";
import assert from "node:assert/strict";
import { irradiance } from "../src/lightProbe.ts";

const SIZE = 16, UP = 2, GREY = 64;
const face = (value: number) => new Uint8Array(SIZE * SIZE * 4).fill(value);
/** red light on a surface that looks in a direction, as `sh()` in lighting.ts works it out */
function red(v: ReturnType<typeof irradiance>, x: number, y: number, z: number) {
  return v[0].x * x + v[0].y * y + v[0].z * z + v[0].w + v[3].x * x * y + v[3].y * y * z + v[3].z * z * z + v[3].w * z * x + v[6].x * (x * x - y * y);
}

test("the same light from everywhere arrives at every surface", () => {
  const light = irradiance(Array.from({ length: 6 }, () => face(GREY)), SIZE);
  for (const [x, y, z] of [[1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0.6, 0.8, 0]]) assert.ok(Math.abs(red(light, x, y, z) - GREY / 256) < 0.002);
});

test("a bright sky lights what looks up, and walls less", () => {
  const light = irradiance(Array.from({ length: 6 }, (_, i) => face(i === UP ? 255 : 0)), SIZE);
  const floor = red(light, 0, 1, 0), wall = red(light, 1, 0, 0), ceiling = red(light, 0, -1, 0);
  assert.ok(floor > 2 * wall && wall > ceiling, `${floor} ${wall} ${ceiling}`);
});
