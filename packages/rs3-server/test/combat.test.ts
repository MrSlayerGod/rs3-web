import { test } from "node:test";
import assert from "node:assert/strict";
import { abilitiesOnBar, fitBar } from "../src/autoBar.ts";
import type { WalkMap } from "../../rs3-collision/src/walkMap.ts";
import { apart } from "../src/actor.ts";
import { BASIC_ATTACK } from "../src/combat/abilities.ts";
import { loadoutOf } from "../src/combat/loadout.ts";
import { canHit } from "../src/combat/monsters.ts";
import { tellCombatStats } from "../src/combat/stats.ts";
import { combatControls } from "../src/content/skills/combat.ts";
import { prayer } from "../src/content/skills/prayer.ts";
import type { Skill } from "../src/skills.ts";
import { canSee } from "../src/errand.ts";
import { NEW_ACCOUNT_SETTINGS } from "../src/interface.ts";
import { affinityOf, npcStats, Style, type StyleId } from "../src/npcStats.ts";
import { hitChance, ratingOfLevel } from "../../rs3-mechanics/src/combat.ts";
import { xpForLevel } from "../../rs3-mechanics/src/xp.ts";
import { HERE, island, MINE, of, options } from "./island.ts";

const RAT = 25282, FIST = 3, DAGGER = 1205, BOW = 841, ARROWS = 882, STAFF = 1379, AIR_STAFF = 1381, AIR_RUNE = 556, SCIMITAR = 45528, OFF_HAND = 25688, AIR_STRIKE = 14;
const Slot = { weapon: 3, shield: 5, ammo: 13 }, Varp = { damage: 3531, style: 717, accuracy: 3561, tier: 4886, adrenaline: 679, modes: 627, noRetaliation: 462 }, MODE = 21685;
const BASIC = 49531, Struct = { adaptive: 14679, assault: 14704, overpower: 14686, rend: 52781, snipe: 14666, piercing: 14663, fury: 14701, sonicWave: 19342, omnipower: 14736, touch: 48296, finger: 48297 };

/** A player beside a rat that lasts, with every roll of the dice the same until the test changes it. */
async function fight(o: { lp?: number; xp?: number; levels?: Partial<Record<Skill, number>>; worn?: Record<number, number>; by?: boolean } = {}) {
  const dice = { roll: 0.5 };
  const { world, join, tick, content } = await island((game) => { combatControls(game); prayer(game); game.fighter(RAT, { respawn: 100 }); }, {
    npcs: [{ id: RAT, x: MINE.x + 1, y: MINE.y, plane: 0 }], monsters: () => ({ lp: o.lp ?? 100_000, xp: o.xp }), random: () => dice.roll,
  });
  const me = await join("Ann", MINE), { player } = me, [rat] = world.npcs.all;
  for (const [skill, level] of Object.entries(o.levels ?? {})) player.skills.addXp(skill as Skill, xpForLevel(level) - player.skills.xpIn(skill as Skill));
  for (const [slot, id] of Object.entries(o.worn ?? {})) player.worn.set(Number(slot), { id, amount: +slot === Slot.ammo ? 1000 : 1 });
  player.vars.setBit(MODE, o.by === false ? 0 : 1);
  if (o.by === false) player.vars.setBit(55115, 1); // not even basic attacks
  player.vars.set(Varp.noRetaliation, 1);
  me.news();
  const attack = (who = me) => who.send({ type: "use_npc", index: rat.who.index, option: rat.config!.options.indexOf("Attack") });
  /** What hits the rat in so many ticks: [tick from now, damage, mark]. */
  const hits = async (ticks: number, who = me) => {
    const got: [number, number, number][] = [], from = world.now;
    who.news();
    for (let i = 0; i < ticks; i++) { await tick(); for (const h of of(who.news(), "hit")) if (h.who.npc) got.push([world.now - from, h.amount, h.mark]); }
    return got;
  };
  return { world, content, join, tick, me, player, rat, dice, attack, hits };
}

