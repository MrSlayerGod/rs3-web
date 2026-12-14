import { test } from "node:test";
import assert from "node:assert/strict";
import { xpForLevel } from "../../rs3-mechanics/src/xp.ts";
import { loadoutOf } from "../src/combat/loadout.ts";
import { combatControls } from "../src/content/skills/combat.ts";
import { constitution } from "../src/content/skills/constitution.ts";
import { prayer } from "../src/content/skills/prayer.ts";
import { prayersOf } from "../src/prayers.ts";
import type { Skill } from "../src/skills.ts";
import { HERE, island, of, options } from "./island.ts";

const BOOK = "1458:41", Row = { skin: 0, strength: 1, reflexes: 2, force: 3, mystic: 6, heal: 10, protectItem: 11, magic: 13, melee: 15, piety: 22 };
const BONES = 526, IMPIOUS = 20264, HOLY_SYMBOL = 1718, ALTAR = 409, STATUE = 2873, CAKE = 1891, LOBSTER = 379, RAW = 317;

async function praying(levels: Partial<Record<Skill, number>> = {}) {
  const made = await island((game) => { combatControls(game); constitution(game); prayer(game); }, { random: () => 0.5 }), me = await made.join("Ann"), { player } = me;
  for (const [skill, level] of Object.entries(levels)) player.skills.addXp(skill as Skill, xpForLevel(level) - player.skills.xpIn(skill as Skill));
  player.restorePrayer();
  player.setLifePoints(player.maxLifePoints);
  me.news();
  const click = (row: number) => me.click(BOOK, { child: row }), says = () => of(me.news(), "message").map((p) => p.text);
  const item = async (id: number, option: string) => { const slot = player.backpack.slots.findIndex((s) => s?.id === id); made.world.use("item", player, id, option, { id, amount: 1, slot }); await made.tick(); };
  return { ...made, me, player, click, says, item, names: () => prayersOf(player).map((p) => p.name) };
}

test("a prayer needs its level, and the best strength the level allows is said", options, async () => {
  const low = await praying({ prayer: 3 });
  await low.click(Row.strength);
  assert.deepEqual(low.names(), []);
  assert.match(low.says()[0], /4/);
  const { click, names, player } = await praying({ prayer: 13 });
  await click(Row.strength);
  assert.deepEqual(names(), ["Superhuman Strength"]);
  assert.equal(player.vars.get(1030), 4, "what the windows show");
  await click(Row.strength);
  assert.deepEqual(names(), []);
});

test("prayers for one thing, or for other styles, put each other out", options, async () => {
  const { click, names } = await praying({ prayer: 60 });
  for (const row of [Row.skin, Row.strength, Row.reflexes, Row.melee]) await click(row);
  assert.deepEqual(names().sort(), ["Incredible Reflexes", "Protect from Melee", "Steel Skin", "Ultimate Strength"]);
  await click(Row.force);
  assert.deepEqual(names().sort(), ["Overpowering Force", "Protect from Melee", "Steel Skin"]);
  await click(Row.magic);
  assert.deepEqual(names().sort(), ["Overpowering Force", "Protect from Magic", "Steel Skin"]);
});

