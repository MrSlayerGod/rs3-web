import { test } from "node:test";
import assert from "node:assert/strict";
import { combatControls } from "../src/content/skills/combat.ts";
import { gather } from "../src/gathering.ts";
import { walkThrough } from "../src/passage.ts";
import { HERE, island, MINE, of, options } from "./island.ts";

const RAT = 25282, DAGGER = 1205, BONES = 526, NET = 303, SHRIMP = 42298;
const STRONG = { level: 100, lifePoints: 5000, ticks: 4, xp: undefined, maxHit: 900, accuracy: 10_000, armour: 0, style: 1, weakness: 7, affinity: { weak: 90, advantage: 70, same: 60, other: 50 } };
const rat = { id: RAT, x: MINE.x + 3, y: MINE.y, plane: 0 };

test("a fight: walk up, hit every third tick, xp, loot and a new rat", options, async () => {
  const deaths: number[] = [];
  const { world, join, tick } = await island((game) => {
    game.fighter(RAT, { flinch: 33923, death: 33929, respawn: 2, drops: [{ item: BONES }] });
    game.onNpcDeath((_, npc) => { deaths.push(npc.type); });
  }, { npcs: [rat], monsters: () => ({ lp: 250 }) });
  const me = await join("Ann", MINE), [enemy] = world.npcs.all;
  me.player.worn.set(3, { id: DAGGER, amount: 1 });
  const option = enemy.config!.options.indexOf("Attack");
  assert.ok(option >= 0, `options: ${enemy.config!.options}`);
  me.news();
  await me.send({ type: "use_npc", index: enemy.who.index, option });
  const swings: number[] = [], windows: unknown[] = [];
  for (let i = 0; i < 40 && !deaths.length; i++) {
    await tick();
    const news = me.news();
    if (of(news, "animate").some((p) => !p.who.npc)) swings.push(world.now);
    windows.push(...of(news, "script").filter((p) => p.id === 82).map((p) => p.args.slice(0, 3)));
  }
  assert.deepEqual(windows, [["Giant rat", 3, 256], ["Giant rat", 3, -1]], "the target's window, with the picture of its weakness, and again at the first blow");
  assert.deepEqual(deaths, [RAT]);
  assert.ok(swings.length > 1 && swings.slice(1).every((at, i) => at - swings[i] === 3), `swings at ${swings}`);
  assert.ok(me.player.skills.xpIn("attack") > 0);
  assert.ok(me.player.vars.get(679) > 0, "adrenaline");
  assert.equal(world.groundItems.all[0].id, BONES);
  assert.equal(enemy.hidden, true);
  await tick(3);
  assert.equal(enemy.hidden, false);
  assert.equal(enemy.lifePoints, 250);
});

test("an arrow flies, is used up and may lie under the target", options, async () => {
  const { world, join, tick } = await island(() => {}, { npcs: [rat], monsters: () => ({ lp: 10_000 }) });
  const me = await join("Ann", { ...MINE }), [enemy] = world.npcs.all;
  me.player.worn.set(3, { id: 841, amount: 1 }); me.player.worn.set(13, { id: 882, amount: 3 });
  me.news();
  await me.send({ type: "use_npc", index: enemy.who.index, option: enemy.config!.options.indexOf("Attack") });
  await tick(14);
  const packets = me.news();
  assert.equal(of(packets, "projectile").filter((p) => p.id === 10).length, 3);
  assert.equal(of(packets, "hit").filter((p) => p.who.npc && (p.mark === 136 || p.mark === 137)).length, 3);
  assert.equal(me.player.worn.slots[13], null);
  assert.equal(me.player.enemy, null, "no arrows left");
});

test("who dies wakes up at the start with full life points", options, async () => {
  const { world, join, tick } = await island(() => {}, { random: () => 0.5 }), { player } = await join("Ann", MINE);
  world.npcs.spawn({ ...rat, x: MINE.x + 1 });
  const [enemy] = world.npcs.all;
  Object.defineProperty(enemy, "stats", { value: STRONG });
  enemy.lifePoints = 5000; world.combat.provoke(enemy, player);
  for (let i = 0; i < 100 && player.x === MINE.x; i++) await tick();
  assert.deepEqual([player.x, player.y], [world.spawn.x, world.spawn.y]);
  assert.equal(player.lifePoints, player.maxLifePoints);
  assert.equal(player.locked, false);
});

test("gathering asks for the tool, goes on until the backpack is full, and stops when walking", options, async () => {
  const { join, tick } = await island(), me = await join("Ann"), { player } = me;
  const fishing = { skill: "fishing", tool: { kind: { items: [NET] }, missing: "You need a net." }, animation: 24930, every: 2, rewards: [{ item: SHRIMP, xp: 10 }] } as const;
  me.news();
  player.start(() => gather(player, fishing));
  await tick();
  assert.deepEqual(of(me.news(), "message").map((p) => p.text), ["You need a net."]);
  player.give(NET);
  await me.click("1473:5", { child: 0, item: NET, option: 7 }); // onto the tool belt
  assert.equal(player.vars.get(1102), 1 << 14);
  player.start(() => gather(player, fishing));
  await tick(6);
  assert.equal(player.backpack.count(SHRIMP), 3);
  assert.equal(player.skills.xpIn("fishing"), 30);
  await me.send({ type: "walk", x: HERE.x - 1, y: HERE.y });
  await tick(5);
  assert.equal(player.backpack.count(SHRIMP), 3);
});

