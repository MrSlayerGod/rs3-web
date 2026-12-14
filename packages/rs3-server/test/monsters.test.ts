// Fights of guards, goblins and players at the bridge of Lumbridge, tick by tick as in the recording (skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "../src/actor.ts";
import { monsters } from "../src/content/monsters.ts";
import type { Npc, Spawn } from "../src/npc.ts";
import { seeded } from "./hostile.ts";
import { island, of, options } from "./island.ts";

const GUARD = 32429, GOBLIN = 11240, BONES = 526, STAFF = 1381, BOW = 841, ARROWS = 882, NO_RETALIATION = 462, LIFE = 550;
const at = (x: number, y: number): Tile => ({ x, y, plane: 0 });
const POST = at(3252, 3224), NEXT = at(3253, 3224), HOME = at(3256, 3224), AWAY = at(3246, 3221), AIR_STRIKE = 14;

/** The bridge with a guard and a goblin that does not walk about. */
async function bridge({ random = seeded(7), npcs = [{ id: GUARD, ...POST }, { id: GOBLIN, ...HOME }] as Spawn[], life = LIFE } = {}) {
  const made = await island(monsters, { npcs, random, monsters: (id) => (id === GOBLIN ? { lp: life, xp: life / 20, attack: 2, defence: 2 } : undefined) }), { world } = made;
  await world.ground.loadAround(POST.x, POST.y);
  await made.tick();
  const me = await made.join("Ann", AWAY), [guard, goblin] = npcs.map((s) => world.npcs.all.find((n) => n.type === s.id)!);
  me.news();
  return { ...made, ...me, guard, goblin };
}
type Bridge = Awaited<ReturnType<typeof bridge>>;
/** What happens to an NPC per tick, counted from now. */
async function watch({ tick, news }: Pick<Bridge, "tick" | "news">, ticks: number) {
  const seen: ServerPacket[][] = [];
  for (let i = 0; i < ticks; i++) { await tick(); seen.push(news()); }
  return (npc: Npc) => {
    const own = <T extends "animate" | "hit" | "face" | "graphic">(type: T) => seen.map((packets) => (of(packets, type) as Extract<ServerPacket, { type: T }>[]).filter(({ who }: { who: { npc: boolean; index: number } }) => who.npc && who.index === npc.who.index));
    const when = (is: boolean[]) => is.flatMap((yes, i) => (yes ? [i] : []));
    return {
      swings: (id: number) => when(own("animate").map((p) => p.some((a) => a.animation === id))),
      hits: own("hit").flatMap((p, i) => p.map(({ mark, amount }) => ({ tick: i, mark, amount }))),
      faces: own("face").flatMap((p, i) => p.map(({ to }) => [i, to[0]?.index ?? null])),
      graphics: own("graphic").flat(),
    };
  };
}

test("a guard strikes a goblin beside it, the goblin turns as the blow lands and strikes back, until one falls", options, async () => {
  const b = await bridge(), { guard, goblin, world } = b;
  goblin.moveTo(NEXT);
  const of_ = await watch(b, 40), g = of_(guard), o = of_(goblin);
  const start = g.swings(18241)[0], fall = o.swings(6182)[0];
  assert.ok(start <= 3, "it looks around every 3 ticks");
  assert.ok(g.swings(18241).every((t, i) => t === start + 4 * i) && g.swings(18241).length > 1, `${g.swings(18241)}`);
  assert.deepEqual(o.hits.map((h) => h.tick), g.swings(18241).filter((t) => t < fall).map((t) => t + 2), "a guard's blow takes 2 ticks");
  assert.ok(o.hits.every((h) => h.mark === 150 && h.amount >= 1 && h.amount <= 260), "it never misses");
  assert.equal(o.hits.reduce((sum, h) => sum + h.amount, 0), LIFE);
  assert.equal(o.faces[0][0], start + 2);
  assert.equal(o.swings(6184)[0], start + 4, "2 ticks after the blow");
  assert.deepEqual(g.hits.map((h) => h.tick), o.swings(6184).map((t) => t + 1).filter((t) => t < 40));
  assert.ok(g.hits.some((h) => h.mark === 492 && h.amount === 0));
  assert.ok(g.graphics.some((p) => p.id === 3466) && o.graphics.some((p) => p.id === 3465));
  assert.ok([...g.graphics, ...o.graphics].every((p) => p.id === -1 || (p.height >= 53 && p.height <= 149 && p.rotation < 8)));
  assert.deepEqual(g.faces.at(-1), [fall + 1, null], "the guard turns away a tick later");
  assert.equal(world.groundItems.all.length, 0, "what a guard kills leaves nothing");
});

