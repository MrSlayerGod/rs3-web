import { test } from "node:test";
import assert from "node:assert/strict";
import { rgbToPackedHsl } from "../src/playerLook.ts";

test("the first colour of a palette is the one the kits are made in", () => {
  const hsl = (rgb: number) => { const c = rgbToPackedHsl(rgb); return [c >> 10, (c >> 7) & 7, c & 127]; };
  assert.deepEqual(hsl(0x302008), [6, 5, 14]); // hair, 6798
  assert.deepEqual(hsl(0x736220), [8, 4, 37]); // clothes, 8741
  assert.deepEqual(hsl(0x38200f), [4, 4, 18]); // feet, 4626
  assert.deepEqual(hsl(0xbb8f6a).slice(0, 2), [4, 3]); // skin, 4553
  assert.deepEqual(hsl(0xff0000).slice(0, 2), [0, 7]);
});
