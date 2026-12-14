import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { COARSE } from "../../rs3-mechanics/src/chance.ts";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { attempt, earn, effectiveLevel } from "../src/effects.ts";
import { gather } from "../src/gathering.ts";
import { gameData, NO_DATA } from "../src/gameData.ts";
import { nextGo, produce } from "../src/production.ts";
import { recipeOf } from "../src/recipes.ts";
import { repeat } from "../src/repeat.ts";
import { savesIn } from "../src/saves.ts";
import { Skills } from "../src/skills.ts";
import type { Storage } from "../src/storage.ts";
import { addToToolbelt, chooseTool, onToolbelt } from "../src/toolbelt.ts";
import { HERE, island, of, options } from "./island.ts";

const SHRIMP = 317, COOKED = 315, LOGS = 1511, COPPER = 436, TIN = 438, BAR = 2349, SHAFT = 52, FEATHER = 314, HEADLESS = 53, BRONZE = 1265, RUNE = 45548, HATCHETS = { category: 35 }, PICKAXES = { category: 67 };
const data = options.skip ? NO_DATA : gameData(path.resolve(import.meta.dirname, "../../../.local/cache"));
const texts = (packets: ServerPacket[]) => of(packets, "message").map((p) => p.text);

test("experience is kept in tenths, and each award rounds down", () => {
  const ups: [string, number, number][] = [], sent: ServerPacket[] = [], skills = new Skills((p) => sent.push(p), (...up) => ups.push(up));
  for (let i = 0; i < 3; i++) skills.addXp("mining", 1.056); // 4 damage
  assert.equal(skills.xpIn("mining"), 3);
  assert.deepEqual(of(sent, "stats").at(-1)!.stats, [{ skill: 14, level: 1, xp: 3 }]);
  skills.addXp("mining", 400);
  assert.deepEqual(ups, [["mining", 5, 4]]);
  skills.addXp("cooking", 300_000_000);
  assert.deepEqual([skills.xpIn("cooking"), skills.base("cooking"), skills.combatLevel], [200_000_000, 99, 3]);
});

test("boosts and drains change the level that is shown, and go back one at a time", () => {
  const sent: ServerPacket[] = [], skills = new Skills((p) => sent.push(p), () => {}), shown = () => of(sent, "stats").at(-1)!.stats[0].level;
  skills.boost("constitution", 3); skills.boost("constitution", 1);
  assert.deepEqual([skills.level("constitution"), skills.base("constitution"), shown()], [13, 10, 13]);
  skills.settle();
  assert.equal(shown(), 12);
  skills.drain("constitution", 50);
  assert.equal(shown(), 0);
  skills.restore("constitution", 4); skills.settle();
  assert.equal(skills.level("constitution"), 5);
  skills.restore("constitution", 99); skills.settle();
  assert.deepEqual([skills.level("constitution"), skills.saved.shifts], [10, {}]);
});

