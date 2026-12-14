// Decodes whole config groups / sample groups from the pinned mirror (952.1). Any unknown opcode,
// flag or trailing byte fails the test (decoders never guess). Skipped when the mirror is absent.
import { test } from "../../../cache-service/test/whole.ts";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { splitArchive, Index, ConfigGroup, MapSquareFile, mapSquareGroup } from "../src/archive.ts";
import { CONTAINER_CONFIG_GROUP, decodeContainerType } from "../src/containerType.ts";
import { decodeUnderlay, decodeOverlay } from "../src/floors.ts";
import { decodeHeadbarType } from "../src/headbarType.ts";
import { decodeHitmarkType } from "../src/hitmarkType.ts";
import { decodeSpotAnimType } from "../src/spotAnimType.ts";
import { decodeMaterial } from "../src/material.ts";
import { decodeNxtTiles, NXT_TILES, TileFlag } from "../src/tiles.ts";
import { decodeTextureFiles, decodeDds } from "../src/texture.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";

const root = path.resolve(import.meta.dirname, "../../../.local/cache");
const online = process.env.RS3_SWEEP_ONLINE === "1";
async function store(t: any) {
  try { await fs.access(path.join(root, String(PINNED_CACHE.id), "255/255.dat")); } catch { t.skip("no local mirror"); return null; }
  return new GroupStore(root, { offline: !online });
}
async function files(s: GroupStore, major: number, group: number) {
  const ref = (await s.refTable(major)).groups.get(group)!;
  return splitArchive(decompressContainer(await s.getGroup(major, group)), ref.childIds);
}

test("all underlays and overlays decode", async (t) => {
  const s = await store(t); if (!s) return;
  const u = await files(s, Index.Configs, ConfigGroup.Underlays);
  const o = await files(s, Index.Configs, ConfigGroup.Overlays);
  for (const [id, d] of u) assert.doesNotThrow(() => decodeUnderlay(d), `underlay ${id}`);
  for (const [id, d] of o) assert.doesNotThrow(() => decodeOverlay(d), `overlay ${id}`);
  t.diagnostic(`underlays ${u.size}, overlays ${o.size}`);
});

test("all materials decode with exact length", async (t) => {
  const s = await store(t); if (!s) return;
  const m = await files(s, Index.Materials, 0);
  const versions = new Map<number, number>();
  const failures: string[] = [];
  for (const [id, d] of m) {
    if (d.length === 0) continue;
    try { const mat = decodeMaterial(d); versions.set(mat.version, (versions.get(mat.version) ?? 0) + 1); }
    catch (e) { failures.push(`${id}: ${(e as Error).message}`); }
  }
  t.diagnostic(`materials ${m.size}, versions ${JSON.stringify([...versions])}, failures ${failures.length}`);
  assert.deepEqual(failures.slice(0, 5), []);
});

test("all graphics, hit marks and head bars decode", async (t) => {
  const s = await store(t); if (!s) return;
  for (const [id, d] of await files(s, Index.Configs, ConfigGroup.Hitmarks)) assert.doesNotThrow(() => decodeHitmarkType(d), `hitmark ${id}`);
  for (const [id, d] of await files(s, Index.Configs, ConfigGroup.Headbars)) assert.doesNotThrow(() => decodeHeadbarType(d), `headbar ${id}`);
  for (const group of (await s.refTable(Index.SpotAnims)).groups.keys()) for (const [id, d] of await files(s, Index.SpotAnims, group)) assert.doesNotThrow(() => decodeSpotAnimType(d), `spotanim ${group * 256 + id}`);
});

test("all containers decode, and no stock is longer than its container or has an item twice", async (t) => {
  const s = await store(t); if (!s) return;
  const all = await files(s, Index.Configs, CONTAINER_CONFIG_GROUP);
  let shops = 0;
  for (const [id, data] of all) {
    const { size, stock } = decodeContainerType(data);
    if (stock.length) shops++;
    assert.ok(stock.length <= size && new Set(stock.map((line) => line.id)).size === stock.length, `container ${id}`);
  }
  t.diagnostic(`containers ${all.size}, with stock ${shops}`);
});

test("Lumbridge tiles (square 50,50) decode", async (t) => {
  const s = await store(t); if (!s) return;
  const sq = await files(s, Index.MapSquares, mapSquareGroup(50, 50));
  const tiles = decodeNxtTiles(sq.get(MapSquareFile.TilesNxt)!, 950);
  const l0 = tiles.levels[0]!;
  let visible = 0, water = 0, overlays = 0;
  for (let i = 0; i < NXT_TILES; i++) { if (l0.flags[i] & TileFlag.Visible) visible++; if (l0.flags[i] & TileFlag.Water) water++; if (l0.overlay[i]) overlays++; }
  t.diagnostic(`levels ${tiles.levels.map((l) => (l ? 1 : 0)).join("")}, level0 visible ${visible}, water ${water}, overlays ${overlays}, files ${[...sq.keys()]}`);
  assert.ok(visible > 4000);
});

