import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { HIGH_RESOLUTION, probability } from "../../rs3-mechanics/src/chance.ts";
import type { PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import type { Tile } from "../src/actor.ts";
import { component } from "../src/components.ts";
import { boostOf } from "../src/content/skills/bonfires.ts";
import { FIRES, firemaking } from "../src/content/skills/firemaking.ts";
import { catchOf, fishing, SPOTS } from "../src/content/skills/fishing.ts";
import { KINDS, TREES, woodcutting } from "../src/content/skills/woodcutting.ts";
import { optionsOf } from "../src/ground.ts";
import type { Npc } from "../src/npc.ts";
import { savesIn } from "../src/saves.ts";
import type { WorldOptions } from "../src/world.ts";
import { island, of, options } from "./island.ts";

const CAGE = 13431, ROD = 307, BAIT = 313, CRAYFISH = 13435, SHRIMP = 317, ANCHOVIES = 321, SARDINE = 327, BRONZE = 1351, RUNE = 1359, LOGS = 1511, OAK_LOGS = 1521, TINDERBOX = 590, ASHES = 592;
/** Beside the river south-east of the castle, at a tree north of it, and on open ground. */
const RIVER: Tile = { x: 3258, y: 3205, plane: 0 }, TREE = { id: 38760, stump: 40350, crown: 38789, x: 3198, y: 3227 }, FIELD: Tile = { x: 3222, y: 3222, plane: 0 };
const CRAYFISH_SPOT = { id: 33050, x: 3259, y: 3205, plane: 0 }, WIN = 0, LOSE = 0.999999;

/** A world at Lumbridge where the test says what each roll is; what is not said loses. */
async function lumbridge(at: Tile, o: Omit<WorldOptions, "data" | "content"> = {}) {
  const rolls: number[] = [], game = await island((content) => { fishing(content); woodcutting(content); firemaking(content); }, { random: () => rolls.shift() ?? LOSE, ...o });
  await game.world.ground.loadAround(at.x, at.y);
  return { ...game, rolls, locAt: (id: number, x: number, y: number, plane = 0) => game.world.locs.find(id, { x, y, plane }) };
}
type Game = Awaited<ReturnType<typeof lumbridge>>;
async function enter(game: Game, name: string, at: Tile) {
  const me = await game.join(name, at), { player } = me, slotOf = (item: number) => player.backpack.slots.findIndex((s) => s?.id === item), all = (item: number) => ({ id: item, amount: 1, slot: slotOf(item) });
  return {
    ...me, xp: (skill: "fishing" | "woodcutting" | "firemaking") => player.skills.xpIn(skill), has: (item: number) => player.backpack.count(item),
    spot: (npc: Npc, option: string) => player.world.use("npc", player, npc.type, option, npc),
    loc: (loc: PlacedLoc, option: string) => player.world.use("loc", player, loc.id, option, loc),
    item: (item: number, option: string) => player.world.use("item", player, item, option, all(item)),
    on: (item: number, loc: PlacedLoc) => player.world.use("itemOnLoc", player, item, loc.id, all(item), loc),
  };
}

// --- fishing

test("every kind of spot gives what the cache lists, in its order, with a known chance", options, async () => {
  const { world } = await lumbridge(RIVER), given = Object.fromEntries(SPOTS.map((spot) => [spot.name, catchOf(world.data, spot)]));
  assert.deepEqual(given["small net"].rewards.map((r) => [r.item, r.level, r.xp]), [[ANCHOVIES, 15, 40], [SHRIMP, 1, 10]]);
  assert.deepEqual(given["sea bait"].rewards.map((r) => [r.item, r.level, r.bait]), [[345, 10, BAIT], [SARDINE, 5, BAIT]]);
  assert.deepEqual(given["big net"].rewards.map((r) => [r.item, r.level]), [[353, 16], [341, 23], [363, 46]]);
  assert.deepEqual([given["harpoon"].every, given["lure"].every, given["monkfish net"].every], [5, 4, 5]);
  for (const { struct, npcs, option } of SPOTS) for (const npc of npcs) assert.ok(world.data.npc(npc)?.options.includes(option), `${npc} has ${option} (${struct})`);
  const crayfish = given["crayfish cage"].rewards[0].chance!;
  // 64 at level 1 and 256 at 99, of 255.0001 (wiki Update:December 2nd Mega-Patch Notes)
  assert.deepEqual([1, 50, 98, 99].map((level) => probability(HIGH_RESOLUTION, level, crayfish.endpoints)), [640_000 / 2_550_001, 1_600_000 / 2_550_001, 2_540_000 / 2_550_001, 1]);
});

test("a try every 4 ticks; bait goes only with a fish; the spot's own level, tool and bait are asked for", options, async () => {
  const game = await lumbridge(RIVER), { world, rolls, tick } = game, me = await enter(game, "Ann", RIVER), { player, has } = me;
  const cage = world.npcs.spawn(CRAYFISH_SPOT), sea = world.npcs.spawn({ id: 33054, x: 3259, y: 3206, plane: 0 });
  me.news();
  me.spot(cage, "Cage");
  assert.deepEqual(of(me.news(), "message").map((m) => m.text), ["You need a crayfish cage to fish here."]);
  player.backpack.add(CAGE); player.backpack.add(ROD);
  rolls.push(WIN, LOSE, WIN);
  me.spot(cage, "Cage");
  await tick(3); assert.equal(has(CRAYFISH), 0);
  await tick(); assert.deepEqual([has(CRAYFISH), me.xp("fishing")], [1, 10]);
  await tick(4); assert.equal(has(CRAYFISH), 1);
  await tick(4); assert.equal(has(CRAYFISH), 2);

  me.news();
  me.spot(sea, "Bait"); await tick();
  assert.deepEqual(of(me.news(), "message").map((m) => m.text), ["You need a Fishing level of 5 to do that."]);
  player.skills.load({ xp: { fishing: 12_000 }, shifts: {} }); // level 10
  me.spot(sea, "Bait"); await tick();
  assert.deepEqual(of(me.news(), "message").map((m) => m.text), ["You don't have any fishing bait left."]);
  player.backpack.add(BAIT, 2);
  rolls.push(LOSE, LOSE, LOSE, WIN, WIN); // both lose; then no herring but a sardine; then a herring
  me.spot(sea, "Bait");
  await tick(4); assert.equal(has(BAIT), 2);
  await tick(4); assert.deepEqual([has(BAIT), has(SARDINE)], [1, 1]);
  await tick(4); assert.deepEqual([has(BAIT), has(345)], [0, 1]);
  assert.deepEqual(of(me.news(), "message").map((m) => m.text), ["You don't have any fishing bait left."]);
});

test("fishing ends when the spot moves, the player walks off, or the backpack is full", options, async () => {
  const game = await lumbridge(RIVER), { world, rolls, tick } = game, me = await enter(game, "Ann", RIVER), cage = world.npcs.spawn(CRAYFISH_SPOT);
  me.player.backpack.add(CAGE);
  rolls.push(WIN, WIN, WIN, WIN);
  me.spot(cage, "Cage"); await tick(2);
  cage.moveTo({ x: 3259, y: 3203, plane: 0 });
  await tick(6); assert.equal(me.has(CRAYFISH), 0);
  cage.moveTo(CRAYFISH_SPOT); await tick();
  me.spot(cage, "Cage"); await tick(2);
  await me.send({ type: "walk", x: RIVER.x - 2, y: RIVER.y });
  await tick(6); assert.equal(me.has(CRAYFISH), 0);
  me.player.moveTo(RIVER);
  me.player.backpack.add(1925, 26); me.news();
  me.spot(cage, "Cage"); await tick(8);
  assert.equal(me.has(CRAYFISH), 1);
  assert.match(of(me.news(), "message").at(-1)!.text, /too full/);
});

test("a spot goes to another tile it was seen on, and never where another is", options, async () => {
  const rolls = [0, 0.5], { world, tick } = await lumbridge(RIVER, { random: () => rolls.shift() ?? 0.9, npcs: [CRAYFISH_SPOT, { ...CRAYFISH_SPOT, y: 3203 }] });
  const [a, b] = world.npcs.all;
  await tick(2); // the first waits 1 tick, the second 421
  assert.deepEqual([a.x, a.y, b.y], [3259, 3207, 3203]);
  for (let i = 0; i < 2000; i++) world.tick();
  assert.notEqual(a.y, b.y);
});

// --- woodcutting

const BESIDE: Tile = { x: TREE.x - 1, y: TREE.y, plane: 0 };

test("a tree gives logs until the separate roll fells it; then a stump, no crown, and all is back in its time", options, async () => {
  const game = await lumbridge(BESIDE), { rolls, tick, locAt } = game, me = await enter(game, "Ann", BESIDE), tree = locAt(TREE.id, TREE.x, TREE.y)!;
  me.player.backpack.add(BRONZE);
  // 640,001 of 2,560,000 at level 1; 96 of 256 fell it; gone for 59 to 98 ticks
  rolls.push(640_001 / 2_560_000, 640_000 / 2_560_000, 96 / 256, 0, 95 / 256, 0);
  me.loc(tree, "Chop down");
  await tick(4); assert.equal(me.has(LOGS), 0, "one too high");
  await tick(4); assert.deepEqual([me.has(LOGS), me.xp("woodcutting")], [1, 25]);
  assert.ok(locAt(TREE.id, TREE.x, TREE.y), "it still stands");
  me.news();
  await tick(4); assert.equal(me.has(LOGS), 2);
  assert.ok(of(me.news(), "sound").some((s) => s.id === 2871));
  assert.ok(locAt(TREE.stump, TREE.x, TREE.y));
  assert.equal(locAt(TREE.crown, TREE.x - 1, TREE.y - 1, 1), undefined);
  await tick(58); assert.ok(locAt(TREE.stump, TREE.x, TREE.y));
  await tick(1); assert.ok(locAt(TREE.id, TREE.x, TREE.y) && locAt(TREE.crown, TREE.x - 1, TREE.y - 1, 1));
});

test("a tree that one player fells stops the other; a better hatchet counts; level and hatchet are asked for", options, async () => {
  const game = await lumbridge(BESIDE), { rolls, tick, locAt, world } = game, me = await enter(game, "Ann", BESIDE), other = await enter(game, "Bob", BESIDE), tree = locAt(TREE.id, TREE.x, TREE.y)!;
  me.news(); me.loc(tree, "Chop down"); await tick();
  assert.equal(of(me.news(), "message")[0].text, "You need a hatchet to chop down this tree.");
  me.player.backpack.add(RUNE); me.loc(tree, "Chop down"); await tick();
  assert.equal(of(me.news(), "message")[0].text, "You need a Woodcutting level of 50 to use that tool.");
  me.player.skills.load({ xp: { woodcutting: 1_013_330 }, shifts: {} }); // in tenths: 50
  other.player.backpack.add(BRONZE);
  // the rune hatchet at 50: 64 + 32 x 5.3 = 233.6, times 3.125 at 99; that is sure. Bronze at 1 is not.
  rolls.push(0.9999, 0, 0);
  me.loc(tree, "Chop down"); other.loc(tree, "Chop down");
  await tick(4);
  assert.deepEqual([me.has(LOGS), other.has(LOGS)], [1, 0]);
  await tick(8); assert.equal(other.has(LOGS), 0);
  const oak = world.ground.map.near(3192, 3213, 0, 0).find((l) => l.id === 38731)!;
  other.player.moveTo({ x: 3191, y: 3213, plane: 0 }); other.news();
  other.loc(oak, "Chop down"); await tick();
  assert.match(of(other.news(), "message")[0].text, /level of 10/);
});

test("every tree has a kind, and a stump that can't be chopped", options, async () => {
  const { world } = await lumbridge(FIELD);
  await world.ground.loadConfigs!([...TREES.values()].flatMap((t) => [t.id, t.stump]));
  const optionsAt = (id: number) => optionsOf(world.ground.config(id));
  for (const { id, kind, stump } of TREES.values()) {
    assert.ok(KINDS.has(kind), kind);
    assert.ok(optionsAt(id).some((o) => /^(chop|cut)/i.test(o)), `${id} can be chopped`);
    assert.ok(world.ground.config(stump) && !optionsAt(stump).some((o) => /^(chop|cut)/i.test(o)), `${stump} can't`);
  }
  assert.deepEqual([KINDS.get("oak")!.fell, KINDS.get("yew")!.respawn], [32, [25, 25]]);
});

// --- firemaking

const fireAt = (game: Game, { x, y }: Tile) => game.world.ground.map.near(x, y, 0, 0).find((l) => FIRES.includes(l.id));

test("logs go to the ground and the player aside at once; a tick later they burn; ashes are left", options, async () => {
  const game = await lumbridge(FIELD), { world, tick } = game, me = await enter(game, "Ann", FIELD), { player, has } = me;
  player.backpack.add(LOGS); me.news();
  me.item(LOGS, "Light"); await tick();
  assert.equal(of(me.news(), "message")[0].text, "You need a tinderbox to light a fire.");
  player.backpack.add(TINDERBOX);
  // as T264 to T266 of the recording
  await me.send({ type: "use_on_interface", component: component("1473:5"), child: player.backpack.slots.findIndex((s) => s?.id === TINDERBOX), item: TINDERBOX, on: { component: component("1473:5"), child: player.backpack.slots.findIndex((s) => s?.id === LOGS), item: LOGS } });
  const first = me.news();
  assert.ok(of(first, "animate").some((a) => a.animation === 25600));
  assert.deepEqual([has(LOGS), player.x, world.groundItems.all.map((i) => i.id), fireAt(game, FIELD)], [0, FIELD.x - 1, [LOGS], undefined]);
  await tick();
  assert.deepEqual([fireAt(game, FIELD)?.id, world.groundItems.all.length, me.xp("firemaking")], [70755, 0, 40]);
  assert.ok(of(me.news(), "sound").some((s) => s.id === 9759));
  await tick(199); assert.ok(fireAt(game, FIELD));
  await tick(1);
  assert.equal(fireAt(game, FIELD), undefined);
  assert.deepEqual(world.groundItems.all.map((i) => [i.id, i.x, i.y, i.owner]), [[ASHES, FIELD.x, FIELD.y, null]]);
});

test("no fire on a fire, above the player's level, or twice on a tile; who leaves before it burns has laid the logs down", options, async () => {
  const game = await lumbridge(FIELD), { world, tick } = game, me = await enter(game, "Ann", FIELD), other = await enter(game, "Bob", FIELD);
  for (const p of [me, other]) { p.player.backpack.add(TINDERBOX); p.player.backpack.add(LOGS, 3); }
  me.player.backpack.add(OAK_LOGS); me.news();
  me.item(OAK_LOGS, "Light"); await tick();
  assert.match(of(me.news(), "message")[0].text, /Firemaking level of 15/);
  me.item(LOGS, "Light"); other.item(LOGS, "Light");
  await tick(2);
  assert.deepEqual([me.xp("firemaking"), other.xp("firemaking")], [40, 0]);
  assert.deepEqual(world.groundItems.all.map((i) => i.owner), ["bob"]);
  me.player.moveTo(FIELD); me.news(); me.item(LOGS, "Light"); await tick();
  assert.equal(of(me.news(), "message")[0].text, "You can't light a fire here.");
  assert.equal(me.has(LOGS), 2);
  const away = { x: FIELD.x, y: FIELD.y + 3, plane: 0 };
  me.player.moveTo(away); me.item(LOGS, "Light"); world.leave(me.session);
  await tick(2);
  assert.equal(fireAt(game, away), undefined);
  assert.ok(world.groundItems.all.some((i) => i.id === LOGS && i.y === away.y));
});

test("logs on a fire: their own points and ticks, more for two, and life points after five; the boost is saved", options, async () => {
  assert.deepEqual([1, 2, 50, 98, 99, 110].map(boostOf), [1, 2, 26, 50, 50, 56]); // thousandths: 5.6% at 110
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-players-"));
  try {
    const game = await lumbridge(FIELD, { saves: savesIn(dir) }), { world, tick } = game, me = await enter(game, "Ann", { ...FIELD, x: FIELD.x + 1 }), other = await enter(game, "Bob", { ...FIELD, x: FIELD.x - 1 });
    const fire = world.locs.add({ ...FIELD, id: 70755 }, 90);
    for (const p of [me, other]) p.player.skills.load({ xp: { firemaking: 1_013_330, constitution: 11_540 }, shifts: {} });
    me.player.backpack.add(LOGS, 6); other.player.backpack.add(LOGS, 1);
    me.on(LOGS, fire);
    await tick(10); assert.deepEqual([me.has(LOGS), me.xp("firemaking")], [5, 101_333 + 50]);
    other.on(LOGS, fire);
    await tick(10); assert.deepEqual([me.xp("firemaking"), other.xp("firemaking")], [101_333 + 100.5, 101_333 + 50.5]);
    await tick(29); assert.equal(me.player.maxLifePoints, 1000);
    await tick(1); assert.equal(me.player.maxLifePoints, 1026);
    assert.equal(me.player.effects.get("bonfire")!.strength, 26);
    await tick(10); assert.equal(me.has(LOGS), 0);
    world.leave(me.session); await tick(2);
    assert.equal((await game.join("Ann")).player.maxLifePoints, 1026);
  } finally { fs.rmSync(dir, { recursive: true }); }
});