test("a goblin falls for 5 ticks, is away for 69, and is back on its own tile with all its life, looking south", options, async () => {
  const { guard, goblin, tick } = await bridge();
  goblin.moveTo(NEXT);
  goblin.lifePoints = 1;
  while (!goblin.dying) await tick();
  await tick(4);
  assert.equal(goblin.hidden, false);
  await tick();
  assert.equal(goblin.hidden, true);
  await tick(68);
  assert.equal(goblin.hidden, true);
  await tick();
  assert.deepEqual([goblin.hidden, goblin.x, goblin.y, goblin.angle, goblin.lifePoints, guard.enemy], [false, HOME.x, HOME.y, 0, LIFE, null]);
});

test("a guard sees nobody 2 tiles away or diagonally, looks again 3 ticks after a fight, and strikes who walks on", options, async () => {
  const b = await bridge(), { guard, goblin, tick, world } = b;
  for (const place of [at(3254, 3224), at(3253, 3225), at(3253, 3223)]) {
    goblin.moveTo(place);
    await tick(10);
    assert.equal(guard.enemy, null);
  }
  goblin.moveTo(NEXT);
  while (!guard.enemy) await tick();
  goblin.goal = HOME; // on its way again
  await tick();
  const left = world.now + 1; // the guard sees it next tick
  await tick();
  assert.deepEqual([guard.enemy, guard.facing, guard.huntsAt, guard.x, guard.y], [null, null, left + 3, POST.x, POST.y]);
});

test("a guard stays on its post when the goblin steps away in the very tick of the blow, whoever moves first", options, async () => {
  const { guard: goblin, goblin: guard, tick } = await bridge({ npcs: [{ id: GOBLIN, ...HOME }, { id: GUARD, ...POST }] }); // the goblin moves first
  goblin.moveTo(NEXT);
  for (let i = 0; i < 4 && !guard.enemy; i++) { goblin.x = NEXT.x; goblin.goal = HOME; await tick(); }
  assert.ok(guard.enemy === goblin && goblin.x === NEXT.x + 1, "it struck, and the goblin is off");
  for (let i = 0; i < 6; i++) { assert.deepEqual([guard.x, guard.y], [POST.x, POST.y]); await tick(); }
});

test("guard and goblin hurt each other as often as was seen", options, async () => {
  const b = await bridge(), { guard, goblin, tick, world } = b;
  let guardHits = 0, guardBlows = 0, goblinHits = 0, goblinBlows = 0;
  const { hurt } = world.combat["hits"];
  world.combat["hits"].hurt = function (by, npc, o) { if (npc === goblin) { guardBlows++; guardHits += Number(o.damage > 0); } else { goblinBlows++; goblinHits += Number(o.damage > 0); } hurt.call(this, by, npc, o); };
  goblin.moveTo(NEXT);
  for (let i = 0; i < 4000; i++) { goblin.lifePoints = LIFE; await tick(); }
  assert.ok(guardBlows > 900 && guardHits === guardBlows);
  assert.ok(goblinBlows > 900 && goblinHits / goblinBlows > 0.06 && goblinHits / goblinBlows < 0.11, `${goblinHits} of ${goblinBlows}`);
  assert.ok(guard.lifePoints < 2350);
});

