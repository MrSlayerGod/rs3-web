// What the recordings of docs/mechanics/combat.md contradicted, outside the formulas: N618 is tick 618 of recording N.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { xpForLevel } from "../../rs3-mechanics/src/xp.ts";
import { combatControls } from "../src/content/skills/combat.ts";
import { constitution } from "../src/content/skills/constitution.ts";
import { prayer } from "../src/content/skills/prayer.ts";
import { poolOf, slayer } from "../src/content/skills/slayer.ts";
import { definitions } from "../src/definitions.ts";
import type { Skill } from "../src/skills.ts";
import { HERE, island, MINE, of, options } from "./island.ts";

const BONES = 526, RESTLESS = 15410, BREAD = 2309, ALTAR = 409, RAT = 25282, JACQUELYN = 27734, GHOSTS = 50718;

async function someone(levels: Partial<Record<Skill, number>> = {}, at = HERE) {
  const dice = { roll: 0.5 };
  const made = await island((game) => { combatControls(game); constitution(game); prayer(game); slayer(game); game.fighter(RAT, { respawn: 100 }); }, {
    npcs: [{ id: RAT, x: MINE.x + 1, y: MINE.y, plane: 0 }], monsters: () => ({ lp: 100_000 }), random: () => dice.roll,
  }), me = await made.join("Ann", at), { player } = me;
  for (const [skill, level] of Object.entries(levels)) player.skills.addXp(skill as Skill, xpForLevel(level) - player.skills.xpIn(skill as Skill));
  player.restorePrayer();
  me.news();
  /** Clicks something in the backpack; what is seen in that very tick. */
  const item = (id: number, option: string) => { me.news(); made.world.use("item", player, id, option, { id, amount: 1, slot: player.backpack.slots.findIndex((s) => s?.id === id) }); return made.tick(0).then(me.news); };
  return { ...made, me, player, dice, item };
}
const says = (news: ReturnType<Awaited<ReturnType<typeof someone>>["me"]["news"]>) => of(news, "message").map((p) => p.text);

test("N618 to N634, S86: bones are gone, with their experience and both messages, in the tick of the click", options, async () => {
  const { player, item, tick } = await someone();
  player.backpack.add(BONES, 2);
  const news = await item(BONES, "Bury");
  assert.deepEqual(says(news), ["You dig a hole in the ground.", "You bury the bones."]);
  assert.deepEqual(of(news, "animate").map((p) => p.animation), [18008]);
  assert.deepEqual([player.backpack.count(BONES), player.skills.xpIn("prayer")], [1, 4.5]);
  await item(BONES, "Bury");
  assert.equal(player.backpack.count(BONES), 1, "not two in one tick");
  await tick(2);
  await item(BONES, "Bury");
  assert.equal(player.backpack.count(BONES), 0);
});

test("N618 to N634: a level of Prayer brings its ten points", options, async () => {
  const { player, item, tick } = await someone();
  player.backpack.add(RESTLESS, 2);
  assert.equal(player.prayerPoints, 100);
  await item(RESTLESS, "Bury");
  assert.deepEqual([player.skills.base("prayer"), player.prayerPoints, player.vars.get(3274)], [3, 300, 196908]);
  player.prayerPoints = 50;
  await tick(2);
  await item(RESTLESS, "Bury");
  assert.deepEqual([player.skills.base("prayer"), player.prayerPoints], [5, 250], "not filled up: UNRESOLVED");
});

test("T838, L665: an altar is prayed at with its own animation and sound", options, async () => {
  const { world, player, tick, me } = await someone({ prayer: 40 });
  await (world.ground as unknown as { loadConfigs(ids: number[]): Promise<void> }).loadConfigs([ALTAR]);
  const altar = world.locs.add({ id: ALTAR, x: player.x + 1, y: player.y, plane: 0 }, 1000);
  player.prayerPoints = 0;
  me.news();
  world.use("loc", player, ALTAR, "Pray at", altar);
  await tick(0);
  const news = me.news();
  assert.deepEqual(of(news, "animate").map((p) => p.animation), [22755]);
  assert.deepEqual(of(news, "sound").map((p) => [p.id, p.volume, p.delay]), [[10423, 255, 30]]);
  assert.equal(player.prayerPoints, 4000);
});