test("what the recording shows of a fighter, by the general rules", options, async () => {
  const shown = async (worn: Record<number, number>, spell = 0) => {
    const { player } = await fight({ worn });
    player.vars.setBit(43, spell);
    const l = loadoutOf(player);
    return [l.damage, l.type, l.tier];
  };
  assert.deepEqual(await shown({}), [FIST, 7, 0], "T0");
  assert.deepEqual(await shown({ [Slot.weapon]: DAGGER }), [41, 5, 5], "T656");
  assert.deepEqual((await shown({ [Slot.weapon]: BOW }))[0], 28, "T723, no arrows yet");
  assert.deepEqual((await shown({ [Slot.weapon]: BOW, [Slot.ammo]: ARROWS })).slice(0, 2), [76, 8], "T725");
  assert.equal((await shown({ [Slot.weapon]: STAFF }))[0], FIST, "T921, no spell yet");
  assert.deepEqual((await shown({ [Slot.weapon]: STAFF }, AIR_STRIKE)).slice(0, 2), [76, 1], "T924");
});

test("every recorded hit is one the general formula can give", options, async () => {
  const can = async (worn: Record<number, number>) => {
    const { player, dice, attack, hits } = await fight({ worn }), normal = new Set<number>(), critical = new Set<number>();
    player.backpack.add(AIR_RUNE, 10_000);
    player.vars.setBit(43, AIR_STRIKE);
    await attack();
    for (let i = 0; i < 100; i++) { dice.roll = i / 100; for (const [, damage, mark] of await hits(3)) (mark % 3 === 2 ? critical : normal).add(damage); }
    return { normal: [...normal].sort((a, b) => a - b), critical };
  };
  const dagger = await can({ [Slot.weapon]: DAGGER });
  assert.deepEqual([dagger.normal[0], dagger.normal.at(-1)], [45, 53]);
  for (const recorded of [53, 49, 51]) assert.ok(dagger.normal.includes(recorded), `T688 to T697: ${recorded}`);
  const bow = await can({ [Slot.weapon]: BOW, [Slot.ammo]: ARROWS });
  for (const recorded of [72, 73]) assert.ok(bow.normal.includes(recorded), `T729, T735: ${recorded}`);
  assert.ok(bow.normal[0] >= 68 && bow.normal.at(-1)! <= 83);
  const spell = await can({ [Slot.weapon]: STAFF });
  assert.ok(spell.normal.every((damage) => damage > 50), "T932: a chicken of 50 life points is gone at once");
});

test("a critical hit of a beginner does a tenth more", options, async () => {
  const { dice, attack, hits } = await fight({ worn: { [Slot.weapon]: BOW, [Slot.ammo]: ARROWS } });
  dice.roll = 0.09;
  await attack();
  const [[, damage, mark]] = await hits(4);
  assert.deepEqual([damage, mark], [Math.floor(Math.floor(76 * 0.918) * 1.1), 137]); // T732 has 81 from another roll
});

test("abilities rest, cost adrenaline, and hit when and as often as their definition says", options, async () => {
  const { world, player, attack, hits, tick } = await fight({ worn: { [Slot.weapon]: DAGGER }, levels: { attack: 60, strength: 60 }, by: false });
  const { damage } = loadoutOf(player), of = (percent: number) => Math.floor(damage * percent / 100 + 1e-9);
  await attack();
  assert.deepEqual(await hits(6), [], "by hand, and nothing picked");
  world.combat.pick(player, Struct.rend);
  assert.deepEqual(await hits(6), [[2, of(150), 133]]);
  assert.ok(player.focus.ready.get(Struct.rend)! > world.now);
  world.combat.pick(player, Struct.rend);
  assert.deepEqual(await hits(3), [], "it rests");
  world.combat.pick(player, Struct.overpower);
  assert.deepEqual(await hits(3), [], "no adrenaline");
  player.vars.set(Varp.adrenaline, 1000);
  const cost = Number(world.data.struct(Struct.overpower)![2798]);
  assert.deepEqual(await hits(5), [[4, of(545), 133]]);
  assert.equal(player.vars.get(Varp.adrenaline), 1000 - cost);
  await tick(10);
  player.focus.bloodlust = 4;
  player.vars.set(Varp.adrenaline, 1000);
  world.combat.pick(player, Struct.assault);
  assert.deepEqual(await hits(9), [2, 4, 6, 8].map((at) => [at, of(180), 133]), "with Bloodlust");
  assert.equal(player.focus.bloodlust, 0);
});

