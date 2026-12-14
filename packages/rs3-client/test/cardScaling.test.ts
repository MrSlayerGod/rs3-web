import assert from "node:assert/strict";
import test from "node:test";
import { scaledByCard } from "../src/cardScaling.ts";

const white = (size: number) => ({ width: size, height: size, data: new Uint8ClampedArray(size * size * 4).fill(255) });

test("a sprite takes a pixel more than its size, with half of it at the edges", () => {
  const pixels = scaledByCard(white(4), 4, 4), at = (x: number, y: number) => [...pixels.subarray((y * 5 + x) * 4, (y * 5 + x) * 4 + 4)];
  assert.equal(pixels.length, 5 * 5 * 4);
  assert.deepEqual(at(2, 2), [255, 255, 255, 255]);
  assert.deepEqual(at(0, 2), [128, 128, 128, 128]); // half black and half see-through: darker than what is behind it
  assert.deepEqual(at(4, 4), [64, 64, 64, 64]);
});

test("a sprite that shrinks mixes in its smaller copies", () => {
  const striped = white(8);
  for (let i = 0; i < 64; i++) if (i % 2) striped.data.fill(0, i * 4, i * 4 + 4);
  const pixels = scaledByCard(striped, 4, 4);
  for (let x = 1; x < 4; x++) assert.equal(pixels[(2 * 5 + x) * 4 + 3], 128);
});
