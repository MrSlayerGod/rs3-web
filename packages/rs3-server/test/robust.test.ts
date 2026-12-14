// Unlucky and greedy use of the skills: two things at once, clicking faster than the game, dying halfway (skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openBank } from "../src/bank.ts";
import { component } from "../src/components.ts";
import type { Content } from "../src/content.ts";
import { combatControls } from "../src/content/skills/combat.ts";
import { constitution } from "../src/content/skills/constitution.ts";
import { cooking } from "../src/content/skills/cooking.ts";
import { facilities } from "../src/content/skills/facilities.ts";
import { farming } from "../src/content/skills/farming.ts";
import { firemaking } from "../src/content/skills/firemaking.ts";
import { fishing } from "../src/content/skills/fishing.ts";
import { making } from "../src/content/skills/making.ts";
import { metal } from "../src/content/skills/metal.ts";
import { progressOf } from "../src/content/skills/mining.ts";
import { rockNamed } from "../src/content/skills/miningRocks.ts";
import { prayer } from "../src/content/skills/prayer.ts";
import { runecrafting } from "../src/content/skills/runecrafting.ts";
import { slayer } from "../src/content/skills/slayer.ts";
import { projectsOf, itemOf } from "../src/content/skills/unfinished.ts";
import { thieving } from "../src/content/skills/thieving.ts";
import { woodcutting } from "../src/content/skills/woodcutting.ts";
import { optionsOf } from "../src/ground.ts";
import type { Player } from "../src/player.ts";
import { savesIn } from "../src/saves.ts";
import { hostile, seeded } from "./hostile.ts";
import { HERE, island, options } from "./island.ts";

const LOGS = 1511, KNIFE = 946, SHAFTS = 52, BRONZE_PICKAXE = 1265, BONES = 526, ASHES = 20264, DAGGER = 1205, COPPER_ROCK = 113026, FURNACE = 113261, ANVIL = 113262, FORGE = 113259, BAR = 2349, HAMMER = 2347, TIN = 438, COPPER = 436, MAN = 1;
const BACKPACK = "1473:5", MAKE = "1370:31", WINDOW = 1370, METAL_WINDOW = 37;
const WORKED = ["crafting", "fletching", "mining", "smithing", "cooking", "firemaking", "thieving", "herblore", "farming"];
const skills = (game: Content) => { for (const part of [combatControls, constitution, prayer, making, facilities, farming, metal, fishing, woodcutting, firemaking, cooking, runecrafting, thieving, slayer]) part(game); };
const beside = (dx: number, dy: number) => ({ x: HERE.x + dx, y: HERE.y + dy, plane: 0 });
const slotOf = (player: Player, id: number) => player.backpack.slots.findIndex((s) => s?.id === id);

test("a window opened again stays open, and works", options, async () => {
  const { join, tick } = await island(skills), me = await join("Ann"), { player } = me, { backpack } = player;
  backpack.add(KNIFE); backpack.add(LOGS, 3);
  const craft = () => player.world.use("item", player, LOGS, "Craft", { id: LOGS, amount: 1, slot: slotOf(player, LOGS) });
  craft(); await tick();
  assert.ok(player.screen.isOpen(WINDOW));
  craft(); await tick();
  assert.ok(player.screen.isOpen(WINDOW), "the first one's cleaning up does not close the second");
  await me.resume(MAKE);
  await tick(6);
  assert.ok(backpack.has(SHAFTS));
});

test("a furnace clicked again keeps its window", options, async () => {
  const { world, join, tick } = await island(skills), me = await join("Ann"), { player } = me;
  await world.ground.loadConfigs!([FURNACE]);
  const furnace = world.locs.add({ id: FURNACE, ...beside(1, 0) }), click = () => me.send({ type: "use_loc", id: furnace.id, x: furnace.x, y: furnace.y, level: 0, shape: 10, option: optionsOf(world.ground.config(FURNACE)).indexOf("Smelt") });
  player.backpack.add(TIN); player.backpack.add(COPPER);
  await click(); await tick(2); // walks to its front
  for (let i = 0; i < 3; i++) { await click(); assert.ok(player.screen.isOpen(METAL_WINDOW), `click ${i}`); }
});

