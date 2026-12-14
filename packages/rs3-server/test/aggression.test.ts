// Monsters and a player who does not strike back, as recorded from D10 to D159 (docs/mechanics/combat.md; skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "../src/actor.ts";
import { monsters } from "../src/content/monsters.ts";
import type { Spawn } from "../src/npc.ts";
import { repeat } from "../src/repeat.ts";
import { island, of, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const GOBLIN = 12353, WIZARD = 33007, NECROMANCER = 33009, STAFF = 1381;
const FIGHTING = 1899, ATTACKED = 27003, TARGET = 623, NO_RETALIATION = 462;
const at = (x: number, y: number): Tile => ({ x, y, plane: 0 });
const HOME = at(3256, 3224), WIZARDS = at(3231, 3360), PREY = at(3228, 3361);

async function meet(npcs: Spawn[], start: Tile, { roll = 0.5, aggressive = false } = {}) {
  const dice = { roll }, made = await island(monsters, { npcs, random: () => dice.roll, monsters: (id) => (id === GOBLIN ? { lp: 550, attack: 2, defence: 2, aggressive } : undefined) }), { world } = made;
  await world.ground.loadAround(npcs[0].x, npcs[0].y);
  const me = await made.join("Ann"), { player } = me, [npc] = world.npcs.all;
  player.vars.set(NO_RETALIATION, 1);
  player.moveTo(start);
  /** What came in each of the next ticks. */
  const watch = async (ticks: number, act: (tick: number) => void = () => {}) => {
    const seen: ServerPacket[][] = [];
    me.news();
    for (let i = 0; i < ticks; i++) { act(i); await made.tick(); seen.push(me.news()); }
    return seen;
  };
  return { ...made, ...me, npc, dice, watch };
}
/** The ticks in which something so came. */
const when = (seen: ServerPacket[][], is: (p: ServerPacket) => boolean) => seen.flatMap((packets, i) => (packets.some(is) ? [i] : []));
const onPlayer = (type: string, has: object = {}) => (p: ServerPacket) => p.type === type && !("who" in p && (p.who as { npc: boolean }).npc) && Object.entries(has).every(([key, value]) => (p as Record<string, unknown>)[key] === value);
const ofNpc = (type: string, has: object = {}) => (p: ServerPacket) => p.type === type && "who" in p && (p.who as { npc: boolean }).npc && Object.entries(has).every(([key, value]) => (p as Record<string, unknown>)[key] === value);

test("a goblin swings every fourth tick: a blow lands a tick later, a miss shows at once, and it cries once", options, async () => {
  const { player, world, npc, dice, watch } = await meet([{ id: GOBLIN, ...HOME }], at(3255, 3224));
  world.combat.provoke(npc, player);
  const hit = await watch(10);
  assert.deepEqual([when(hit, ofNpc("animate", { animation: 6184 })), when(hit, onPlayer("hit", { mark: 133 })), when(hit, onPlayer("graphic", { id: 3465 }))], [[1, 5, 9], [2, 6], [2, 6]]);
  dice.roll = 0.999;
  const missed = await watch(8);
  assert.deepEqual([when(missed, ofNpc("animate", { animation: 6184 })), when(missed, onPlayer("hit", { mark: 482 })), when(missed, onPlayer("graphic", { id: 3466 }))], [[3, 7], [3, 7], [3, 7]]);
  assert.equal(when(missed, onPlayer("animate")).length, 3, "the flinch: of the last hit and both misses");
  assert.equal(of(missed[3], "sound").length, 1);
});

test("a goblin follows who walks off, no further than 8 from its own place, waits there, and is as new 16 ticks after its last swing; so is the player's fight", options, async () => {
  const { player, world, npc, watch, tick } = await meet([{ id: GOBLIN, ...HOME, wander: 8 }], at(3255, 3224));
  player.worn.set(3, { id: STAFF, amount: 1 });
  world.combat.start(player, npc);
  for (let i = 0; i < 6 && npc.lifePoints === 550; i++) await tick();
  world.combat.stop(player);
  while (npc.attacksAt !== world.now + npc.stats.ticks) await tick(); // it swings in this very tick
  const last = world.now, { vars } = player;
  assert.deepEqual([vars.bit(FIGHTING), vars.bit(ATTACKED), vars.get(TARGET), player.enemy, player.screen.isOpen(1490)], [1, 1, npc.who.index, null, true], "the window stays though they left the goblin alone");
  assert.notEqual(player.stance, -1);
  player.run = true;
  player.route = world.route(player, 3236, 3224);
  const places: number[] = [];
  let gaveUp = 0, seen: ServerPacket[][] = [];
  while (world.now < last + 15) {
    await tick();
    if (!npc.enemy && !gaveUp) { gaveUp = world.now - last; assert.ok(Math.abs(player.x - npc.x) >= 8, "they are too far off by then"); }
    places.push(npc.x);
  }
  assert.ok(gaveUp > 2 && gaveUp < 9, `it gave up after ${gaveUp}`);
  assert.deepEqual([places.at(-1), places.at(-4)], [HOME.x - 8, HOME.x - 8], `${places}`);
  assert.ok(npc.lifePoints < 550 && vars.bit(FIGHTING) === 1);
  seen = await watch(1);
  assert.deepEqual([npc.lifePoints, vars.bit(FIGHTING), vars.bit(ATTACKED), vars.get(TARGET), player.target, player.stance, player.screen.isOpen(1490)], [550, 0, 0, -1, null, -1, false]);
  assert.equal(of(seen[0], "target").at(-1)?.who.length, 0);
});

test("a dark wizard lets be who is 4 tiles away, and at 3 weakens them in the next tick and then strikes every fourth", options, async () => {
  const { player, watch, npc } = await meet([{ id: WIZARD, ...WIZARDS }], at(3227, 3361));
  player.skills.addXp("attack", 50);
  assert.deepEqual([npc.stats.lifePoints, npc.stats.maxHit, npc.stats.aggressive], [900, 220, true]);
  assert.deepEqual(when(await watch(5), ofNpc("animate")), []);
  player.moveTo(PREY);
  const seen = await watch(12);
  assert.deepEqual([when(seen, ofNpc("face")), when(seen, ofNpc("animate", { animation: 716 })), when(seen, ofNpc("animate", { animation: 14220 }))], [[0], [0], [4, 8]]);
  assert.equal(player.skills.level("attack"), player.skills.base("attack") - 1);
  assert.deepEqual([when(seen, onPlayer("hit", { mark: 139 })), when(seen, onPlayer("hit"))], [[6, 10], [6, 10]]);
  const [weaken, strike] = [seen[0], seen[4]].map((packets) => of(packets, "projectile")[0]);
  assert.deepEqual([[weaken.id, weaken.start, weaken.end, weaken.angle, weaken.progress], [strike.id, strike.start, strike.end, strike.angle, strike.progress, strike.fromHeight, strike.toHeight]], [[103, 61, 76, 16, 64], [2703, 55, 76, 3, 161, 112, 124]]);
  assert.deepEqual(of(seen[4], "sound").filter((s) => s.at.length).map((s) => [s.id, s.delay, s.at[0].range]), [[5283, 0, 15], [5334, 76, 10]]);
  assert.deepEqual(of(seen[4], "graphic").map((g) => [g.who.npc, g.id, g.delay, g.height, g.rotation]), [[true, 2702, 0, 0, 0], [false, 2708, 76, 90, 1]]);
});

test("nothing is seen of a spell that fails but the spell", options, async () => {
  const { watch, npc, player } = await meet([{ id: WIZARD, ...WIZARDS }], PREY, { roll: 0.999 });
  Object.defineProperty(npc, "stats", { value: { ...npc.stats, accuracy: 1 } });
  const seen = await watch(10);
  assert.ok(when(seen, ofNpc("animate", { animation: 14220 })).length >= 1 && when(seen, (p) => p.type === "projectile").length >= 2);
  assert.deepEqual([when(seen, onPlayer("hit")), when(seen, onPlayer("animate")), player.lifePoints], [[], [], player.maxLifePoints]);
});

test("one monster at a time goes for a player, and the next one when that is dead", options, async () => {
  const npcs = [{ id: WIZARD, ...WIZARDS }, { id: NECROMANCER, ...at(3230, 3361) }, { id: WIZARD, ...at(3229, 3363) }], { world, tick, player } = await meet(npcs, PREY);
  const attackers = () => world.npcs.all.filter((n) => n.enemy === player);
  assert.deepEqual([world.npcs.all[1].stats.maxHit, world.npcs.all[1].stats.given.accuracy, world.npcs.all[1].stats.lifePoints], [260, 134, 1000]);
  await tick(6);
  const [first] = attackers();
  assert.equal(attackers().length, 1);
  world.npcs.hide(first, 1000); first.enemy = null;
  await tick();
  assert.equal(attackers().length, 1);
  assert.notEqual(attackers()[0], first);
});

test("the strong, those with a fight of their own and those who have been there for ten minutes are left alone, until they move away and come back", options, async () => {
  const strong = await meet([{ id: GOBLIN, ...HOME }], at(3255, 3224), { aggressive: true });
  for (const skill of ["attack", "strength", "defence"] as const) strong.player.skills.addXp(skill, 5000);
  strong.npc.enemy = null;
  await strong.tick(20);
  assert.ok(strong.player.skills.combatLevel > 4 && strong.npc.enemy === null);

  const { player, npc, tick, world } = await meet([{ id: WIZARD, ...WIZARDS }], at(3227, 3361));
  player.settled = { ...PREY, since: world.now - 1000 };
  player.moveTo(PREY);
  await tick(3);
  assert.equal(npc.enemy, null);
  player.moveTo(at(PREY.x, PREY.y - 20)); await tick();
  player.moveTo(PREY); await tick(2);
  assert.equal(npc.enemy, player);
});

test("monsters across the water each try once for a player they can't reach, who is in no fight and may teleport", options, async () => {
  const bank = at(2613, 3276), { enter, tick, world } = await playWorld({ start: bank }), me = await enter("Ann"), { player } = me, tried = new Map<number, number[]>();
  player.vars.set(NO_RETALIATION, 1);
  player.vars.setBit(39, 1); // Varrock's lodestone
  for (let i = 0; i < 150; i++) { await tick(); for (const npc of world.npcs.all) if (npc.enemy === player) tried.set(npc.who.index, [...tried.get(npc.who.index) ?? [], i]); }
  // they wander: one may come near only long after the others
  assert.ok(tried.size > 1 && [...tried.values()].every((ticks) => ticks.length <= 16 && ticks.at(-1)! - ticks[0] === ticks.length - 1), JSON.stringify([...tried]));
  assert.deepEqual([player.lifePoints, player.vars.bit(FIGHTING)], [player.maxLifePoints, 0]);
  player.settled = { ...player.settled }; // as if they had been away
  await tick(2);
  assert.ok(world.npcs.all.some((npc) => npc.enemy === player));
  await me.click("1465:34"); await me.click("1092:21");
  await tick(30);
  assert.deepEqual([player.x, player.y], [3214, 3376]);
});

test("a blow ends work that is done over and over, but no conversation, and no work of who does not fight back", options, async () => {
  for (const [what, fights] of [["work", true], ["talk", false], ["peace", false]] as const) {
    const { player, world, npc, tick } = await meet([{ id: GOBLIN, ...HOME }], at(3255, 3224));
    let done = 0;
    player.vars.set(NO_RETALIATION, Number(what === "peace"));
    player.start(() => (what === "talk" ? player.delay(99) : repeat(player, { every: 2, act: () => { done++; } })));
    world.combat.provoke(npc, player);
    await tick(9);
    const before = done;
    await tick(4);
    assert.deepEqual([player.enemy === npc, player.scripts.running, done > before], [fights, !fights, what === "peace"], what);
  }
});
