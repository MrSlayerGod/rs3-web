import test from "node:test";
import assert from "node:assert/strict";
import { AlphaClass, BatchBuilder, type ModelMesh } from "../src/modelBatch.ts";

const mesh = (points: number): ModelMesh => ({
  positions: Float32Array.from({ length: points * 3 }, (_, i) => (i % 3 === 1 ? i : i % 512)), normals: null, colors: new Uint8Array(points * 4).fill(7),
  uvs: new Float32Array(points * 2).fill(0.25), indices: Uint32Array.from({ length: points }, (_, i) => i), material: 3, alpha: AlphaClass.Opaque,
});

test("things that stand together share a batch, which holds no more points than 16-bit indices reach", () => {
  const builder = new BatchBuilder(), one = mesh(30000);
  for (const x of [0, 1, 60, 61]) builder.add(one, (a, b, c, out) => { out[0] = x + a / 512; out[1] = b / 512; out[2] = c / 512; }, () => {}, x, 0, x + 1);
  const batches = builder.build(2);
  assert.deepEqual(batches.map(({ middle, half, level, indices }) => [Math.round(middle[0] - half[0]), level, indices.length, indices.at(-1)]), [[0, 2, 60000, 59999], [60, 2, 60000, 59999]]);
  const [{ positions, middle, reach, materials, uvs }] = batches, at = (point: number) => middle.map((m, axis) => m + (positions[point * 4 + axis] / 0x7fff) * reach);
  for (const point of [0, 77, 29999]) at(point).forEach((v, axis) => assert.ok(Math.abs(v - one.positions[point * 3 + axis] / 512) < reach / 0x7fff));
  assert.deepEqual([...materials.subarray(59998 * 2 + 2)], [3, 2]);
  assert.equal(uvs[5], 0.25);
});

test("one mesh that is too large alone gets wide indices", () => {
  const builder = new BatchBuilder();
  builder.add(mesh(70000), (a, b, c, out) => { out[0] = a; out[1] = b; out[2] = c; }, () => {});
  assert.ok(builder.build()[0].indices instanceof Uint32Array);
});