test("a player and a guard at one goblin, as recorded from F272 to F285: who goes where, strikes and turns when", options, async () => {
  const b = await bridge({ npcs: [{ id: GUARD, ...POST }, { id: GOBLIN, ...at(3258, 3226) }], life: 5000 }), { player, goblin, guard, tick, news, session, world } = b;
  player.worn.set(3, { id: STAFF, amount: 1 });
  player.vars.setBit(43, AIR_STRIKE);
  player.run = true;
  player.moveTo(at(3246, 3226));
  goblin.moveTo(at(3253, 3225)); goblin.goal = at(3245, 3225);
  guard.huntsAt = world.now + 2; // F273
  await new Promise((r) => setImmediate(r));
  news();
  world.receive(session, { type: "use_npc", index: goblin.who.index, option: goblin.config!.options.indexOf("Attack") });
  const ways: string[] = [], runs: string[] = [], casts: number[] = [], swings: [string, number][] = [], turns: unknown[] = [];
  for (let t = 272; t <= 285; t++) {
    await tick();
    const packets = news();
    ways.push(`${goblin.x},${goblin.y}`); runs.push(`${player.x}`);
    if (of(packets, "projectile").length) casts.push(t);
    for (const { who, animation } of of(packets, "animate")) if (who.npc && [18241, 6184].includes(animation)) swings.push([who.index === guard.who.index ? "guard" : "goblin", t]);
    for (const { who, to } of of(packets, "face")) if (who.npc) turns.push([who.index === guard.who.index ? "guard" : "goblin", t, to.length ? (to[0].npc ? "goblin" : "player") : null]);
  }
  assert.deepEqual(ways, ["3252,3225", "3251,3225", "3252,3225", "3253,3225", "3254,3224", "3255,3224", "3256,3224", "3257,3224", "3256,3225", "3255,3226", "3254,3226", "3253,3226", "3252,3226", "3251,3226"]);
  assert.deepEqual(runs.map(Number), [3246, 3246, 3246, 3246, 3246, 3248, 3248, 3250, 3250, 3250, 3250, 3250, 3250, 3250]);
  assert.deepEqual(casts, [273, 276, 279, 282, 285]);
  assert.deepEqual(swings, [["guard", 273], ["goblin", 285]]);
  assert.deepEqual(turns, [["guard", 273, "goblin"], ["guard", 274, null], ["goblin", 274, "player"]]);
});

test("who runs also stops where they can hit round a corner, as who walks does", options, async () => {
  for (const [goblinAt, playerAt] of [[at(3248, 3239), at(3255, 3236)], [at(3223, 3227), at(3227, 3234)], [at(3212, 3233), at(3213, 3227)]]) {
    const { player, goblin, world, session, news, tick } = await bridge({ npcs: [{ id: GUARD, ...POST }, { id: GOBLIN, ...goblinAt }], life: 5000 });
    await world.ground.loadAround(goblinAt.x, goblinAt.y);
    player.worn.set(3, { id: STAFF, amount: 1 });
    player.vars.setBit(43, AIR_STRIKE);
    player.run = true;
    player.moveTo(playerAt);
    await tick();
    news();
    world.receive(session, { type: "use_npc", index: goblin.who.index, option: goblin.config!.options.indexOf("Attack") });
    await tick(10);
    assert.ok(of(news(), "projectile").length >= 2, `from ${playerAt.x},${playerAt.y}`);
  }
});

test("a big NPC comes for who strikes it from within its leash, though that is further from its south-western tile", options, async () => {
  const { world, tick, player, goblin } = await bridge({ npcs: [{ id: GOBLIN, ...HOME }, { id: GOBLIN, ...HOME }], life: 100_000 });
  goblin.size = 4;
  player.worn.set(3, { id: BOW, amount: 1 }); player.worn.set(13, { id: ARROWS, amount: 100 });
  player.vars.set(NO_RETALIATION, 1);
  player.moveTo(at(HOME.x + 2, HOME.y + 12));
  world.combat.start(player, goblin);
  for (let i = 0; i < 12 && !goblin.enemy; i++) await tick();
  assert.deepEqual([goblin.enemy === player, goblin.flight, player.y - goblin.spawn.y], [true, null, 10]);
});