test("DDS textures referenced by floor materials decode", async (t) => {
  const s = await store(t); if (!s) return;
  const mirrored = s.held(52).slice(0, 40);
  const formats = new Map<string, number>();
  for (const id of mirrored) {
    const tf = decodeTextureFiles(decompressContainer(await s.getGroup(Index.TexturesDds, id)));
    assert.equal(tf.kind, "dds");
    for (const img of tf.images) { const d = decodeDds(img); const k = `${d.format} ${d.width}x${d.height} m${d.mips.length}`; formats.set(k, (formats.get(k) ?? 0) + 1); }
  }
  t.diagnostic(JSON.stringify([...formats]));
});

test("all mirrored RT7 models decode with exact length", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeModel } = await import("../src/model.ts");
  const ids = s.held(47);
  const versions = new Map<number, number>();
  const failures: string[] = [];
  let meshes = 0, tris = 0;
  for (const id of ids) {
    try {
      const m = decodeModel(decompressContainer(await s.getGroup(47, id)), 950);
      versions.set(m.version, (versions.get(m.version) ?? 0) + 1);
      meshes += m.meshes.length; tris += m.meshes.reduce((a, x) => a + x.indices.length / 3, 0);
    } catch (e) { failures.push(`${id}: ${(e as Error).message}`); }
  }
  t.diagnostic(`models ${ids.length}, versions ${JSON.stringify([...versions])}, meshes ${meshes}, triangles ${tris}, failures ${failures.length}`);
  assert.deepEqual(failures.slice(0, 5), []);
});

test("mirrored loc config groups and Lumbridge placements decode", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeLocType } = await import("../src/locType.ts");
  const { decodeLocations } = await import("../src/locations.ts");
  const groups = s.held(16);
  let locs = 0; const failures: string[] = [];
  for (const g of groups) {
    for (const [id, d] of await files(s, 16, g)) {
      locs++;
      try { decodeLocType(d); } catch (e) { failures.push(`${g * 256 + id}: ${(e as Error).message}`); }
    }
  }
  const placements = decodeLocations((await files(s, Index.MapSquares, mapSquareGroup(50, 50))).get(MapSquareFile.Locations)!);
  t.diagnostic(`loc groups ${groups.length}, locs ${locs}, failures ${failures.length}, placements(50,50) ${placements.length}, with extra ${placements.filter((p) => p.extra).length}`);
  assert.deepEqual(failures.slice(0, 5), []);
  assert.ok(placements.every((p) => p.x < 64 && p.z < 64 && p.type <= 22));
});

test("all NPC configs decode with exact length", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeNpcType } = await import("../src/npcType.ts");
  const groups = [...(await s.refTable(18)).groups.keys()];
  let npcs = 0, named = 0; const failures: string[] = [];
  for (const g of groups) {
    for (const [id, d] of await files(s, 18, g)) {
      npcs++;
      try { const n = decodeNpcType(d); if (n.name) named++; } catch (e) { failures.push(`${g * 128 + id}: ${(e as Error).message}`); }
    }
  }
  t.diagnostic(`npc groups ${groups.length}, npcs ${npcs}, named ${named}, failures ${failures.length}`);
  assert.deepEqual(failures.slice(0, 5), []);
});

test("all bas and identity kit configs decode with exact length", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeBasType, basStand, basWalk } = await import("../src/basType.ts");
  const { decodeIdkType } = await import("../src/idkType.ts");
  const bas = await files(s, Index.Configs, ConfigGroup.Bas);
  const kits = await files(s, Index.Configs, ConfigGroup.IdentityKits);
  for (const [id, d] of bas) assert.doesNotThrow(() => decodeBasType(d), `bas ${id}`);
  for (const [id, d] of kits) assert.doesNotThrow(() => decodeIdkType(d), `idk ${id}`);
  // appearance.md §8: player bas 2699 (stand variants 18019/196, walk 18020, run 18021); Hans's bas 1426
  const p = decodeBasType(bas.get(2699)!);
  assert.deepEqual([p.stand, basStand(p, 0), basStand(p, 0.9), basWalk(p), p.run], [-1, 18019, 196, 18020, 18021]);
  const h = decodeBasType(bas.get(1426)!);
  assert.deepEqual([basStand(h), basWalk(h), h.run], [808, 819, 824]);
  assert.deepEqual(decodeIdkType(kits.get(881)!).models, [94999]);
  t.diagnostic(`bas ${bas.size}, kits ${kits.size}`);
});