test("walking off stops a channelled ability, and nobody learns an ability too early", options, async () => {
  const { world, player, me, attack, hits } = await fight({ worn: { [Slot.weapon]: BOW, [Slot.ammo]: ARROWS }, by: false, levels: { ranged: 5 } });
  await attack();
  me.news();
  world.combat.pick(player, Struct.snipe);
  assert.match(of(me.news(), "message")[0].text, /Ranged level of 7/);
  world.combat.pick(player, Struct.rend);
  assert.equal(of(me.news(), "message").length, 1, "the wrong weapon");
  player.skills.addXp("ranged", xpForLevel(20));
  world.combat.pick(player, Struct.snipe);
  assert.deepEqual(await hits(2), []);
  await me.send({ type: "walk", x: player.x - 1, y: player.y, run: false } as never);
  assert.deepEqual(await hits(6), []);
  await attack();
  world.combat.pick(player, Struct.snipe);
  player.focus.ready.clear();
  assert.equal((await hits(6)).length, 1, "who stays does hit");
});

test("the game picks the first ability of the bar that it may and can use", options, async () => {
  const { player, me, attack, tick } = await fight({ worn: { [Slot.weapon]: DAGGER }, levels: { attack: 10 } });
  player.vars.set(13846, 1);
  fitBar(player);
  const used = async () => { const got: number[] = []; for (let i = 0; i < 24; i++) { await tick(); for (const p of of(me.news(), "varps")) for (const v of p.values) if (v.id === 686 && v.value > 0) got.push(v.value); } return got; };
  me.news();
  await attack();
  // 120, 90 and 90 of adrenaline pay for 250 of Assault, which keeps them busy for 9 ticks; Adaptive Strike has rested then
  assert.deepEqual((await used()).slice(0, 5), [Struct.adaptive, BASIC, BASIC, Struct.assault, Struct.adaptive]);
  for (const kind of [38666, 52329, 38708, 38709]) player.vars.setBit(kind, 1);
  player.focus.ready.clear();
  assert.ok((await used()).every((ability) => ability === BASIC), "nothing but basic attacks when the player keeps the rest");
});

test("a spell takes its runes 15 times in 100, not those a staff gives, and fails without", options, async () => {
  const { player, dice, me, attack, tick } = await fight({ worn: { [Slot.weapon]: STAFF } });
  player.vars.setBit(43, AIR_STRIKE);
  player.backpack.add(AIR_RUNE, 2);
  dice.roll = 0.15;
  await attack();
  await tick(6);
  assert.equal(player.backpack.count(AIR_RUNE), 2);
  dice.roll = 0.149;
  await tick(6);
  assert.equal(player.backpack.count(AIR_RUNE), 0);
  me.news();
  await tick(3);
  assert.deepEqual(of(me.news(), "message").map((p) => p.text), ["You do not have enough Air runes to cast this spell."]);
  assert.equal(player.enemy, null);
  player.worn.set(Slot.weapon, { id: AIR_STAFF, amount: 1 });
  await attack();
  await tick(6);
  assert.ok(player.enemy, "this staff is air itself");
});