test("clicking Attack again and again does not slow the player down", options, async () => {
  const attacks = async (every: number) => {
    const { player, goblin, world, session, tick } = await bridge({ life: 5000 }), ticks: number[] = [];
    player.moveTo(at(HOME.x - 1, HOME.y));
    await tick();
    const start = world.now;
    for (let t = 0; t < 24; t++) {
      if (t % every === 0) world.receive(session, { type: "use_npc", index: goblin.who.index, option: goblin.config!.options.indexOf("Attack") });
      await tick();
      if (player.attacksAt === world.now + 3) ticks.push(world.now - start);
    }
    return ticks;
  };
  const once = await attacks(24);
  assert.equal(once.length, 8);
  assert.deepEqual(await attacks(1), once);
  assert.deepEqual(await attacks(2), once);
});

test("a player is paid for their own share; the loot is theirs when they did most, and nobody's when a guard did", options, async () => {
  for (const [byGuard, loot] of [[194, [BONES]], [356, []]] as const) {
    const { player, goblin, guard, world, tick } = await bridge(), { skills } = player, hit = { style: "magic", critical: false } as const;
    const before = skills.xpIn("constitution");
    world.combat["hits"].hurt(guard, goblin, { ...hit, damage: byGuard });
    world.combat["hits"].hurt(player, goblin, { ...hit, damage: 260 + LIFE }); // only what is left counts
    await tick(6);
    if (loot.length) assert.ok(world.groundItems.all.some((i) => i.id === BONES), "the winning player gets bones and the wiki rolls");
    else assert.deepEqual(world.groundItems.all, [], "a guard's kill gives no loot");
    const share = (LIFE - byGuard) / 20;
    for (const [skill, part] of [["magic", share / 2], ["defence", share / 2]] as const) assert.ok(Math.abs(skills.xpIn(skill) - part) <= 0.1, `${skill} ${skills.xpIn(skill)}`);
    assert.ok(Math.abs(skills.xpIn("constitution") - before - share * 0.33) <= 0.1);
  }
});

test("NPCs get a life point back every 100 ticks, also in a fight", options, async () => {
  const { guard, tick } = await bridge();
  guard.lifePoints = 1000;
  await tick(300);
  assert.equal(guard.lifePoints, 1003);
});

test("who fights an NPC sees the life point it gets back", options, async () => {
  const { player, goblin, world, tick, news } = await bridge();
  player.moveTo(at(HOME.x - 1, HOME.y));
  world.combat.start(player, goblin);
  player.attacksAt = Infinity;
  goblin.lifePoints = 274;
  while (world.now % 100 !== 99) await tick();
  news();
  await tick();
  assert.deepEqual(of(news(), "npc_life").map((p) => [p.now, p.most]), [[275, LIFE]]);
});

test("ducks stay in the water, also where one can walk over it", options, async () => {
  const { world, tick } = await bridge({ npcs: [{ id: 2693, ...at(3244, 3222), wander: 16 }] }), [duck] = world.npcs.all, { map } = world.ground;
  const been = new Set<string>();
  for (let i = 0; i < 3000; i++) { await tick(); been.add(`${duck.x},${duck.y}`); }
  assert.ok(been.size > 10, `${been.size} tiles`);
  for (const tile of been) { const [x, y] = tile.split(",").map(Number); assert.ok(map.isWater(x, y) && !map.canStand(x, y, 0), tile); }
});

test("who does not wander by the cache stands still", options, async () => {
  const { guard, tick } = await bridge({ npcs: [{ id: GUARD, ...POST, wander: 8 }] });
  await tick(300);
  assert.deepEqual([guard.x, guard.y], [POST.x, POST.y]);
});
