// What quests are made of besides talk: their own monsters, cutscenes, and lamps as a reward.
import test from "node:test";
import assert from "node:assert/strict";
import type { Content } from "../src/content.ts";
import { cutscene } from "../src/content/cutscene.ts";
import { lamps } from "../src/content/lamps.ts";
import { NO_CHILD } from "../../rs3-protocol/src/index.ts";
import { component } from "../src/components.ts";
import { HERE, island, of, options } from "./island.ts";

const WARLOCK = 459, PRAYER_LAMP = 41379, CRAFTING_LAMP = 41353, COMBAT_LAMP = 41374, ANY_LAMP = 11137, TOME = 9656, AMULET = 1704;
const at = (dx: number) => ({ ...HERE, x: HERE.x + dx });

test("a quest's own monster attacks when it is told to, and is gone for good once it is dead", options, async () => {
  const deaths: number[] = [], { world, tick, join } = await island((game) => game.onNpcDeath((_, npc) => { deaths.push(npc.type); }), { monsters: () => ({ lp: 5000 }) }), { player } = await join("Ann");
  const boss = world.npcs.spawn({ id: WARLOCK, ...at(1) }, player), before = world.npcs.all.length;
  world.combat.provoke(boss, player);
  for (let i = 0; i < 100 && player.lifePoints === player.maxLifePoints; i++) await tick();
  assert.ok(player.lifePoints < player.maxLifePoints);
  player.setLifePoints(1e6); boss.lifePoints = 1;
  world.combat.start(player, boss);
  for (let i = 0; i < 100 && !deaths.length; i++) await tick();
  assert.deepEqual(deaths, [WARLOCK]);
  await tick(60);
  assert.deepEqual([world.npcs.all.length, world.view(player).sees(boss)], [before - 1, false]);
});

test("content hears of a player's death, of one who leaves, and of one who comes by teleport", options, async () => {
  const heard: string[] = [], { world, tick, join } = await island((game) => {
    game.onDeath((p) => { heard.push(`death at ${p.x - HERE.x} with ${p.lifePoints === p.maxLifePoints}`); });
    game.onLeave((p) => { p.counters.set("left", 1); heard.push("leave"); });
    game.onArrive({ from: at(5), to: at(6), plane: 0 }, () => { heard.push("arrive"); });
  }, { saves: { load: () => null, names: () => [], save: (p) => { if (p.counters?.left) heard.push("saved"); } } }), { player, session } = await join("Ann");
  world.teleport(player, at(5)); world.teleport(player, at(6));
  assert.deepEqual(heard, ["arrive"]);
  world.combat.harm(player, 1e6); await tick(6);
  world.leave(session); await tick();
  assert.deepEqual(heard, ["arrive", "death at 0 with true", "leave", "saved"]);
});

test("a varbit that is kept follows what it is about, however that came", options, async () => {
  const WEARS = 10792, { tick, join } = await island((game) => game.keepBit(WEARS, (p) => p.worn.has(AMULET))), { player } = await join("Ann"), neck = 2;
  assert.equal(player.vars.bit(WEARS), 0);
  player.worn.set(neck, { id: AMULET, amount: 1 }); await tick();
  assert.equal(player.vars.bit(WEARS), 1);
  player.worn.set(neck, null); await tick();
  assert.equal(player.vars.bit(WEARS), 0);
});

test("what is there for a while can stay longer, and never goes sooner for that", options, async () => {
  const CHEST = 89483, { world, tick } = await island(), there = () => !!world.locs.find(CHEST, at(1));
  const chest = world.locs.add({ id: CHEST, ...at(1) }, 5);
  await tick(3);
  world.locs.stay(chest, 10); world.locs.stay(chest, 1);
  await tick(9); assert.ok(there());
  await tick(); assert.ok(!there());
});

test("something flies to a tile where nobody is, for who sees where it comes from", options, async () => {
  const { world, join } = await island(), ann = await join("Ann"), cat = await join("Cat", { ...HERE, x: HERE.x + 200 }), ghost = world.npcs.spawn({ id: WARLOCK, ...at(1) });
  ann.news(); cat.news();
  world.projectile(ghost, at(8), { id: 668, start: 0, end: 50, fromHeight: 0, toHeight: 0, progress: 0 });
  const [flies] = of(ann.news(), "projectile");
  assert.deepEqual([flies.toX, flies.toY, flies.to], [at(8).x * 2 + 1, HERE.y * 2 + 1, []]);
  assert.equal(of(cat.news(), "projectile").length, 0);
});