test("arrows break 15 times in 100, else they lie under the target once they hit", options, async () => {
  const { world, player, dice, attack, tick } = await fight({ worn: { [Slot.weapon]: BOW, [Slot.ammo]: ARROWS } });
  dice.roll = 0.14;
  await attack();
  await tick(4);
  assert.equal(player.worn.count(ARROWS), 998);
  assert.equal(world.groundItems.all.length, 0);
  dice.roll = 0.15;
  await tick(3);
  assert.equal(world.groundItems.all[0].id, ARROWS);
});

test("each weapon of a pair adds to the damage, and Necromancy fights with its own skill", options, async () => {
  const { world, player, attack, hits } = await fight({ levels: { attack: 60, strength: 60, defence: 60, necromancy: 60 }, worn: { [Slot.weapon]: SCIMITAR } }), one = loadoutOf(player);
  player.worn.set(Slot.shield, { id: OFF_HAND, amount: 1 });
  const two = loadoutOf(player);
  assert.deepEqual([two.form, two.main], ["two weapons", one.main]);
  assert.ok(two.off > 0.45 * one.main && two.off < 0.55 * one.main, `${two.off} of ${one.main}`);
  player.worn.set(Slot.weapon, { id: 55520, amount: 1 }); player.worn.set(Slot.shield, { id: 55522, amount: 1 });
  assert.equal(loadoutOf(player).style, "necromancy");
  await attack();
  assert.deepEqual((await hits(3)).map(([, , mark]) => mark), [477]);
  player.vars.set(Varp.adrenaline, 400);
  world.combat.pick(player, Struct.touch);
  await hits(3);
  assert.equal(player.focus.necrosis, 4);
  world.combat.pick(player, Struct.finger);
  const before = player.vars.get(Varp.adrenaline);
  await hits(3);
  assert.equal(player.vars.get(Varp.adrenaline), before - (600 - 4 * 100), "each stack pays for 100 of Finger of Death");
  assert.equal(player.focus.necrosis, 0);
});

test("experience goes to the skills the player ticked, and everyone gets their share", options, async () => {
  const { world, player, rat, me, join, attack, tick } = await fight({ lp: 200, xp: 16, worn: { [Slot.weapon]: DAGGER } });
  await me.click("1503:40"); await me.click("1503:48");
  me.news();
  await me.click("1503:44");
  assert.deepEqual(of(me.news(), "message").map((p) => p.text), ["You cannot untick all the boxes."]);
  const other = await join("Bob", { ...MINE, y: MINE.y });
  other.player.worn.set(Slot.weapon, { id: DAGGER, amount: 1 });
  other.player.vars.set(Varp.noRetaliation, 1); other.player.vars.setBit(MODE, 1);
  const start = { strength: player.skills.xpIn("strength"), attack: player.skills.xpIn("attack"), other: other.player.skills.xpIn("attack") };
  await attack();
  await attack(other);
  for (let i = 0; i < 40 && !rat.hidden; i++) await tick();
  assert.ok(rat.hidden);
  const mine = player.skills.xpIn("strength") - start.strength, theirs = other.player.skills.xpIn("attack") - start.other;
  assert.equal(player.skills.xpIn("attack"), start.attack);
  assert.ok(mine > 0 && theirs > 0 && Math.abs(mine + 3 * theirs - 16) <= 0.4, `${mine} and 3 times ${theirs} of 16`);
  assert.equal(world.online.length, 2);
});

