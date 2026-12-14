// Loc placement regression on the pinned mirror (skipped without it): Lumbridge 50,50, visual level 0.
import { test } from "../../../cache-service/test/whole.ts";
import assert from "node:assert/strict";
import { FloorDefs, loadSquareTiles } from "../src/squareData.ts";
import { computeHeights } from "../src/heights.ts";
import { computeVisualLevels } from "../src/visualLevels.ts";
import type { Material } from "../../rs3-formats/src/material.ts";
import { LocDefs, bakeColours, collectSquareLocs, buildSquareLocs, locMeshes, prepareMesh, type LocChange } from "../src/locScene.ts";
import { AlphaClass } from "../src/modelBatch.ts";
import { mirror } from "./mirror.ts";
import { mapLineOf, mapWall } from "../src/locScene.ts";

test("a fire without options appears where it is added, and a treetop can be taken away", async (t) => {
  const client = mirror(t);
  if (!client) return;
  const locs = new LocDefs(client), visual = computeVisualLevels((await loadSquareTiles(client, 59, 66))!);
  const usable = async (...changes: LocChange[]) => (await collectSquareLocs(client, locs, 59, 66, visual, 3, "usable", changes)).placements;
  const fire = { id: 110942, x: 29, z: 26, plane: 0, type: 10, rotation: 1 }, tops = (await usable()).filter((p) => p.id === 84032);
  assert.ok((await usable({ op: "add", ...fire })).some((p) => p.id === fire.id));
  assert.equal((await usable({ op: "del", ...tops[0] })).filter((p) => p.id === 84032).length, tops.length - 1);
});

test("of a loc is known how wide and deep what is drawn there is", async (t) => {
  const client = mirror(t);
  if (!client) return;
  const locs = new LocDefs(client), visual = computeVisualLevels((await loadSquareTiles(client, 50, 50))!), { placements, info, cfgs } = await collectSquareLocs(client, locs, 50, 50, visual, 3, "usable");
  for (const { id, type } of placements.filter((p) => p.type === 10)) {
    const { meshes } = await locMeshes(locs, info[id].morph?.shown ?? id, type), scale = cfgs.get(id)!.scale;
    const along = (axis: number) => { const all = meshes.flatMap(({ mesh }) => [...mesh.positions.filter((_, i) => i % 3 === axis)]); return all.length ? (all.reduce((a, b) => Math.max(a, b)) - all.reduce((a, b) => Math.min(a, b))) / 512 * (scale?.[axis] ?? 128) / 128 : 0; };
    if (placements.every((p) => p.id !== id || p.type === 10)) for (const i of [0, 1]) assert.ok(Math.abs(info[id].spread[i] - along(i * 2)) < 1e-6, `${id}: ${info[id].spread}`);
  }
});

test("Lumbridge 50,50 locs place deterministically inside the square", async (t) => {
  const client = mirror(t);
  if (!client) return;
  const defs = await FloorDefs.load(client);
  const tiles = (await loadSquareTiles(client, 50, 50))!;
  const visual = computeVisualLevels(tiles);
  const locDefs = new LocDefs(client);
  const built = await Promise.all((["fixed", "usable"] as const).map(async (kind) => buildSquareLocs(await collectSquareLocs(client, locDefs, 50, 50, visual, 0, kind), defs, computeHeights(tiles), 50, 50, () => 0)));
  assert.ok(built[1].placements > 0 && built[1].placements < built[0].placements / 4, `${built[1].placements} usable`);
  const sum = (of: (r: (typeof built)[number]) => number) => of(built[0]) + of(built[1]);
  const r = { placements: sum((x) => x.placements), drawn: sum((x) => x.drawn), batches: built.flatMap((x) => x.batches), notes: built.flatMap((x) => x.notes) };
  const tris = r.batches.reduce((n, x) => n + x.indices.length / 3, 0);
  const glowing = built.flatMap((x) => x.moving).filter((loc) => loc.sequence === undefined);
  const glowingTris = (await Promise.all(glowing.map(async ({ model }) => {
    const [id, type] = model.slice("loc:".length).split(",").map(Number);
    return (await locMeshes(locDefs, id, type)).meshes.reduce((n, { mesh }) => n + mesh.indices.length / 3, 0);
  }))).reduce((a, b) => a + b, 0);
  t.diagnostic(JSON.stringify({ glowing: glowing.length, glowingTris, placements: r.placements, drawn: r.drawn, batches: r.batches.length, tris, notes: r.notes.length }));
  // candles and fires are drawn apart, as actors
  assert.deepEqual({ placements: r.placements, drawn: r.drawn, tris: tris + glowingTris, notes: r.notes }, { placements: 3485, drawn: 4265, tris: 1238218, notes: [] });
  for (const { middle: [x, , z], half: [east, , north], indices, positions } of r.batches) {
    assert.ok(x - east > 3195 && x + east < 3270, `x ${x} +- ${east}`);
    assert.ok(-z - north > 3195 && -z + north < 3270, `z ${z} +- ${north}`);
    assert.ok(indices instanceof Uint16Array && positions.length / 4 <= 0xffff);
  }
});