test("all sequences, framemaps and skeletal anims decode; human idle/walk frames decode", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeSeqType, decodeFramemap, decodeFrame, decodeSkeletalAnim, frameHeader, seqLength } = await import("../src/animation.ts");
  const seqs = new Map<number, ReturnType<typeof decodeSeqType>>();
  for (const g of (await s.refTable(20)).groups.keys()) for (const [id, d] of await files(s, 20, g)) seqs.set(g * 128 + id, decodeSeqType(d));
  const classic = [...seqs.values()].filter((q) => q.frames).length, skeletal = [...seqs.values()].filter((q) => q.skeletal !== undefined).length;
  let framemaps = 0, withBones = 0;
  for (const g of (await s.refTable(1)).groups.keys()) { const fm = decodeFramemap((await files(s, 1, g)).get(0)!); framemaps++; if (fm.bones.length) withBones++; }
  let anims = 0;
  for (const g of (await s.refTable(56)).groups.keys()) { decodeSkeletalAnim((await files(s, 56, g)).get(0)!); anims++; }
  t.diagnostic(`sequences ${seqs.size} (classic ${classic}, skeletal ${skeletal}), framemaps ${framemaps} (${withBones} with skeleton), skeletal anims ${anims}`);
  assert.equal(classic + skeletal, seqs.size);
  // animation.md §9: 808 = 24 frames x 5 in group 9667 (2.4 s), 819 = 16 frames in group 9629 (0.8 s), framemap 0
  assert.deepEqual([seqs.get(808)!.frames!.length, seqLength(seqs.get(808)!), seqLength(seqs.get(819)!)], [24, 120, 40]);
  assert.equal(seqs.get(32197)!.skeletal, 39);
  const fm0 = decodeFramemap((await files(s, 1, 0)).get(0)!);
  assert.deepEqual([fm0.steps.length, fm0.bones.length], [350, 206]);
  for (const seq of [808, 819, 18019, 18020, 18021, 196]) for (const f of seqs.get(seq)!.frames!) {
    const data: Uint8Array = (await files(s, 48, f.frameGroup)).get(f.frameId)!;
    assert.equal(frameHeader(data).framemap, 0);
    decodeFrame(data, fm0);
  }
});

test("all item configs decode with exact length; worn-model evidence matches items.md §7", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeItemType } = await import("../src/itemType.ts");
  const items = new Map<number, ReturnType<typeof decodeItemType>>();
  for (const g of (await s.refTable(19)).groups.keys()) for (const [id, d] of await files(s, 19, g)) items.set(g * 256 + id, decodeItemType(d));
  const named = [...items.values()].filter((i) => i.name !== undefined).length, wearable = [...items.values()].filter((i) => i.wearpos !== undefined).length;
  t.diagnostic(`items ${items.size}, named ${named}, wearable ${wearable}`);
  assert.deepEqual([items.size, named, wearable], [64550, 46683, 20263]);
  const chain = items.get(1103)!, helm = items.get(1155)!;
  assert.deepEqual([chain.name, chain.wearpos, chain.wearpos2, chain.maleModels[0], chain.femaleModels[0]], ["Bronze chainbody", 4, 6, 147127, 147126]);
  assert.deepEqual([helm.wearpos, helm.wearpos2, helm.maleModels.slice(0, 2), helm.femaleModels.slice(0, 2)], [0, 8, [147137], [147130]]);
  assert.equal(items.get(1206)!.certTemplate, 799);
});

test("all map elements decode; their icon sprites decode (mapicons.md §7)", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeMapElement } = await import("../src/mapElement.ts");
  const { decodeSprite } = await import("../src/sprite.ts");
  const els = await files(s, Index.Configs, ConfigGroup.MapElements);
  const decoded = new Map([...els].map(([id, d]) => [id, decodeMapElement(d)]));
  const sprites = new Set<number>();
  for (const e of decoded.values()) for (const sp of [e.sprite, e.background]) if (sp !== undefined) sprites.add(sp);
  let palette = 0;
  for (const id of sprites) { const img = decodeSprite((await files(s, Index.Sprites, id)).get(0)!); if (img.frames) palette++; assert.ok(img.width > 0 && img.height > 0); }
  t.diagnostic(`map elements ${decoded.size}, icon/background sprites ${sprites.size}`);
  assert.equal(decoded.size, 6032);
  // area 555 -> default 2332 (sprite 22500, 23x23) / legacy 2333 (sprite 1283)
  assert.deepEqual([decoded.get(555)!.switch?.defaultId, decoded.get(2332)!.sprite, decoded.get(2333)!.sprite], [2332, 22500, 1283]);
  const bank = decodeSprite((await files(s, Index.Sprites, 22458)).get(0)!);
  assert.deepEqual([bank.width, bank.height], [23, 23]);
});