test("K451, K464, L353, L616: food is heard and seen, and says what it gives", options, async () => {
  const { player, item, world } = await someone({ constitution: 50 });
  player.backpack.add(BREAD, 2);
  player.setLifePoints(1000);
  player.fought = world.now;
  const news = await item(BREAD, "Eat");
  assert.deepEqual(says(news), ["You eat the bread.", "It restores 200 life points."]);
  assert.deepEqual(of(news, "animate").map((p) => p.animation), [18002]);
  const [{ id, volume, delay, rate }] = of(news, "sound");
  assert.deepEqual([id, volume, delay], [25052, 150, 15]);
  assert.ok(rate >= 232 && rate <= 264);
  assert.equal(player.lifePoints, 1200);
  assert.deepEqual(of(news, "hit").map((p) => [p.mark, p.amount]), [[143, 200]]);
  assert.deepEqual(of(news, "bar").filter((p) => p.bar === 0).map((p) => p.to), [61], "1200 of 5000");
});

test("V2857 to V3524: without a fight food has another animation, and counts only what was missing", options, async () => {
  const { player, item, tick, join, me } = await someone({ constitution: 50 }), other = await join("Bob");
  player.backpack.add(BREAD, 2);
  player.setLifePoints(4950);
  other.news();
  const news = await item(BREAD, "Eat");
  assert.deepEqual(of(news, "animate").map((p) => p.animation), [18001]);
  assert.deepEqual([says(news)[1], player.lifePoints], ["It restores 50 life points.", 5000]);
  assert.deepEqual([news, other.news()].map((seen) => of(seen, "hit").map((p) => [p.mark, p.amount])), [[[143, 50]], [[160, 50]]]);
  await tick(3);
  const full = await item(BREAD, "Eat");
  assert.deepEqual([says(full), of(full, "hit"), player.backpack.count(BREAD)], [["You eat the bread."], [], 0], "nothing missing: UNRESOLVED");
  me.news();
});

test("V594: bones are buried with another animation in a fight", options, async () => {
  const { player, item, world } = await someone();
  player.backpack.add(BONES);
  player.fought = world.now;
  assert.deepEqual(of(await item(BONES, "Bury"), "animate").map((p) => p.animation), [18009]);
});

test("N618, K691: two levels at once are told as two", options, async () => {
  const { player, me } = await someone(), gain = (skill: Skill, xp: number) => { player.skills.addXp(skill, xp); return says(me.news()).filter((text) => text.includes("advanced")); };
  assert.deepEqual(gain("prayer", 200), ["You've just advanced 2 Prayer levels! You have reached level 3."]);
  assert.deepEqual(gain("prayer", xpForLevel(4) - 200), ["You've just advanced a Prayer level! You have reached level 4."]);
  assert.deepEqual([gain("attack", 200), gain("agility", xpForLevel(2))], [["You've just advanced 2 Attack levels! You have reached level 3."], ["You've just advanced an Agility level! You have reached level 2."]]);
});

test("wiki \"Magic\": a cast in 100 uses its runes up 15 times (L262 to L625: 8 of 93)", options, async () => {
  const { player, me, dice, tick } = await someone({}, MINE), rat = player.world.npcs.all[0], AIR_RUNE = 556;
  player.worn.set(3, { id: 1379, amount: 1 });
  player.vars.setBit(43, 14); player.vars.setBit(21685, 1); player.vars.set(462, 1);
  player.backpack.add(AIR_RUNE, 100);
  dice.roll = 0.16;
  await me.send({ type: "use_npc", index: rat.who.index, option: rat.config!.options.indexOf("Attack") });
  await tick(6);
  assert.equal(player.backpack.count(AIR_RUNE), 100);
  dice.roll = 0.14;
  await tick(6);
  assert.ok(player.backpack.count(AIR_RUNE) < 100);
});