test("who dies while stunned stays where they fell until they wake up", options, async () => {
  const { world, join, tick } = await island(skills), me = await join("Ann"), { player } = me;
  player.moveTo(beside(3, 3));
  player.start(() => player.uninterrupted(() => player.delay(5)));
  await tick();
  world.combat.harm(player, player.lifePoints);
  await tick();
  assert.equal(player.locked, "everything");
  await me.send({ type: "walk", x: HERE.x, y: HERE.y });
  await tick(4);
  assert.deepEqual([player.lifePoints, player.x, player.y, player.locked], [player.maxLifePoints, world.spawn.x, world.spawn.y, false]);
});

test("clicking again and again does not mine faster", options, async () => {
  const { world, join, tick } = await island(skills, { random: () => 0.5 }), rock = world.locs.add({ id: COPPER_ROCK, ...beside(1, 0) }), copper = rockNamed("copper");
  const wait = async (name: string, restless: boolean) => {
    const { player } = await join(name), mine = () => world.use("loc", player, rock.id, "Mine", rock);
    player.backpack.add(BRONZE_PICKAXE);
    mine();
    for (let i = 1; i <= 18; i++) { await tick(); if (restless && i % 2 === 0) mine(); }
    return progressOf(player, copper) + 40 * player.backpack.count(COPPER);
  };
  assert.ok(await wait("Bob", true) <= await wait("Ann", false));
});

test("a backpack of ashes is not scattered in one tick", options, async () => {
  const { world, join, tick } = await island(skills), { player, session } = await join("Ann");
  player.backpack.add(ASHES, 10);
  for (let slot = 0; slot < 10; slot++) world.receive(session, { type: "if_button", component: component(BACKPACK), child: slot, item: ASHES, option: 1 });
  await tick(2);
  assert.ok(player.backpack.count(ASHES) >= 9);
});

test("who starts to work stops fighting and following", options, async () => {
  const { world, join, tick } = await island(skills, { npcs: [{ ...beside(1, 0), id: 25282 }], monsters: () => ({ lp: 5000 }) }), me = await join("Ann"), bob = await join("Bob"), { player } = me;
  player.backpack.add(KNIFE); player.backpack.add(LOGS, 3);
  const work = async () => { world.use("item", player, LOGS, "Craft", { id: LOGS, amount: 1, slot: slotOf(player, LOGS) }); await tick(); await me.resume(MAKE); };
  world.combat.start(player, world.npcs.all[0]);
  await work();
  assert.equal(player.enemy, null);
  await me.send({ type: "use_player", index: bob.player.index, option: 2 });
  await work();
  assert.equal(player.following, null);
});