test("a save of before goes on with its experience in tenths; boosts and effects are kept", options, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-players-"));
  try {
    const first = await island(() => {}, { saves: savesIn(dir) }), me = await first.join("Ann");
    me.player.skills.boost("mining", 5); me.player.effects.start("juju", 50, 2); me.player.lifePoints = 700;
    first.world.leave(me.session); await first.tick();
    const file = path.join(dir, fs.readdirSync(dir)[0]), saved = JSON.parse(fs.readFileSync(file, "utf8")), { skills, effects, ...player } = saved.player;
    assert.equal(saved.version, 4);
    const { player: back } = await (await island(() => {}, { saves: savesIn(dir) })).join("Ann");
    assert.deepEqual([back.skills.level("mining"), back.effects.all.map((e) => [e.name, e.strength]), back.lifePoints], [6, [["juju", 2]], 700]);

    for (const version of [1, 2]) {
      fs.writeFileSync(file, JSON.stringify({ version, player: { ...player, xp: { mining: 44.65, constitution: 1154, smithing: 30.000000000000004 } } }));
      const { player: old } = await (await island(() => {}, { saves: savesIn(dir) })).join("Ann");
      assert.deepEqual(["mining", "constitution", "smithing", "cooking"].map((s) => old.skills.xpIn(s as "mining")), [44.6, 1154, 30, 0]);
    }
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test("a boost wears off a minute after entering, and an effect when its time is up", options, async () => {
  const { join, tick } = await island((game) => game.effect("half more", (strength, skill) => (skill === "fishing" ? [{ stage: "xp", share: strength / 100 }] : [])));
  await tick(7);
  const { player } = await join("Ann"), start = player.world.now;
  player.skills.boost("fishing", 2); player.effects.start("half more", 20, 50);
  earn(player, "fishing", 10); earn(player, "cooking", 10);
  await tick(99 - (player.world.now - start) - 2);
  assert.equal(player.skills.level("fishing"), 3);
  await tick(3);
  assert.equal(player.skills.level("fishing"), 2);
  earn(player, "fishing", 10);
  assert.deepEqual([player.skills.xpIn("fishing"), player.skills.xpIn("cooking")], [25, 10]);
});

test("life points above the most go when what raised it is over", options, async () => {
  const { join, tick } = await island((game) => game.effect("hardy", () => [{ stage: "most life points", share: 0.1 }])), { player } = await join("Ann"), most = player.maxLifePoints;
  player.effects.start("hardy", 3);
  player.setLifePoints(most * 2);
  assert.equal(player.lifePoints, most * 1.1);
  await tick(3);
  assert.equal(player.lifePoints, most);
});

test("invisible levels and other modifiers change a chance, not what a player may do", options, async () => {
  let roll = 0;
  const { join } = await island((game) => game.onModify((_, skill) => (skill === "woodcutting" ? [{ stage: "invisible level", add: 98 }, { stage: "chance", times: 0.5 }] : [])), { random: () => roll });
  const { player } = await join("Ann"), chance = { low: 0, high: 256 };
  assert.deepEqual([effectiveLevel(player, "woodcutting"), player.skills.level("woodcutting")], [99, 1]);
  const works = (at: number) => { roll = at; return attempt(player, "woodcutting", COARSE, chance); };
  assert.deepEqual([works(0.499), works(0.5), attempt(player, "fishing", COARSE, chance)], [true, false, false]);
});

test("life points follow Constitution and what adds to them", options, async () => {
  const { join } = await island((game) => game.onModify((player) => (player.worn.items.length ? [{ stage: "most life points", add: 250 }] : []))), { player } = await join("Ann");
  assert.equal(player.maxLifePoints, 1000);
  player.skills.boost("constitution", 5);
  assert.equal(player.maxLifePoints, 1000);
  player.worn.set(3, { id: 1205, amount: 1 });
  assert.equal(player.maxLifePoints, 1250);
});

test("a thing is repeated in the game's rhythm until it is no longer possible", options, async () => {
  const { join, tick, world } = await island(), me = await join("Ann"), { player } = me, start = world.now;
  const did: number[] = [], seen: number[] = [];
  player.start(() => repeat(player, { first: 2, every: 4, ahead: 1, animation: 100, ready: () => did.length < 3 || "That is enough.", act: () => { did.push(world.now - start); } }));
  for (let i = 0; i < 14; i++) { await tick(); }
  assert.deepEqual(did, [2, 6, 10]);
  assert.ok(texts(me.news()).includes("That is enough."));
  assert.deepEqual(seen, []);
  assert.equal(player.scripts.running, false);
});

test("the best catch is tried first, and only what the level allows", options, async () => {
  const rolls: number[] = [], { join, tick } = await island(() => {}, { random: () => rolls.shift() ?? 0.999 }), { player } = await join("Ann");
  const even = { profile: COARSE, endpoints: { low: 128, high: 128 } };
  const rewards = [{ item: TIN, xp: 99, level: 2 }, { item: COPPER, xp: 40, chance: even }, { item: SHRIMP, xp: 10, chance: even }];
  player.start(() => gather(player, { skill: "fishing", every: 1, rewards }));
  rolls.push(0.6, 0.6, 0.6, 0.4, 0.4); // nothing; the second; the first
  await tick(3);
  assert.deepEqual([TIN, COPPER, SHRIMP].map((i) => player.backpack.count(i)), [0, 1, 1]);
  assert.equal(player.skills.xpIn("fishing"), 50);
});

test("what is gathered fills a box that takes it, the backpack, and then the rest", options, async () => {
  const box = { first: 0, rest: 0 }, kept = (name: "first" | "rest", fills: Storage["fills"], most: number): Storage => ({
    fills, room: (_, item) => (item === LOGS ? most - box[name] : 0), add: (_, __, amount) => { box[name] += amount; }, count: () => 0, remove() {},
  });
  const { join, tick } = await island((game) => { game.storage(kept("first", "first", 2)); game.storage(kept("rest", "when full", 1)); }), me = await join("Ann"), { player } = me;
  player.backpack.add(COPPER, 27);
  player.start(() => gather(player, { skill: "woodcutting", every: 1, rewards: [{ item: LOGS, xp: 1 }] }));
  await tick(6);
  assert.deepEqual([box, player.backpack.count(LOGS), player.skills.xpIn("woodcutting")], [{ first: 2, rest: 1 }, 1, 4]);
  assert.ok(texts(me.news()).some((t) => /too full/.test(t)));
});

test("recipes come from the cache", options, () => {
  assert.deepEqual(recipeOf(data, COOKED), { entry: COOKED, item: COOKED, amount: 1, needs: [{ skill: "cooking", level: 1 }], unlocks: [], boosts: true, tools: [], materials: [[{ item: SHRIMP, amount: 1, each: false }]], xp: [{ skill: "cooking", points: 30 }], work: 0 });
  const dagger = recipeOf(data, 1205)!;
  assert.deepEqual([dagger.needs, dagger.unlocks, dagger.tools, dagger.work, dagger.xp], [[{ skill: "smithing", level: 1 }], [{ kind: 62, id: 187 }], [[2347]], 200, [{ skill: "smithing", points: 30 }]]);
  assert.ok(dagger.materials[0].some((c) => c.item === BAR && c.amount === 2));
  const headless = recipeOf(data, HEADLESS)!;
  assert.deepEqual([headless.amount, headless.xp[0].points, headless.materials.map((m) => m[0].each)], [15, 15, [true, true]]);
  assert.equal(recipeOf(data, LOGS), undefined);
});

test("a go takes all its materials or none, and the product keeps their place", options, async () => {
  const { join, tick } = await island(), me = await join("Ann"), { player } = me, { backpack } = player, recipe = recipeOf(data, BAR)!;
  backpack.add(LOGS, 24); backpack.set(24, { id: COPPER, amount: 1 }); backpack.set(25, { id: COPPER, amount: 1 }); backpack.set(27, { id: TIN, amount: 1 });
  player.start(() => produce(player, { recipe, every: 4 }));
  await tick(3);
  assert.equal(backpack.count(COPPER), 2);
  await tick(6);
  assert.deepEqual([backpack.slots[24]?.id, backpack.count(COPPER), backpack.count(TIN), backpack.count(BAR), player.skills.xpIn("smithing")], [BAR, 1, 0, 1, 1]);
  me.news();
  player.start(() => produce(player, { recipe, every: 4 }));
  await tick(5);
  assert.deepEqual([texts(me.news()).length, backpack.count(COPPER)], [1, 1]);
});

test("the last go makes as many as there is for", options, async () => {
  const { join, tick } = await island(), { player } = await join("Ann"), { backpack } = player, recipe = recipeOf(data, HEADLESS)!;
  backpack.add(SHAFT, 20); backpack.add(FEATHER, 40);
  assert.equal(nextGo(player, recipe)!.made, 15);
  player.start(() => produce(player, { recipe, every: 2 }));
  await tick(6);
  assert.deepEqual([backpack.count(HEADLESS), backpack.count(SHAFT), backpack.count(FEATHER), player.skills.xpIn("fletching")], [20, 0, 20, 20]);
});

test("what a recipe asks for besides levels is refused until content knows it", options, async () => {
  let atAnvil = false;
  for (const known of [false, true]) {
    const { join, tick } = await island((game) => { if (known) game.unlock(62, 187, () => atAnvil); }), { player } = await join("Ann"), recipe = recipeOf(data, 39)!;
    player.backpack.add(BAR, 2); player.backpack.add(2347);
    for (atAnvil of [false, true]) {
      player.start(() => produce(player, { recipe, every: 1, times: 1 }));
      await tick(3);
      assert.equal(player.backpack.count(39), known && atAnvil ? 75 : 0);
    }
  }
});

test("something burnt uses the materials up and teaches nothing", options, async () => {
  const { join, tick } = await island(), { player } = await join("Ann"), BURNT = 7954;
  player.backpack.add(SHRIMP, 2);
  player.start(() => produce(player, { recipe: recipeOf(data, COOKED)!, every: 1, times: 1, outcome: () => ({ item: BURNT, xp: false }) }));
  await tick(4);
  assert.deepEqual([player.backpack.count(BURNT), player.backpack.count(SHRIMP), player.skills.xpIn("cooking")], [1, 1, 0]);
});

test("the tool is the one that is held, else the best the level allows", options, async () => {
  const { join } = await island(), { player } = await join("Ann", HERE), { backpack, worn, skills } = player, choose = () => { const { tool, ...rest } = chooseTool(player, PICKAXES, "mining"); return [tool?.id, ...Object.values(rest)]; };
  assert.deepEqual(choose(), [undefined, undefined]);
  backpack.set(0, { id: RUNE, amount: 1 });
  assert.deepEqual(choose(), [undefined, 50]);
  assert.equal(addToToolbelt(player, { id: RUNE, amount: 1, slot: 0 }), false, "it takes the tool's level");
  backpack.set(1, { id: BRONZE, amount: 1 });
  assert.equal(addToToolbelt(player, { id: BRONZE, amount: 1, slot: 1 }), true);
  assert.deepEqual([player.vars.get(1102), onToolbelt(player, BRONZE), onToolbelt(player, RUNE)], [1 << 15, true, false]);
  assert.deepEqual(choose(), [BRONZE, "belt"]);
  skills.addXp("mining", 150_000);
  assert.deepEqual(choose(), [RUNE, "backpack"]);
  worn.set(3, { id: BRONZE, amount: 1 });
  assert.deepEqual(choose(), [BRONZE, "worn"]);
  worn.set(3, null);
  addToToolbelt(player, { id: RUNE, amount: 1, slot: 0 });
  assert.deepEqual([choose(), onToolbelt(player, BRONZE), chooseTool(player, HATCHETS, "woodcutting").tool], [[RUNE, "belt"], true, null]);
  assert.equal(backpack.slots[0]?.id, BRONZE, "the lesser one comes back");
});

test("the window of a level-up shows the skill and the level that was reached", options, async () => {
  const { player, news } = await (await island()).join("Ann"), shown = () => of(news(), "varcs").flatMap((p) => p.numbers).filter(({ id }) => id === 5188).map(({ value }) => [value & 63, value >>> 23]);
  player.skills.addXp("cooking", 388); // level 5
  assert.deepEqual(shown(), [[16, 5]]);
  player.skills.addXp("defence", 1154);
  assert.deepEqual(shown(), [[5, 10]]);
});