test("N1879 to N1937: the basic attack of Necromancy lands a tick after it, and lights up then", options, async () => {
  const { player, me, tick, world } = await someone({ necromancy: 5 }, MINE), rat = world.npcs.all[0];
  player.worn.set(3, { id: 55520, amount: 1 });
  player.vars.setBit(21685, 1); player.vars.set(462, 1);
  for (const kind of [38666, 52329, 38708, 38709]) player.vars.setBit(kind, 1); // nothing but basic attacks
  await me.send({ type: "use_npc", index: rat.who.index, option: rat.config!.options.indexOf("Attack") });
  const swings: number[] = [], hits: number[] = [], lit: number[][] = [];
  for (let i = 0; i < 12; i++) {
    const news = me.news();
    if (of(news, "varps").some((p) => p.values.some((v) => v.id === 686 && v.value > 0))) swings.push(i);
    if (of(news, "hit").some((h) => h.who.npc)) hits.push(i);
    for (const g of of(news, "graphic")) if ([7853, 7854].includes(g.id)) lit.push([i, g.id, g.slot, g.delay, g.height]);
    assert.equal(of(news, "projectile").length, 0);
    await tick();
  }
  assert.ok(hits.length >= 3);
  assert.deepEqual(hits, swings.map((at) => at + 1).filter((at) => at < 12));
  assert.deepEqual(lit, swings.flatMap((at) => [[at, 7853, 1, 0, 0], [at, 7854, 2, 30, 0]]));
});

test("the jingle of a level has three kinds, by the enums the cache calls normal, over50 and 99_and_120", options, async () => {
  const { player, me } = await someone(), jingles = (skill: Skill, level: number) => {
    player.skills.addXp(skill, xpForLevel(level) - player.skills.xpIn(skill));
    return of(me.news(), "music").filter((p) => p.jingle).map((p) => p.id);
  };
  assert.deepEqual([3, 49, 50, 98, 99].map((level) => jingles("prayer", level)), [[71383], [71383], [28295], [28295], [28295]], "N618");
  assert.deepEqual([49, 50, 99, 100, 120].map((level) => jingles("attack", level)), [[70065], [70063], [82631], [70063], [82631]]);
});

test("Jacquelyn gives no ghosts any more, and who still has them can finish", options, async () => {
  const { player, world, content } = await someone({ attack: 60, strength: 60, defence: 60, constitution: 60 }), { counters } = player;
  assert.ok(!poolOf(player, JACQUELYN).some((task) => task.struct === GHOSTS));
  const category = world.data.struct(GHOSTS)![460], ghost = Object.keys(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../../data/rs3/wiki/npc-life-points.json"), "utf8")).lifePoints).map(Number).find((id) => world.data.npc(id)?.params[50] === category)!;
  counters.set("slayer task", GHOSTS); counters.set("slayer left", 1);
  content.emit("npcDeath", player, world.npcs.spawn({ id: ghost, ...HERE }), true);
  assert.equal(counters.get("slayer left"), 0);
  world.use("npc", player, JACQUELYN, "Get task", world.npcs.spawn({ id: JACQUELYN, ...HERE }));
  assert.ok(counters.get("slayer left")! > 0 && counters.get("slayer task") !== GHOSTS);
});

test("porcelain clay gives 0.86 of the damage in experience, not the 0.88 of the enhanced rock", () => {
  const rock = definitions<{ rock: string; xp: number }>("wiki/rocks").find(({ rock }) => rock === "porcelain clay")!;
  assert.equal(rock.xp, 0.86);
});