test("unfinished items keep their work in the bank, in a save and coming out again", options, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-players-"));
  try {
    const { world, join, tick } = await island(skills, { saves: savesIn(dir) }), me = await join("Ann"), projects = [{ work: 50, heat: 100, xpLeft: 225 }, { work: 120, heat: 0, xpLeft: 120 }].map((p) => itemOf(world.data, { product: DAGGER, ...p }));
    projects.forEach((p, i) => me.player.backpack.set(i, p));
    openBank(me.player);
    await me.click("517:15", { child: 1, item: projects[0].id, option: 2 });
    assert.deepEqual([me.player.bank.slots[0], me.player.backpack.items], [projects[1], [projects[0]]], "the one that was clicked");
    await me.click("517:39");
    assert.deepEqual(me.player.bank.items, [projects[1], projects[0]]);
    world.leave(me.session); await tick();
    const again = await join("Ann");
    openBank(again.player);
    await again.click("517:201", { child: 1, item: projects[0].id, option: 7 });
    assert.equal(again.player.bank.items.length, 0);
    assert.deepEqual(projectsOf(again.player).map((p) => p.work).sort((a, b) => a - b), [50, 120]);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

for (const seed of [11, 12, 13, 14]) test(`random packets at every kind of work break nothing (${seed})`, options, async (t) => {
  const seen: unknown[] = [], random = seeded(seed), stored = new Map<string, string>();
  t.mock.method(console, "error", (...what: unknown[]) => { seen.push(what.at(-1)); });
  const saves = { load: (a: string) => JSON.parse(stored.get(a) ?? "null"), save: (p: { account: string }) => { stored.set(p.account, JSON.stringify(p)); }, names: () => [] };
  const { world, join, tick } = await island(skills, { random, saves, npcs: [{ ...beside(0, 3), id: MAN }, { ...beside(2, 3), id: 25282 }], monsters: () => ({ lp: 900 }) });
  t.mock.method(Math, "random", random);
  await world.ground.loadConfigs!([COPPER_ROCK, FURNACE, ANVIL, FORGE]);
  for (const [id, x, y] of [[COPPER_ROCK, 1, 0], [FURNACE, -2, 0], [ANVIL, 0, 2], [FORGE, 2, 2]]) world.locs.add({ id, ...beside(x, y) });
  /** What an eager player does: any work with what is around and in the backpack. */
  const eager = (player: Player) => {
    const one = <T>(from: readonly T[]) => from[Math.floor(random() * from.length)], { world: { npcs } } = player;
    const slot = Math.floor(random() * 28), item = player.backpack.slots[slot], option = item && one(world.data.item(item.id)!.inventoryActions.filter((o) => o !== null));
    const loc = one(world.ground.map.near(player.x, player.y, 0, 1).filter((l) => [COPPER_ROCK, FURNACE, ANVIL, FORGE].includes(l.id) || optionsOf(world.ground.config(l.id)).includes("Use")));
    if (item && option && random() < 0.5) world.use("item", player, item.id, option, { ...item, slot });
    else if (loc) world.use("loc", player, loc.id, one(optionsOf(world.ground.config(loc.id)).filter(Boolean)), loc);
    else world.use("npc", player, MAN, "Pickpocket", npcs.all[0]);
  };
  const names = ["Ann", "Bob", "Cat"], players = await Promise.all(names.map((name) => join(name))), make = hostile(world, random);
  const stock = [KNIFE, LOGS, LOGS, 590, BRONZE_PICKAXE, HAMMER, BAR, BAR, BAR, TIN, COPPER, TIN, COPPER, BONES, ASHES, 1929, 1933, 317, 1733, 1734, 1741, 1755, 1623, 5358, 5340, 199, 44779];
  for (const { player } of players) {
    player.skills.load({ xp: Object.fromEntries(WORKED.map((s) => [s, 3_000_000])), shifts: {} });
  }
  for (let i = 0; i < 1000; i++) {
    for (const [n, name] of names.entries()) {
      const { player, session } = players[n];
      if (random() < 0.02) player.backpack.clear();
      if (random() < 0.3) player.backpack.add(stock[Math.floor(random() * stock.length)]);
      if (random() < 0.02) openBank(player);
      if (random() < 0.1 && !player.locked) { player.interrupt(); player.moveTo(random() < 0.5 ? HERE : beside(-1, 2)); eager(player); }
      if (random() < 0.01) { world.leave(session); await tick(); players[n] = await join(name); continue; }
      if (random() < 0.3) world.receive(session, { type: "resume", component: component(MAKE), child: 0xffff });
      if (random() < 0.3) world.receive(session, { type: "if_button", component: component("37:137"), child: 0xffff, item: -1, option: 1 });
      if (random() < 0.1) for (let k = Math.floor(random() * 4); k > 0; k--) world.receive(session, make(player));
    }
    await tick();
    for (const { player: p } of players) {
      for (const c of [p.backpack, p.worn, p.bank, p.metalBank]) for (const item of c.items) assert.ok(Number.isInteger(item.amount) && item.amount > 0 && (item.amount === 1 || c.stacks(item.id)), JSON.stringify(item));
      assert.ok(Number.isInteger(p.lifePoints) && p.lifePoints >= 0 && p.lifePoints <= p.maxLifePoints);
      for (const [skill, xp] of Object.entries(p.skills.saved.xp)) assert.ok(Number.isInteger(xp) && xp >= 0, `${skill} ${xp}`);
    }
  }
  assert.deepEqual(seen, []);
  const learnt = new Set(players.flatMap(({ player: p }) => Object.entries(p.skills.saved.xp).filter(([s, xp]) => xp > (s === "constitution" ? 11_540 : WORKED.includes(s) ? 3_000_000 : 0)).map(([s]) => s)));
  assert.ok(learnt.size >= 4, `work was done: ${[...learnt]}`);
  await tick(12); // whoever is stunned or dying
  for (const { player, send } of players) {
    player.moveTo(HERE);
    await send({ type: "walk", x: HERE.x, y: HERE.y - 1 });
    await tick(2);
    assert.deepEqual([player.locked, player.scripts.running, player.screen.hasModal, player.enemy], [false, false, false, null]);
  }
});