test("how far it is to a big NPC is measured to its near side, from every side", options, async () => {
  const { world, join } = await island(() => {}), { player } = await join("Ann", MINE), here = { ...MINE, x: MINE.x + 4 }, npc = world.npcs.spawn({ id: 25282, ...here }), open = { near: () => [] } as unknown as WalkMap;
  npc.size = 2;
  const { map } = world.ground;
  (world.ground as { map: WalkMap }).map = open; // nothing stands in the way
  try {
    const reaches = (x: number, y: number, range = 6) => world.combat.inReach(player, npc, here.x + x, here.y + y, { ...loadoutOf(player), style: "necromancy", range });
    const sides = { north: [0, 7], "north-east": [7, 7], east: [7, 0], south: [0, -6], west: [-6, 0], "south-west": [-6, -6] };
    for (const [side, [x, y]] of Object.entries(sides)) {
      assert.ok(reaches(x, y), `6 tiles ${side}`);
      assert.ok(!reaches(x + Math.sign(x), y + Math.sign(y)), `7 tiles ${side}`);
    }
    for (const [x, y] of [[0, 0], [1, 1]]) assert.ok(!reaches(x, y), "not from inside it");
    Object.defineProperty(npc, "stats", { value: { ...npc.stats, style: Style.ranged } });
    const struck = [8, 9].map((east) => { player.moveTo({ ...here, x: here.x + east }); return [apart(npc, player), canHit(open, npc, player)]; });
    assert.deepEqual(struck, [[7, true], [8, false]], "and it strikes as far from there");
  } finally { (world.ground as { map: WalkMap }).map = map; }
});

test("an arrow needs a free line to the nearest tile of a big one only", () => {
  const wall = (x: number, y: number) => ({ near: () => [{ type: 10, rotation: 0, x, y, sizeX: 1, sizeY: 1, impenetrable: true }] }) as unknown as WalkMap;
  const big = { x: 10, y: 10, plane: 0, size: 3 }, from = { x: 12, y: 16, plane: 0 };
  assert.ok(canSee(wall(11, 13), from, big), "something on the way to its south-western tile");
  assert.ok(!canSee(wall(12, 14), from, big));
  assert.ok(!canSee(wall(12, 14), big, from), "nor from it");
});

test("a monster nobody knows the life points of can't be fought", options, async () => {
  const { world, join } = await island(combatControls, { npcs: [{ id: RAT, x: MINE.x + 1, y: MINE.y, plane: 0 }] }), me = await join("Ann", MINE), [rat] = world.npcs.all;
  me.news();
  await me.send({ type: "use_npc", index: rat.who.index, option: rat.config!.options.indexOf("Attack") });
  assert.equal(me.player.enemy, null);
  assert.deepEqual(of(me.news(), "message").map((p) => p.text), ["Nothing interesting happens."]);
});

test("a monster hits every time its definition says; who is hit fights back, unless they chose not to", options, async () => {
  const { player, rat, me, tick } = await fight({ worn: { [Slot.weapon]: DAGGER } });
  assert.equal(rat.stats.maxHit, 0, "this rat does no harm, as in the recording (T687 to T738)");
  Object.defineProperty(rat, "stats", { value: { ...rat.stats, maxHit: 10, accuracy: 100_000 } });
  player.world.combat.provoke(rat, player);
  const wounds: number[] = [];
  for (let i = 0; i < 24; i++) { me.news(); await tick(); if (of(me.news(), "hit").some((h) => !h.who.npc)) wounds.push(i); }
  assert.ok(wounds.length > 2 && wounds.slice(1).every((at, i) => at - wounds[i] === rat.stats.ticks), `${wounds}`);
  assert.equal(player.enemy, null);
  await me.click("1503:52");
  await tick(rat.stats.ticks);
  assert.equal(player.enemy, rat);
});

test("protection halves the damage of its style", options, async () => {
  const { player, rat, dice, me, tick } = await fight({ levels: { prayer: 50, constitution: 50 } });
  player.restorePrayer();
  player.world.teleport(player, MINE);
  Object.defineProperty(rat, "stats", { value: { ...rat.stats, maxHit: 101, accuracy: 100_000 } });
  dice.roll = 0.999;
  player.world.combat.provoke(rat, player);
  const wound = async () => { for (let i = 0; i < 12; i++) { me.news(); await tick(); const hit = of(me.news(), "hit").find((h) => !h.who.npc); if (hit) return hit.amount; } return -1; };
  assert.equal(await wound(), 100); // Defence 1 takes off a thousandth
  await me.click("1458:41", { child: 15 });
  assert.equal(await wound(), 50);
  await me.click("1458:41", { child: 13 });
  assert.equal(await wound(), 100, "against magic, which put the other one out");
});