test("a cutscene puts everything back, also for who leaves in the middle", options, async () => {
  const { world, tick, join } = await island(), { player, session, news } = await join("Ann"), hidden = () => of(news(), "varcs").flatMap((p) => p.numbers).filter(({ id }) => id === 3693).map(({ value }) => value); // the windows of the Classic layout
  const open = () => [1473, 1430, 590].map((group) => player.screen.isOpen(group)), before = open(), marked = () => [player.vars.bit(207), player.vars.get(1114)];
  let during: boolean[] = [];
  const play = () => cutscene(player, async () => { during = open(); await player.delay(3); });
  player.start(play); await tick(4);
  assert.ok(player.locked && during.join() !== before.join());
  assert.deepEqual([marked(), hidden()], [[1, 2], [1]]);
  await tick(10);
  assert.deepEqual([player.locked, player.scripts.running, open(), marked()], [false, false, before, [0, 0]]);
  assert.deepEqual(hidden(), [0]);
  player.start(play); await tick(4);
  world.leave(session); await tick();
  assert.deepEqual([open(), marked(), hidden()], [before, [0, 0], [1, 0]]);
});

const lamped = async (write: (game: Content) => void = () => {}) => {
  const world = await island((game) => { lamps(game); write(game); }), me = await world.join("Ann"), { player } = me;
  return { ...world, ...me, me, says: () => of(me.news(), "message").map((m) => m.text), use: async (item: number) => { me.news(); await me.click("1473:5", { child: player.backpack.slots.findIndex((s) => s?.id === item), item, option: [1, 2, 3, 7, 8][world.world.data.item(item)!.inventoryActions.findIndex((o) => /^(rub|read)$/i.test(o ?? ""))] }); await world.tick(); } };
};

test("a lamp for one skill gives what the cache says, once", options, async () => {
  const { player, use, says, send, tick } = await lamped();
  player.backpack.add(PRAYER_LAMP); player.backpack.add(AMULET);
  const answer = async (button: "847:13" | "847:22") => { await send({ type: "resume", component: component(button), child: -1 }); await tick(); };
  await use(PRAYER_LAMP); assert.ok(player.screen.isOpen(847)); await answer("847:13");
  assert.deepEqual([player.skills.xpIn("prayer"), player.screen.isOpen(847)], [0, false], "they said no");
  await use(PRAYER_LAMP); await answer("847:22"); await use(PRAYER_LAMP);
  assert.deepEqual([player.skills.xpIn("prayer"), player.backpack.count(PRAYER_LAMP)], [125, 0]);
  await use(AMULET);
  assert.deepEqual(says(), ["Nothing interesting happens."], "what is no lamp");
});

test("a lamp for one skill asks beside the picture of that skill: 1482 is Prayer's, as recorded (T640)", options, async () => {
  const { player, me, use } = await lamped();
  for (const [lamp, picture] of [[PRAYER_LAMP, 1482], [CRAFTING_LAMP, 1488]]) {
    player.backpack.add(lamp);
    await use(lamp);
    assert.deepEqual(of(me.news(), "script").filter((p) => p.id === 3959).map((p) => p.args[5]), [picture]);
  }
});

test("other lamps and tomes ask for a skill in the game's window, and check the answer", options, async () => {
  const { player, use, says, send, tick } = await lamped(), choose = async (choice: number) => { await send({ type: "resume", component: component("1263:74"), child: choice }); await tick(); };
  const ATTACK = 1, PRAYER = 7, MINING = 13;
  player.skills.addXp("attack", 1e6); player.skills.addXp("mining", 1e6);
  const before = player.skills.xpIn("attack");
  player.backpack.add(COMBAT_LAMP);
  await use(COMBAT_LAMP);
  assert.ok(player.screen.isOpen(1263));
  await send({ type: "resume", component: component("1263:82"), child: NO_CHILD }); await tick();
  assert.ok(!player.screen.isOpen(1263), "later");
  await use(COMBAT_LAMP); await choose(MINING);
  assert.match(says().join(), /Mining/);
  await use(COMBAT_LAMP); await choose(99);
  assert.equal(player.backpack.count(COMBAT_LAMP), 1, "nothing for a wrong skill");
  await use(COMBAT_LAMP); await choose(ATTACK);
  assert.deepEqual([player.skills.xpIn("attack") - before, player.backpack.count(COMBAT_LAMP)], [4825, 0]);
  player.backpack.add(ANY_LAMP);
  await use(ANY_LAMP); await choose(PRAYER);
  assert.match(says().join(), /level 30 in Prayer/);
  const mining = player.skills.xpIn("mining");
  player.backpack.add(TOME);
  for (const chapter of [TOME, TOME + 1, TOME + 2]) { await use(chapter); await choose(MINING); }
  assert.deepEqual([player.skills.xpIn("mining") - mining, player.backpack.count(TOME + 2)], [6000, 0]);
});

test("the account summary is filled in again after a cutscene", options, async () => {
  const { tick, join } = await island(), { player, news } = await join("Ann");
  news(); player.start(() => cutscene(player, () => player.delay(2))); await tick(12);
  const got = news(), opened = got.findIndex((p) => p.type === "if_open" && p.group === 1656), after = (text: string) => got.findIndex((p, i) => i > opened && p.type === "if_text" && p.component >>> 16 === 1656 && p.text === text);
  assert.ok(opened >= 0 && after("Ann") > 0 && after("0/1,383") > 0);
  assert.ok(got.slice(opened).some((p) => p.type === "script" && p.id === 21654));
});
