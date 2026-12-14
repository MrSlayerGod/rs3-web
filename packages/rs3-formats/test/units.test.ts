import { test } from "node:test";
import assert from "node:assert/strict";
import { ByteReader } from "../src/bytes.ts";
import { splitArchive } from "../src/archive.ts";
import { decodeUnderlay, decodeOverlay } from "../src/floors.ts";
import { decodeTextureFiles, decodeDds } from "../src/texture.ts";
import { packLayer } from "../../rs3-render/src/textureArray.ts";

test("varU16 / varU32 encodings", () => {
  const r = new ByteReader(Uint8Array.from([0x05, 0x81, 0x02, 0x00, 0x10, 0x80, 0x01, 0x00, 0x02]));
  assert.equal(r.varU16(), 5);
  assert.equal(r.varU16(), 0x102);
  assert.equal(r.varU32(), 0x10);
  assert.equal(r.varU32(), 0x00010002);
});

test("archive split over two chunks", () => {
  // files [10, 11]; chunk 0 sizes: 2, 1 (deltas 2, -1); chunk 1 sizes: 1, 2 (deltas 1, 1)
  const data = [1, 2, 9, 3, 7, 8];
  const i32 = (v: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v); return [...b]; };
  const buf = Uint8Array.from([...data, ...[2, -1, 1, 1].flatMap(i32), 2]);
  const files = splitArchive(buf, [10, 11]);
  assert.deepEqual([...files.get(10)!], [1, 2, 3]);
  assert.deepEqual([...files.get(11)!], [9, 7, 8]);
});

test("floor configs reject unknown opcodes", () => {
  assert.deepEqual(decodeUnderlay(Uint8Array.from([1, 10, 20, 30, 2, 0, 5, 0])), { color: [10, 20, 30], material: 5 });
  assert.equal(decodeOverlay(Uint8Array.from([11, 7, 12, 0])).bleedPriority, 7);
  assert.throws(() => decodeUnderlay(Uint8Array.from([99, 0])), /unknown opcode 99/);
});

function fakeDds(size: number, mips: number) {
  const head = new Uint8Array(128);
  const dv = new DataView(head.buffer);
  dv.setUint32(0, 0x44445320); dv.setUint32(4, 124, true);
  dv.setUint32(12, size, true); dv.setUint32(16, size, true); dv.setUint32(28, mips, true);
  dv.setUint32(80, 4, true); head.set([..."DXT5"].map((c) => c.charCodeAt(0)), 84);
  const levels: number[] = [];
  for (let m = 0, s = size; m < mips; m++, s >>= 1) {
    const blocks = Math.max(1, s / 4) ** 2;
    for (let b = 0; b < blocks; b++) for (let i = 0; i < 16; i++) levels.push(m * 16 + (b % 16)); // tag bytes by mip/block
  }
  return Uint8Array.from([...head, ...levels]);
}

test("texture group + DDS + array packing crop the 32px border", () => {
  const dds = fakeDds(192, 4);
  const group = new Uint8Array(1 + 4 + dds.length);
  group[0] = 1; new DataView(group.buffer).setUint32(1, dds.length); group.set(dds, 5);
  const tf = decodeTextureFiles(group);
  assert.equal(tf.images.length, 1);
  const img = decodeDds(tf.images[0]);
  assert.equal(img.format, "BC3");
  assert.equal(img.mips.length, 4);
  const packed = packLayer(img, 128, 128, 4)!;
  assert.deepEqual(packed.mips.map((m) => m.length), [32, 16, 8, 4].map((blocks) => blocks * blocks * 16));
  assert.equal(packLayer(img, 256, 128, 4), null);
});

test("a texture without a border is packed as it is (the waves of water)", () => {
  const img = decodeDds(fakeDds(256, 5)), packed = packLayer(img, 256, 256, 5)!;
  assert.equal(packed.repeat, 1);
  packed.mips.forEach((data, i) => assert.deepEqual(data, img.mips[i].data));
});

test("location file: worked example from docs/formats/locs.md §1.3", async () => {
  const { decodeLocations } = await import("../src/locations.ts");
  const p = decodeLocations(Uint8Array.from([0x83, 0xe8, 0x82, 0x95, 0x29, 0x90, 0x02, 0xd8, 0x10, 0x01, 0x00, 0x00, 0x00]));
  assert.deepEqual(p, [
    { id: 999, z: 20, x: 10, plane: 0, rotation: 1, type: 10 },
    { id: 999, z: 21, x: 10, plane: 1, rotation: 0, type: 22, extra: { scale: 256 } },
  ]);
});

test("model half floats and packed HSL", async () => {
  const { packedHslToRgb } = await import("../src/model.ts");
  assert.deepEqual(packedHslToRgb(127), [254, 254, 254]); // client table: l = 127/128
  assert.deepEqual(packedHslToRgb(0), [0, 0, 0]);
});

test("multi-NPC static child: what a new player sees, else the first real child", async () => {
  const { npcMorphChild } = await import("../src/npcType.ts");
  const base = { options: [], membersOptions: [], drawMapDot: true, clickable: true, params: {}, other: {} };
  const m = (ids: number[], otherwise = -1) => ({ ...base, morph: { varbit: 1, varp: -1, ids, otherwise } });
  assert.deepEqual([base, m([10, 11, 12]), m([-1, 11], 99), m([-1, 11])].map(npcMorphChild), [-1, 10, 99, 11]);
});

test("RS3 item stats from params: requirements, class, armour, damage, accuracy", async () => {
  const { itemStats } = await import("../src/itemStats.ts");
  const s = itemStats({ 749: 0, 750: 70, 751: 23, 752: 5, 753: 1, 2825: 1, 641: 7200, 3267: 1694, 2870: 345, 14: 4, 1326: 100, 2946: 4 });
  assert.deepEqual(s.requirements, [{ skill: 0, level: 70 }, { skill: 23, level: 5 }]); // a pair without a level is skipped
  assert.equal(s.weaponClass, "melee");
  assert.equal(s.armour, 34.5);
  assert.deepEqual([s.damage.melee, s.accuracy.melee, s.lifePoints, s.prayer, s.attackSpeed], [7200, 1694, 100, 4, 4]);
  assert.equal(itemStats({ 2827: 1, 2825: 1 }).weaponClass, "magic", "magic is tested first (script 7244)");
  assert.equal(itemStats(new Map([[686, 5], [2853, 0]]), (id) => (id === 5 ? { 2853: 3 } : undefined)).attackType, 3);
});

test("a loc's options for members stand among the others, in the place of their number", async () => {
  const { decodeLocType } = await import("../src/locType.ts"), text = (s: string) => [...Buffer.from(s), 0];
  const gate = decodeLocType(Uint8Array.of(30, ...text("Open"), 151, ...text("Quick travel"), 0)); // like loc 3506
  assert.deepEqual(gate.options, ["Open", "Quick travel", null, null, null]);
  const cover = decodeLocType(Uint8Array.of(150, ...text("Climb-down"), 151, ...text("Close"), 0)); // like loc 10559
  assert.deepEqual([cover.options, cover.other[150]], [["Climb-down", "Close", null, null, null], "Climb-down"]);
});
