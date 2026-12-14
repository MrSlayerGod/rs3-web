import { test } from "node:test";
import assert from "node:assert/strict";
import type { Material } from "../../rs3-formats/src/material.ts";
import { MAX_MATERIALS, MaterialRegistry, TEXTURE_ARRAYS, greyPull } from "../src/materialRegistry.ts";

const material = (texture: number) => ({ version: 0, diffuse: { sizeLog: 1, texture } }) as Material;
/** A cache whose every material has its own 192 pixel texture. */
function source(asked: number[] = []) {
  const mips = [192, 96, 48, 24].map((width) => ({ width, height: width, data: new Uint8Array((width / 4) ** 2 * 16) }));
  return {
    materials: { get: material } as unknown as Map<number, Material>,
    async texture(id: number) { asked.push(id); return { width: 192, height: 192, format: "BC3" as const, mips } as any; },
    forgetTexture() {},
  };
}
const ids = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i);

test("materials are sent once and keep their slot while someone uses them", async () => {
  const registry = new MaterialRegistry(source());
  const first = await registry.ensure("a", [7, 8]), again = await registry.ensure("b", [8, 9]);
  assert.deepEqual([first.rows.length, first.textures.length, again.rows.length, again.textures.length], [2, 2, 1, 1]);
  const slot = registry.slotOf(8);
  await registry.release("a");
  assert.deepEqual([registry.slotOf(7), registry.slotOf(8), registry.count], [undefined, slot, 2]);
  await registry.release("b");
  assert.equal(registry.count, 0);
});

test("texture layers are used again after their square has gone", async () => {
  const registry = new MaterialRegistry(source()), room = TEXTURE_ARRAYS.filter((a) => a.colour && a.size === 128)[0].layers;
  for (let square = 0; square < 5; square++) {
    const { textures } = await registry.ensure(`${square}`, ids(room, square * room));
    assert.equal(new Set(textures.map((t) => t.layer)).size, room, `square ${square}`);
    await registry.release(`${square}`);
  }
});

test("a square asked for again while it is being released keeps its materials", async () => {
  const registry = new MaterialRegistry(source());
  await registry.ensure("a", [1]);
  await Promise.all([registry.release("a"), registry.ensure("a", [1])]);
  assert.equal(registry.count, 1);
});

test("materials beyond the table's size are drawn as plain colour", async () => {
  const registry = new MaterialRegistry({ ...source(), texture: async () => null });
  await registry.ensure("a", ids(MAX_MATERIALS + 3));
  assert.deepEqual([registry.count, registry.slotOf(MAX_MATERIALS + 1)], [MAX_MATERIALS, undefined]);
});

test("how far the vertex colour is pulled to grey", () => {
  assert.deepEqual(greyPull({ version: 0, baseColorFraction: 64, brightness: 128 } as Material), { fraction: 0.25, brightness: 0.5 });
  assert.deepEqual(greyPull({ version: 1, vertexColourAmount: 0 } as Material), { fraction: 255 / 256, brightness: 0 });
});
