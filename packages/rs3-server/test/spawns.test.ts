import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Tile } from "../src/actor.ts";
import type { Npc, Spawn } from "../src/npc.ts";
import { Place } from "../src/screen.ts";
import { COMPASS, readSpawns, SPAWN_FILES, type SpawnRow } from "../src/spawns.ts";
import { DIRECTIONS } from "../../rs3-protocol/src/index.ts";
import { island, HERE, MINE, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const DATA = path.resolve(import.meta.dirname, "../../../data/rs3"), RAT = 20500, BEAR = 105, BUTTERFLY = 27034, BANK = 517;
/** The sources that are here; list.json is in the private project only, as nobody knows whose it is (docs/SOURCES.md). */
const FILES = SPAWN_FILES.filter((file) => fs.existsSync(path.join(DATA, file))), LEAST = FILES.includes("spawns/list.json") ? { people: 18000, prey: 12000, walkers: 15000 } : { people: 16000, prey: 11000, walkers: 14000 };
const rowsOf = (file: string) => (JSON.parse(fs.readFileSync(path.join(DATA, file), "utf8")) as { _source: string; spawns: SpawnRow[] });
const far = (a: Tile, b: Tile) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

for (const file of FILES) test(`data/rs3/${file}: says where it is from, and every row is a sound one`, () => {
  const { _source, spawns } = rowsOf(file);
  assert.ok(_source && spawns.length);
  for (const row of spawns) {
    const [id, x, y, plane, walk, face, name] = row;
    assert.ok([id, x, y, plane, walk].every((n) => Number.isInteger(n) && n >= 0) && plane <= 3 && COMPASS.includes(face) && typeof name === "string", JSON.stringify(row));
  }
});

test("nobody stands twice on one tile by two sources, and the world has its people", () => {
  const all = FILES.flatMap((file) => rowsOf(file).spawns.map((row) => ({ file, row }))), where = new Map<string, string>();
  for (const { file, row: [id, x, y, plane] } of all) {
    const key = `${id} at ${x},${y},${plane}`;
    assert.ok((where.get(key) ?? file) === file, `${key} is in ${where.get(key)} and ${file}`);
    where.set(key, file);
  }
  const has = (name: string, x: number, y: number, plane = 0) => all.some(({ row }) => row[6] === name && row[3] === plane && far({ x: row[1], y: row[2], plane }, { x, y, plane }) <= 3);
  assert.ok(has("Duke Horacio", 3212, 3220, 1), "a recording on the ground floor doesn't show who is upstairs");
  assert.ok(has("Cook", 3209, 3215));
  assert.ok(readSpawns(DATA).length > LEAST.people);
});

test("the people of Varrock stand and look as recorded on 2026-12-14", () => {
  const all = FILES.flatMap((file) => rowsOf(file).spawns), at = (id: number, x: number, y: number) => all.find((row) => row[0] === id && row[1] === x && row[2] === y && !row[3]);
  for (const [id, x, y, name] of [[13964, 3194, 3355, "Ozan"], [13931, 3191, 3357, "Ariane"], [642, 3186, 3385, "Katrine"], [638, 3195, 3403, "Apothecary"], [8067, 3313, 3513, "Orry"], [2759, 3180, 3433, "Banker"], [5911, 3285, 3489, "Cook"]] as const) assert.equal(at(id, x, y)?.[6], name, `${name} at ${x},${y}`);
  assert.equal(all.filter((row) => row[6] === "Orry").length, 1, "he is nowhere else");
  const bankers = all.filter((row) => row[6] === "Banker" && !row[3]), facing = (fits: (x: number, y: number) => boolean) => [...new Set(bankers.filter(([, x, y]) => fits(x, y)).map((row) => row[5]))];
  const west = (y: number) => y >= 3435 && y <= 3444; // the outermost two look south
  assert.deepEqual([facing((x, y) => x === 3180 && west(y)), facing((x, y) => x === 3191 && west(y)), facing((x, y) => x >= 3251 && x <= 3256 && y === 3418)], [["east"], ["west"], ["north"]], "to their counters");
  // a recording of a free world doesn't empty the world of who is for members
  for (const id of [11268, 26833, 29823]) assert.ok(all.some((row) => row[0] === id), `${id}`);
});

test("the City of Um has its people and the 21 spots of its ritual site, but nobody of the quest there, nor of a copy of the map or a private dungeon", () => {
  const all = FILES.flatMap((file) => rowsOf(file).spawns), at = (id: number) => all.filter((row) => row[0] === id).map(([, x, y, plane]) => `${x},${y},${plane}`);
  const GLYPHS = ["1036,1776", "1038,1778", "1040,1776", "1037,1774", "1039,1774", "1036,1778", "1040,1778", "1035,1779", "1041,1779", "1035,1773", "1041,1773"], LIGHTS = ["1037,1777", "1039,1777", "1037,1775", "1039,1775", "1034,1776", "1042,1776", "1037,1772", "1038,1780", "1039,1772", "1038,1779"];
  for (const [first, tiles] of [[30501, GLYPHS], [30512, LIGHTS]] as const) tiles.forEach((tile, i) => assert.deepEqual(at(first + i), [`${tile},1`], `${first + i}`));
  for (const [id, tile] of [[30353, "1025,1764,1"], [30289, "1035,1763,1"], [30290, "1040,1785,1"], [30313, "1064,1726,1"], [30301, "1105,1737,1"], [30298, "1107,1737,1"], [30302, "1108,1737,1"], [30305, "1095,1797,1"], [30250, "3103,3312,0"]] as const) assert.deepEqual(at(id), [tile], `${id}`);
  for (let id = 30252; id <= 30261; id++) assert.deepEqual(at(id), [], `${id} is there for the quest only`);
  assert.ok(all.every(([, x, y]) => x < 6400 && !(x >= 5248 && x < 5568 && y >= 8960 && y < 9280)));
  assert.equal(at(152).length, 4, "the trees before Draynor Manor, of which two were recorded");
});

test("nobody of the swamp of Lumbridge is missing because a recording passed by in a moment", () => {
  const all = FILES.flatMap((file) => rowsOf(file).spawns), count = (id: number, at: Tile, reach: number) => all.filter((row) => row[0] === id && !row[3] && far({ x: row[1], y: row[2], plane: 0 }, at) <= reach).length;
  const NETS = 33055, BAIT = 33056, GIANT_SPIDER = 20499;
  assert.deepEqual([NETS, BAIT].map((id) => count(id, { x: 3256, y: 3170, plane: 0 }, 14)), [2, 2], "two spots of each kind, as on either kind of world");
  assert.equal(count(GIANT_SPIDER, { x: 3205, y: 3190, plane: 0 }, 14), 5);
});

test("who is far from everybody sleeps, and nobody sees them wake", options, async () => {
  const at = (x: number): Spawn => ({ ...HERE, x: HERE.x + x, id: RAT, wander: 5 }), FAR = 200;
  const { world, join, tick } = await island(() => {}, { npcs: [at(3), at(FAR)], monsters: () => ({ lp: 1000 }), random: () => 0 });
  const [near, off] = world.npcs.all, me = await join("Ann");
  await tick(3);
  assert.deepEqual([near.awakeAt, off.awakeAt], [world.now, 0], "only the near one lives");
  // it heals while it sleeps, as if somebody had been there
  off.lifePoints = 500; off.awakeAt = world.now;
  const before = world.now, hundreds = () => Math.floor(world.now / 100) - Math.floor(before / 100);
  await tick(250);
  assert.equal(off.lifePoints, 500);
  me.player.moveTo({ ...HERE, x: HERE.x + FAR - 40 });
  await tick();
  assert.ok(world.view(me.player).sees(off) === false, "awake before it is in view");
  assert.ok(Math.abs(off.lifePoints - 500 - hundreds()) <= 1 && off.awakeAt === world.now, `${off.lifePoints} after ${hundreds()} times`);
  // and is left alone again
  me.player.moveTo(HERE);
  await tick(2);
  assert.ok(off.awakeAt < world.now && near.awakeAt === world.now);
});

test("one that comes back from death while nobody is near is there", options, async () => {
  const { world, join, tick } = await island(() => {}, { npcs: [{ ...HERE, id: RAT }], monsters: () => ({ lp: 1000 }) }), [npc] = world.npcs.all;
  const me = await join("Ann");
  npc.hiddenUntil = world.now + 5; npc.lifePoints = 0;
  me.player.moveTo({ ...HERE, x: HERE.x + 300 });
  await tick(20);
  me.player.moveTo(HERE);
  await tick(2);
  assert.deepEqual([npc.hidden, npc.lifePoints, world.view(me.player).sees(npc)], [false, 1000, true]);
});

test("everywhere in the world: each banker opens the bank, and nearly all who can be attacked have life points", options, async () => {
  const TOWNS: Record<string, Tile> = { varrock: { x: 3185, y: 3436, plane: 0 }, falador: { x: 2946, y: 3368, plane: 0 }, draynor: { x: 3092, y: 3243, plane: 0 }, seers: { x: 2726, y: 3492, plane: 0 }, ardougne: { x: 2655, y: 3285, plane: 0 }, canifis: { x: 3512, y: 3480, plane: 0 }, edgeville: { x: 3094, y: 3491, plane: 0 }, "the Grand Exchange": { x: 3164, y: 3483, plane: 0 } };
  const { enter, world } = await playWorld({ start: TOWNS.varrock, load: Object.values(TOWNS) }), { player, go, send } = await enter("Ann");
  const banks = (n: Npc) => world.data.npc(n.type)?.options.includes("Bank"), bankers = world.npcs.all.filter(banks);
  assert.ok(bankers.length > 100, `${bankers.length} bankers`);
  for (const [town, at] of Object.entries(TOWNS)) {
    const near = world.npcs.all.filter((n) => banks(n) && n.plane === 0 && far(n, at) <= 12 && n.isFor(player) && !(n.x === 3191 && n.y === 3445)); // who is in the closed back room at Varrock
    assert.ok(near.length, `no banker in ${town}`);
    for (const banker of near) {
      await go(at);
      await send({ type: "use_npc", index: banker.who.index, option: banker.config!.options.indexOf("Bank") }, 16); // also across the counter
      assert.ok(player.screen.isOpen(BANK), `${banker.name} ${banker.type} in ${town}`);
      player.screen.close(Place.bank);
    }
  }
  const prey = world.npcs.all.filter((n) => { const { morph } = n.config ?? {}; return world.data.npc(morph ? player.vars.shown(morph) : n.type)?.options.includes("Attack"); }), unknown = prey.filter((n) => n.stats.lifePoints === undefined);
  assert.ok(prey.length > LEAST.prey && unknown.length < 0.01 * prey.length, `${unknown.length} of ${prey.length}`);
});

test("the clerks and bankers of the Grand Exchange stand in its middle, not at the fountains where they were in older builds", () => {
  const near = (x: number, y: number, reach: number) => FILES.flatMap((file) => rowsOf(file).spawns).filter(([, atX, atY, plane, , , name]) => /^(Banker|Grand Exchange clerk)$/.test(name) && far({ x: atX, y: atY, plane }, { x, y, plane }) <= reach);
  assert.ok(near(3165, 3491, 8).length >= 8);
  for (const [x, y] of [[3149, 3478], [3180, 3478], [3149, 3505], [3180, 3505]]) assert.deepEqual(near(x, y, 5), []);
});

test("in the Heart of Gielinor everyone is on the floor above, one to a tile", () => {
  const there = FILES.flatMap((file) => rowsOf(file).spawns).filter(([, x, y]) => x >= 3072 && x < 3328 && y >= 6848 && y < 7104);
  assert.ok(there.length > 100 && there.every(([, , , plane]) => plane === 1));
  assert.equal(new Set(there.map(([, x, y]) => `${x},${y}`)).size, there.length);
});

test("who walks about has somewhere to go, whatever its size", options, async () => {
  const { world, tick } = await playWorld({ start: { x: 3222, y: 3218, plane: 0 } }), walkers = world.npcs.all.filter((n) => n.wanders);
  for (const square of new Set(walkers.map((n) => `${n.x >> 6},${n.y >> 6}`))) { const [x, y] = square.split(",").map((n) => Number(n) * 64 + 32); await world.ground.loadAround(x, y); }
  await tick();
  const stuck = walkers.filter((n) => !DIRECTIONS.some((_, direction) => world.npcs.canStep(n, direction)));
  // these few stand amid others, or are people behind a counter
  assert.ok(walkers.length > LEAST.walkers && stuck.length < 0.006 * walkers.length, `${stuck.length} of ${walkers.length}: ${stuck.slice(0, 20).map((n) => `${n.name} ${n.x},${n.y}`).join("; ")}`);
});

test("two big ones that began on one spot walk apart, and a butterfly goes over what others walk around", options, async () => {
  const at: Spawn = { ...MINE, id: BEAR }, { world } = await island(() => {}, { npcs: [at, at, { ...MINE, id: BUTTERFLY }] }), [bear, , butterfly] = world.npcs.all, all = DIRECTIONS.map((_, direction) => direction);
  assert.ok(bear.size > 1 && all.some((direction) => world.npcs.canStep(bear, direction)));
  assert.ok(all.every((direction) => world.npcs.canStep(butterfly, direction) || world.ground.map.canStand(butterfly.x + DIRECTIONS[direction][0], butterfly.y + DIRECTIONS[direction][1], 0)));
  assert.deepEqual([681, 1212, 153, 6055, BEAR, 20500].map((id) => world.data.npc(id)!.flies), [true, true, true, true, false, false]);
});

test("a monster that a player can't see doesn't attack them", options, async () => {
  const HAROLD = 14180, at = { x: 3610, y: 3341, plane: 0 }, { world, enter, tick } = await playWorld({ start: { ...at, x: at.x + 1 } }), { player } = await enter("Ann"), [harold] = world.npcs.all.filter((n) => n.type === HAROLD);
  player.lifePoints = 1000;
  assert.ok(harold.stats.aggressive && !world.shownNpc(player, harold));
  await tick(30);
  assert.deepEqual([harold.enemy, player.lifePoints], [null, 1000]);
  const { varbit, ids } = harold.config!.morph!;
  player.vars.setBit(varbit, ids.findIndex((id) => id >= 0));
  for (let i = 0; i < 30 && !harold.enemy; i++) await tick();
  assert.equal(harold.enemy, player, "but does one who can");
});
