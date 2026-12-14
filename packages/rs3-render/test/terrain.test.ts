// Terrain builder regression on the pinned mirror (skipped without it): Lumbridge square 50,50.
import { test } from "../../../cache-service/test/whole.ts";
import assert from "node:assert/strict";
import { FloorDefs, loadSquareTiles } from "../src/squareData.ts";
import { buildTerrain, hslToRgb } from "../src/terrainMesh.ts";
import { buildWater } from "../src/waterMesh.ts";
import { computeVisualLevels } from "../src/visualLevels.ts";
import { mirror } from "./mirror.ts";

test("packed HSL uses the client table: near-white grey, and hue 0 is red", () => {
  assert.deepEqual(hslToRgb(127), [254, 254, 254]);
  assert.deepEqual(hslToRgb((0 << 10) | (7 << 7) | 64), [250, 41, 22]);
});

test("Lumbridge 50,50 level 0 terrain is stable", async (t) => {
  const client = mirror(t);
  if (!client) return;
  const defs = await FloorDefs.load(client);
  const tiles = await loadSquareTiles(client, 50, 50);
  const terrain = buildTerrain(tiles!, defs, 0, 50, 50);
  const water = buildWater(tiles!, defs, 0, 50, 50, computeVisualLevels(tiles!), []);
  const stats = { triangles: terrain.indices.length / 3, layers: terrain.materials.length, waterTris: water.reduce((n, w) => n + w.positions.length / 9, 0), notes: terrain.notes };
  t.diagnostic(JSON.stringify(stats));
  assert.deepEqual(stats, { triangles: 8541, layers: 21, waterTris: 762, notes: [] });
  for (let i = 0; i < terrain.positions.length; i += 3) {
    assert.ok(terrain.positions[i] >= 3200 && terrain.positions[i] <= 3264);
    assert.ok(-terrain.positions[i + 2] >= 3200 && -terrain.positions[i + 2] <= 3264);
  }
  // the tutorial island's river has bed tiles beside tiles without a floor: their marker colour must not be drawn
  const island = buildTerrain((await loadSquareTiles(client, 59, 66))!, defs, 0, 59, 66);
  for (let i = 0; i < island.colors.length; i += 3) assert.notDeepEqual([...island.colors.subarray(i, i + 3)], [255, 0, 255]);
});