test("who leaves in the middle of a fight takes their hits with them, and comes back without a target", options, async () => {
  const { world, player, me, rat, attack, tick, join } = await fight({ worn: { [Slot.weapon]: BOW, [Slot.ammo]: ARROWS } });
  await attack();
  assert.ok(player.enemy);
  world.leave(me.session);
  await tick(5);
  assert.equal(rat.lifePoints, 100_000);
  const again = await join("Ann", HERE);
  assert.equal(again.player.enemy, null);
});

test("a press on the bar uses what the bar shows: the player's own by hand, the game's list in Revolution", options, async () => {
  const { player, me, attack, hits } = await fight({ worn: { [Slot.weapon]: DAGGER }, levels: { attack: 20 }, by: false }), { vars } = player, [first, second] = ["1430:66", "1430:79"] as const;
  vars.set(739, 1 << 17 | 100 << 4); vars.set(740, 0);
  vars.set(13846, 1);
  fitBar(player);
  await attack();
  await me.click(second);
  assert.equal(player.focus.queued, null, "an empty slot");
  await me.click(first);
  assert.equal((await hits(3)).length, 1);
  vars.setBit(MODE, 1);
  for (const kind of [38666, 52329, 38708, 38709]) vars.setBit(kind, 1);
  const list = [...player.world.data.list(vars.get(13848))!.values()];
  vars.set(Varp.adrenaline, 1000);
  await me.click(second);
  assert.equal((player.focus as { queued: { ability?: unknown } | null }).queued?.ability ?? list[1], list[1]);
});

// L, K and S below: the recordings of docs/mechanics/combat.md
const MAGE = { magic: 99, attack: 90, strength: 81 }, WILD_MAGIC = 14733, DRAGON_BREATH = 14730;

test("a staff without a spell is used as a fist: with Strength and Attack (S0)", options, async () => {
  const { player, rat, attack, hits } = await fight({ levels: MAGE, worn: { [Slot.weapon]: STAFF } }), l = loadoutOf(player);
  assert.deepEqual([l.style, l.aim, l.power, l.damage], ["magic", "attack", "strength", 223]);
  Object.defineProperty(rat, "stats", { value: { ...rat.stats, affinity: { weak: 50, advantage: 50, same: 50, other: 50 } } });
  await attack();
  assert.ok((await hits(4)).length);
  tellCombatStats(player);
  assert.equal(player.vars.get(Varp.accuracy), 983);
  player.vars.setBit(43, AIR_STRIKE); player.backpack.add(AIR_RUNE, 100);
  tellCombatStats(player);
  const spell = loadoutOf(player);
  assert.deepEqual([spell.aim, spell.power, player.vars.get(Varp.accuracy)], ["magic", "magic", 1212], "L0");
});

test("monsters' Defence is what their armour param is worth, the wiki's where they have none, and others hit a necromancer at 50 (K192 to K610, L262)", options, async () => {
  const { world } = await island(), of = (id: number, o = {}) => npcStats(world.data.npc(id), { lp: 1, defence: 1, ...o });
  for (const [id, armour] of [[9628, 196], [9626, 210], [9624, 210], [33031, 224], [33032, 168], [26050, 3049]]) assert.equal(of(id).armour, armour, `${id}`);
  assert.equal(of(RAT, { defence: 20 }).armour, ratingOfLevel(20), "no param");
  const chance = (id: number, accuracy: number, style: StyleId = Style.magic) => Math.round(10 * hitChance(affinityOf(of(id), style, style === Style.magic ? 1 : 8), accuracy, of(id).armour));
  assert.deepEqual([chance(9628, 194), chance(9626, 204, Style.ranged), chance(9624, 194), chance(33031, 194), chance(33032, 194), chance(26050, 1322)], [490, 873, 828, 430, 805, 236]);
  const NECROMANCER = 33031;
  assert.deepEqual([Style.melee, Style.ranged, Style.necromancy].map((style) => affinityOf(of(NECROMANCER), style, 99)), [50, 50, 60]);
});