test("a door opens for one player and closes behind them", options, async () => {
  const DOOR = { closed: 110900, open: 110901 };
  const { world, join, tick } = await island((game) => game.onLoc(DOOR.closed, "Open", (player, door) => walkThrough(player, door, { [DOOR.closed]: DOOR.open })));
  const me = await join("Ann", { x: 3826, y: 4253, plane: 0 }), door = world.locs.find(DOOR.closed, { x: 3826, y: 4253, plane: 0 })!;
  me.news();
  await me.send({ type: "use_loc", id: door.id, x: door.x, y: door.y, level: door.level, shape: door.type, option: 0 });
  await tick(5);
  // the recording has the same ids, tiles and rotations
  const added = of(me.news(), "locs").flatMap((p) => p.added.map((l) => [l.id, l.x, l.y, l.rotation]));
  assert.deepEqual(added, [[83, 3826, 4253, 1], [110901, 3826, 4254, 2], [110900, 3826, 4253, 1]]);
  assert.deepEqual([me.player.x, me.player.y], [3826, 4254]);
});

test("who fights sees their own hit marks, others paler ones; adrenaline drains some time after the fight", options, async () => {
  const { world, join, tick } = await island((game) => { game.fighter(RAT, { respawn: 100 }); }, { npcs: [{ ...rat, x: MINE.x + 1 }], monsters: () => ({ lp: 20 }) });
  const ann = await join("Ann", MINE), bob = await join("Bob", MINE), [enemy] = world.npcs.all;
  ann.player.worn.set(3, { id: DAGGER, amount: 1 });
  const marks = (packets: ReturnType<typeof ann.news>) => of(packets, "hit").filter((p) => p.who.npc).map((p) => p.mark);
  await ann.send({ type: "use_npc", index: enemy.who.index, option: enemy.config!.options.indexOf("Attack") });
  for (let i = 0; i < 20 && !enemy.hidden; i++) await tick();
  const own = marks(ann.news()), others = marks(bob.news());
  assert.ok(own.length > 0 && own.every((mark) => mark === 133 || mark === 134), `${own}`);
  assert.deepEqual(others, own.map((mark) => mark + 17));
  const full = ann.player.vars.get(679);
  assert.ok(full > 0);
  while (world.now < ann.player.fought + 17) await tick();
  assert.equal(ann.player.vars.get(679), full);
  await tick();
  assert.equal(ann.player.vars.get(679), Math.max(0, full - 50));
});

test("an NPC goes round what is in its way, and one that crawls takes two ticks for a step", options, async () => {
  const at = { id: RAT, x: 3682, y: 4321, plane: 0 }, { world, tick, join } = await island(() => {}, { npcs: [at] }), [walker] = world.npcs.all; // a few open tiles
  await join("Ann", { ...at, x: at.x - 6 }); // nobody walks with no one near
  walker.goal = { x: at.x + 3, y: at.y + 1, plane: 0 };
  await tick();
  assert.deepEqual([walker.x, walker.y], [at.x + 1, at.y + 1], "diagonally first");
  walker.moveTo(at);
  world.npcs.spawn({ ...at, x: at.x + 1, y: at.y + 1 });
  walker.goal = { x: at.x + 2, y: at.y + 1, plane: 0 };
  await tick();
  assert.deepEqual([walker.x, walker.y], [at.x + 1, at.y], "along one side");

  const crawler = world.npcs.spawn({ ...at, x: at.x + 3, y: at.y + 3 });
  Object.defineProperty(crawler, "crawls", { value: true });
  crawler.goal = { x: at.x, y: at.y + 3, plane: 0 };
  await tick(4);
  assert.equal(crawler.x, at.x + 1);
});

test("a new level has its skill's jingle, is marked as news, and counts in the total", options, async () => {
  const { join } = await island(), me = await join("Ann"), { vars, skills } = me.player, total = vars.bit(3261);
  me.news();
  skills.addXp("fletching", 83);
  const news = me.news();
  assert.deepEqual(of(news, "music").map((p) => [p.id, p.jingle]), [[18255, true]]);
  assert.deepEqual([vars.get(6094), vars.get(1227), vars.bit(3261)], [19, 1 << 11, total + 1]);
});

test("the action bar follows the weapon, and draws itself again only when it changes", options, async () => {
  const { join } = await island(combatControls), me = await join("Ann"), { player } = me, { vars, backpack } = player, STAFF = 1379;
  vars.set(13846, 1);
  for (const id of [DAGGER, STAFF, 841]) backpack.add(id);
  const lists: number[] = [], changes: number[] = [];
  for (const id of [DAGGER, STAFF, 841]) {
    await me.click("1473:5", { child: backpack.slots.findIndex((s) => s?.id === id), item: id, option: 2 });
    lists.push(vars.get(13848)); changes.push(vars.get(13849));
  }
  assert.deepEqual(lists, [17623, 17525, 17696]);
  assert.equal(new Set(changes).size, 3);
  me.news();
  await me.click("1430:66");
  assert.deepEqual(of(me.news(), "message").map((p) => p.text), ["You don't have a target."]);
});

test("an NPC steps beside who stands diagonally from it, and strikes", options, async () => {
  const { world, join, tick } = await island(() => {}, { npcs: [{ ...rat, x: MINE.x + 1, y: MINE.y + 1 }], random: () => 0.5 }), me = await join("Ann", MINE), [enemy] = world.npcs.all;
  Object.defineProperty(enemy, "stats", { value: STRONG });
  world.combat.provoke(enemy, me.player);
  me.news();
  await tick(4);
  assert.equal(Math.abs(enemy.x - MINE.x) + Math.abs(enemy.y - MINE.y), 1);
  assert.ok(of(me.news(), "hit").some(({ who }) => !who.npc));
});