test("resolved item records: notes, lent copies and default options (ADR-0005)", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeItemType } = await import("../src/itemType.ts");
  const { resolveItemRecords } = await import("../src/itemRecords.ts");
  const types = new Map<number, ReturnType<typeof decodeItemType>>();
  for (const g of (await s.refTable(19)).groups.keys()) for (const [id, d] of await files(s, 19, g)) types.set(g * 256 + id, decodeItemType(d));
  const r = resolveItemRecords(types);
  const pick = (id: number) => { const x = r.get(id)!; return [x.name, x.stackability, x.wearPos, x.note, x.noteTemplate, x.inventoryActions[1] ?? x.inventoryActions[0]]; };
  assert.deepEqual(pick(1205), ["Bronze dagger", 0, 3, 1206, -1, "Wield"]);
  assert.deepEqual(pick(1206), ["Bronze dagger", 1, -1, 1205, 799, null]);      // noted: name from the link, stacks, not wearable
  assert.deepEqual(pick(45405), ["Bronze dagger", 0, 3, -1, -1, "Wield"]);      // lent: wears like its link
  assert.equal(r.get(995)!.stackability, 1);
  t.diagnostic(`records ${r.size}`);
});

test("map square environments (file 6) decode; Lumbridge matches lighting.md §3", async (t) => {
  const s = await store(t); if (!s) return;
  const { decodeMapEnvironment } = await import("../src/environment.ts");
  const lum = decodeMapEnvironment((await files(s, Index.MapSquares, mapSquareGroup(50, 50))).get(MapSquareFile.Environment)!);
  assert.equal(lum.sunRgb, 0xfffff5);
  assert.deepEqual(lum.sunDir, [-30, -60, -30]);
  assert.equal(lum.fogRgb, 0x8a9bcd);
  // field meanings as OpenRS (MapEnvironment.cs): @10 ambient, @12 sun, @32 fog distance, @52/@56 scattering
  assert.equal(lum.ambientIntensity, 1);
  assert.ok(Math.abs(lum.sunIntensity - 217 / 256) < 1e-9);
  assert.equal(lum.fogDistance, 850);
  assert.equal(lum.scattering.start, 25500);
  assert.deepEqual([lum.toneMap.enabled, lum.toneMap.operator], [true, 3]);
  assert.equal(lum.skybox, 148);
  assert.deepEqual(lum.colourRemap?.sprite, 10364);
});

test("RS3 item stats on the pinned cache (items.md §8)", async (t) => {
  const { loadRs3ItemsSync } = await import("../../rs3-collision/src/items.ts");
  const { itemStats } = await import("../src/itemStats.ts");
  const fsSync = await import("node:fs");
  if (!fsSync.existsSync(path.join(root, String(PINNED_CACHE.id), "255/255.dat"))) { t.skip("no local mirror"); return; }
  let recs; try { recs = loadRs3ItemsSync(root); } catch (e) { t.skip(String(e)); return; }
  const s = (id: number) => itemStats(recs.get(id)!.params);
  assert.deepEqual(s(4151).requirements, [{ skill: 0, level: 70 }], "Abyssal whip: Attack 70");
  assert.equal(s(4151).weaponClass, "melee");
  assert.deepEqual(s(11694).requirements, [{ skill: 0, level: 75 }], "Armadyl godsword: Attack 75");
  assert.equal(s(1103).armour, 34.5, "Bronze chainbody armour");
  assert.equal(s(841).weaponClass, "ranged");
  assert.equal(s(1381).weaponClass, "magic");
  assert.equal(recs.get(1289)!.wearPos, -1, "952: the old Rune sword id is a legacy item; the wearable one is 45526");
  assert.ok(Object.keys(recs.get(45526)!.params).length > 0);
});

test("legacy items map to their current RS3 items (items.md §9)", async (t) => {
  const { loadRs3ItemsSync } = await import("../../rs3-collision/src/items.ts");
  const { legacyItemMap } = await import("../src/itemRecords.ts");
  let recs; try { recs = loadRs3ItemsSync(root); } catch (e) { t.skip(String(e)); return; }
  const m = legacyItemMap(recs);
  assert.equal(m.size, 104, "108 legacy items, 4 square shields without a successor");
  assert.equal(m.get(1289), 45526, "Rune sword (via note 1290)");
  assert.equal(m.get(1127), 45543, "Rune platebody (via note 1128)");
  assert.equal(m.get(3101), 45536, "Rune claws (no note: same-name rule)");
  assert.equal(m.has(1185), false, "Rune sq shield has no successor");
  for (const [from, to] of m) assert.equal(recs.get(to)!.name, recs.get(from)!.name);
});