test("the client is told the chance in whole thousandths", options, async () => {
  const { player, me, rat, attack, tick } = await fight({ worn: { [Slot.weapon]: STAFF } });
  player.vars.setBit(43, AIR_STRIKE); player.backpack.add(AIR_RUNE, 100);
  assert.equal(loadoutOf(player).accuracy, 194);
  Object.defineProperty(rat, "stats", { value: { ...rat.stats, armour: 210, weakness: 1, affinity: { ...rat.stats.affinity, weak: 90 } } });
  await attack();
  await tick();
  assert.deepEqual(of(me.news(), "varcs").flatMap((p) => p.numbers).filter(({ id }) => id === 7158).map(({ value }) => value), [828], "K435");
});

/** What an ability of a mage shows: projectiles, and graphics on the mage and on the target. */
async function cast(ability: number) {
  const { world, player, me, attack, tick, hits } = await fight({ levels: MAGE, worn: { [Slot.weapon]: AIR_STAFF }, by: false });
  player.vars.setBit(43, AIR_STRIKE);
  player.vars.set(Varp.adrenaline, 1000);
  await attack();
  world.combat.pick(player, ability);
  me.news();
  await tick();
  const seen = me.news(), graphics = of(seen, "graphic");
  return {
    flights: of(seen, "projectile").map((p) => [p.id, p.start, p.end, p.fromHeight, p.toHeight, p.progress]),
    onTarget: graphics.filter((g) => g.who.npc).map((g) => [g.id, g.slot, g.delay, g.height]), onSelf: graphics.filter((g) => !g.who.npc).map((g) => [g.id, g.slot]),
    lands: (await hits(6)).map(([at]) => at),
  };
}

test("Wild Magic sends both its balls at once, and each ability flies in its own way (L262 to L625; slots V673, V769)", options, async () => {
  assert.deepEqual(await cast(WILD_MAGIC), { flights: [[8966, 35, 55, 144, 124, 100], [8966, 45, 65, 152, 132, 100]], onTarget: [[8967, 128, 55, 124], [8967, 130, 65, 132]], onSelf: [], lands: [2, 2] });
  assert.deepEqual(await cast(Struct.sonicWave), { flights: [[9010, 40, 60, 100, 128, 150]], onTarget: [[9009, 128, 60, 128]], onSelf: [[9008, 1]], lands: [2] });
  assert.deepEqual(await cast(DRAGON_BREATH), { flights: [], onTarget: [], onSelf: [[3561, 1]], lands: [1] });
});

test("the player's own bar numbers the books in its own way, and a new account's has a basic attack of each style", options, async () => {
  const { player } = await fight(), first = (varp: number) => { for (const other of [739, 740, 741, 742]) player.vars.set(other, 0); player.vars.set(739, NEW_ACCOUNT_SETTINGS[varp]); return abilitiesOnBar(player)[0]; };
  assert.deepEqual([739, 751, 763, 775].map(first), [BASIC_ATTACK.melee, BASIC_ATTACK.ranged, BASIC_ATTACK.magic, BASIC_ATTACK.necromancy]);
  assert.equal(first(787), Number(player.world.data.list(6737)!.get(41)), "Constitution");
  player.vars.set(739, 3 << 17 | 1 << 4);
  assert.equal(abilitiesOnBar(player)[0], Number(player.world.data.list(6736)!.get(1)), "Defence");
});