test("a material pulls the colours of faces and billboards towards grey, not their alpha", () => {
  const colours = new Uint8Array([255, 0, 128, 40]), material = { version: 0, baseColorFraction: 128 } as Material;
  bakeColours(colours, null, {}, material);
  assert.deepEqual([...colours], [191, 64, 128, 40]);
});

test("what is behind shows through a material that refracts, whatever its alpha mode", () => {
  const mesh = { positions: new Float32Array(9), normals: null, uvs: null, colors: null, hsl: null, indices: new Uint32Array(3), material: 7, vertexAlpha: false } as unknown as Parameters<typeof prepareMesh>[0];
  const classOf = (material: Partial<Material>) => prepareMesh(mesh, {}, { materials: new Map([[7, { version: 1, alphaMode: 0, ...material }]]) } as unknown as FloorDefs, () => 0).alpha;
  assert.deepEqual([classOf({}), classOf({ alphaMode: 2 }), classOf({ refraction: [0.01, 1.33, 0.001] })], [AlphaClass.Opaque, AlphaClass.Blend, AlphaClass.Refract]);
});

test("walls are lines on the minimap, doors red ones, and what has a picture there has none", () => {
  const line = (type: object) => mapLineOf(type as never);
  assert.deepEqual(line({ models: [{ type: 0 }], length: 3 }), { opens: false, length: 3 });
  assert.equal(line({ options: ["Open", null, null, null, null] })!.opens, true);
  assert.equal(line({ options: ["Open", null, null, null, null], interactive: false })!.opens, false);
  assert.equal(line({ mapscene: 22 }), undefined);
  assert.deepEqual([0, 1, 2, 3].map((rotation) => mapWall(0, rotation, 1)), [[0, 0, 0, 1], [0, 1, 1, 1], [1, 0, 1, 1], [0, 0, 1, 0]]);
  assert.deepEqual(mapWall(9, 1, 1), [0, 1, 1, 0]);
  assert.equal(mapWall(10, 0, 1), undefined);
});

test("a loc that shows another one is drawn as that one says, on the place of its own size", async (t) => {
  const client = mirror(t);
  if (!client) return;
  const locs = new LocDefs(client), LODESTONE = 124993, RUIN = 124994, BUILT = 124995, raw = await locs.raw(LODESTONE);
  assert.equal(raw!.translate?.[1], -25, "the shell has a shift up");
  for (const shown of [RUIN, BUILT]) assert.equal((await locs.resolved(LODESTONE, shown))!.translate, undefined, "which is not for what it shows");
  const LIFTED = 102528, own = await locs.raw(LIFTED);
  for (const id of own!.morph!.ids) { const shown = id >= 0 && await locs.raw(id); if (shown) assert.deepEqual((await locs.resolved(LIFTED, id))!.translate, shown.translate); }
  const HALL = 125000, { width, length } = (await locs.resolved(HALL, (await locs.raw(HALL))!.morph!.ids[0]))!;
  assert.deepEqual([width, length], [18, 10]);
});
