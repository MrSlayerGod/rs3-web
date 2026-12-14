import type { PackedBatch } from "./modelBatch.ts";
import { wholeNumbers } from "./wholeNumbers.ts";

/**
 * Where the loc of each vertex stands: its world tile, and its floor in the map files in the top two bits of y. A whole
 * loc is cut open (roofMask.ts) and gets its lamps (pointLights.ts) by this, not by where each of its pixels is.
 */
export function locHomes({ materials }: Pick<PackedBatch, "materials">, table: Int32Array, sx: number, sy: number) {
  const homes = new Uint16Array(materials.length);
  for (let i = 0; i < homes.length; i += 2) {
    const row = (materials[i + 1] - 1) * 6;
    if (row < 0) continue;
    homes[i] = sx * 64 + table[row + 1];
    homes[i + 1] = (sy * 64 + table[row + 2]) | (table[row + 3] << 14);
  }
  return wholeNumbers(homes, 2);
}

/** For vertex shaders: `locHome()`, the tile east and north and the floor; x is 0 where no loc is known. Needs `wholeGlsl`. */
export const locHomeGlsl = /* glsl */ `
  in vec2 aHome;
  vec3 locHome() { vec2 home = whole(aHome); return vec3(home.x, mod(home.y, 16384.0), floor(home.y / 16384.0)); }`;