test("a prayer from content we don't have is refused in the game's own words", options, async () => {
  const { click, names, says } = await praying({ prayer: 80, defence: 80 });
  await click(Row.piety);
  await click(Row.protectItem);
  assert.deepEqual(names(), []);
  const [piety, item] = says();
  assert.match(piety, /King's Ransom/);
  assert.equal(item, "Nothing interesting happens.", "not that the level is too low");
});

test("accuracy and damage follow the prayers of the style", options, async () => {
  const { click, player } = await praying({ prayer: 34, attack: 50, strength: 50 }), before = loadoutOf(player);
  await click(Row.reflexes);
  const after = loadoutOf(player);
  assert.ok(after.accuracy > before.accuracy);
  assert.equal(player.vars.get(1029), 6);
  await click(Row.mystic);
  assert.equal(loadoutOf(player).accuracy, before.accuracy, "magic puts the prayer for melee out");
});

test("points drain by the cache's rates together, slower with a prayer bonus, and everything stops without points", options, async () => {
  const { click, player, tick, names, says } = await praying({ prayer: 40 }), full = player.prayerPoints;
  assert.equal(full, 4000);
  await click(Row.skin);
  const rate = Number(player.world.data.struct(14543)![2945]) * 10; // points in 100 ticks
  const from = player.prayerPoints;
  await tick(100);
  assert.equal(from - player.prayerPoints, rate * 10);
  player.worn.set(2, { id: HOLY_SYMBOL, amount: 1 });
  const bonus = 8, slower = player.prayerPoints;
  await tick(100);
  assert.ok(Math.abs(slower - player.prayerPoints - rate * 10 * (1 - bonus / 100)) <= 1);
  player.prayerPoints = 3;
  await tick(3);
  assert.deepEqual([player.prayerPoints, names()], [0, []]);
  assert.match(says().at(-1)!, /run out of prayer points/);
  await click(Row.skin);
  assert.deepEqual(names(), []);
});

test("points are kept between visits and prayers are not, as the cache marks their variables", options, async () => {
  const { click, player, join } = await praying({ prayer: 40 });
  await click(Row.skin);
  const other = (await join("Bob", HERE)).player, { prayerPoints } = player;
  assert.equal(other.prayerPoints, 0, "a new player has none, as recorded (T0 to T837)");
  other.restore(player.saved);
  assert.equal(other.prayerPoints, prayerPoints);
  assert.deepEqual(prayersOf(other), []);
});

test("burying, scattering and offering give what the cache says, and half as much again at an altar", options, async () => {
  const { world, player, item, tick, says } = await praying(), xp = () => player.skills.xpIn("prayer");
  player.backpack.add(BONES, 4); player.backpack.add(IMPIOUS);
  await item(BONES, "Bury");
  await tick();
  assert.equal(xp(), 4.5);
  assert.deepEqual(says(), ["You dig a hole in the ground.", "You bury the bones."]);
  await item(IMPIOUS, "Scatter");
  assert.equal(xp(), 8.5);
  await (world.ground as unknown as { loadConfigs(ids: number[]): Promise<void> }).loadConfigs([ALTAR, STATUE]);
  const at = (id: number) => ({ id, x: player.x + 1, y: player.y, plane: 0, type: 10, rotation: 0 });
  const altar = world.locs.add(at(ALTAR), 1000);
  world.use("loc", player, ALTAR, "Offer", altar);
  await tick(12);
  assert.ok(Math.abs(xp() - 8.5 - 3 * 6.7) <= 0.31, `${xp()}`);
  assert.equal(player.backpack.has(BONES), false);
  player.prayerPoints = 0;
  world.use("loc", player, ALTAR, "Pray at", altar);
  await tick(0); // what went on before ends first
  assert.equal(player.prayerPoints, player.maxPrayerPoints);
  player.backpack.add(BONES);
  says();
  world.use("itemOnLoc", player, BONES, STATUE, { id: BONES, amount: 1, slot: 0 }, world.locs.add(at(STATUE), 1000));
  await tick(0);
  assert.deepEqual(says(), ["Nothing interesting happens."]);
});

test("food gives its life points whatever the level, one piece every three ticks, a cake in three bites", options, async () => {
  const { player, item, tick } = await praying({ constitution: 30 });
  assert.equal(player.maxLifePoints, 3000);
  player.setLifePoints(100);
  for (const id of [LOBSTER, LOBSTER, CAKE, RAW]) player.backpack.add(id);
  await item(LOBSTER, "Eat");
  assert.equal(player.lifePoints, 1300);
  await item(LOBSTER, "Eat");
  assert.equal(player.lifePoints, 1300, "too soon");
  await tick(3);
  player.setLifePoints(100);
  for (const left of [1893, 1895, undefined]) {
    const cake = player.backpack.items.find(({ id }) => id >= CAKE && id <= 1895)!.id;
    await item(cake, "Eat");
    assert.equal(left === undefined ? player.backpack.items.some(({ id }) => id >= CAKE && id <= 1895) : !player.backpack.has(left), false);
    await tick(3);
  }
  assert.ok(player.lifePoints >= 100 + 999 && player.lifePoints <= 100 + 999 + 3 * 2);
  assert.ok(player.backpack.has(RAW));
});

test("solid food costs 3% adrenaline in a fight, karambwan and jellyfish nothing, and what harms is not eaten", options, async () => {
  const { player, item, tick, world } = await praying({ constitution: 30 }), ADRENALINE = 679, KARAMBWAN = 3144, JELLYFISH = 42258, POISONED = 3146;
  for (const id of [KARAMBWAN, JELLYFISH, POISONED, LOBSTER]) player.backpack.add(id);
  player.setLifePoints(100);
  for (const [id, left] of [[KARAMBWAN, 500], [JELLYFISH, 500], [POISONED, 500], [LOBSTER, 470]]) {
    player.enemy = {} as NonNullable<typeof player.enemy>;
    player.attacksAt = world.now + 3; // or it drains: this is no real fight
    player.vars.set(ADRENALINE, 500);
    await item(id, "Eat");
    assert.equal(player.vars.get(ADRENALINE), left);
    player.enemy = null;
    await tick(3);
  }
  assert.ok(player.backpack.has(POISONED));
});

test("life points come back by a thousandth of the most every ten ticks, twice as fast with Rapid Heal, also in a fight, counted from when the player entered", options, async () => {
  const { player, tick, click, world } = await praying({ constitution: 30, prayer: 22 });
  await tick(9 - ((player.ticksHere + 9) % 10)); // on a tenth
  player.setLifePoints(1000);
  await tick(9);
  assert.equal(player.lifePoints, 1000);
  await tick();
  assert.equal(player.lifePoints, 1003);
  player.setLifePoints(1000);
  await tick(40);
  assert.equal(player.lifePoints, 1000 + 4 * 3);
  await click(Row.heal);
  const from = player.lifePoints;
  await tick(40);
  assert.ok(Math.abs(player.lifePoints - from - 8 * 3) <= 3);
  player.enemy = world.npcs.spawn({ id: 25282, x: player.x + 1, y: player.y, plane: player.plane });
  player.attacksAt = Infinity;
  const hurt = player.lifePoints;
  await tick(20);
  assert.equal(player.lifePoints, hurt + 4 * 3);
});
