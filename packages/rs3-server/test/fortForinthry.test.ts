// Fort Forinthry for who has built nothing and for who has built it all, both there at once (docs/places.md). What the two see is checked against two
// recordings of the live game, R11 (built) and R12 (nothing, on a free world).
import test from "node:test";
import "./noMistakes.ts";
import assert from "node:assert/strict";
import { findRoute } from "../../rs3-collision/src/route.ts";
import { DIRECTIONS, EXAMINE } from "../../rs3-protocol/src/index.ts";
import type { Npc } from "../src/npc.ts";
import type { Player } from "../src/player.ts";
import { of, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const at = (x: number, y: number, plane = 0) => ({ x, y, plane }), LODESTONE = at(3298, 3525), COURT = at(3297, 3553), BLUEPRINTS = 125059, SIDE_GATE = 125498, REAR_DOOR = 124948, TABLET = 8007, MAKE = 1370;
/** Everything built and every quest of the fort done: the varbits of docs/places.md. */
const DONE: Record<number, number> = {
  52502: 3, 52503: 1, 52504: 1, 52505: 1, 33400: 1, 52822: 2, 52991: 3, 53028: 2, 54486: 1, 52506: 1, 52507: 1, 52520: 1, 52996: 1, 52993: 1, 52518: 1, 52595: 2,
  52592: 65, 52854: 1, 53035: 100, 51669: 2, 56016: 1, 18828: 1, 51668: 2, 53045: 1, 52997: 80,
};
const build = (player: Player) => { for (const [bit, value] of Object.entries(DONE)) player.vars.setBit(Number(bit), value); };
/** The people of the fort, by the shell that stands there, where it stood in the recording. */
const PEOPLE: [name: string, shell: number, x: number, y: number, plane?: number][] = [
  ["Bill", 29805, 3286, 3557], ["Aster", 29807, 3302, 3571], ["Overseer Siv", 29810, 3319, 3540], ["Father Flint", 29812, 3323, 3563], ["Copperpot", 29814, 3303, 3546], ["Zoe", 29816, 3296, 3558],
  ["Guard captain Sofía", 30079, 3290, 3537], ["The Raptor", 30027, 3292, 3544], ["Fort Guard", 30029, 3301, 3527], ["Fort Guard", 30029, 3289, 3574], ["Fort Guard", 30030, 3307, 3527], ["Fort Guard", 30030, 3284, 3574],
  ["Princess", 23161, 3314, 3569], ["Rodney", 23159, 3315, 3569], ["Leaf", 30526, 3296, 3567], ["Granny Rowan", 26134, 3296, 3568],
];
const ON_THE_WALLS = [30115, 30116], GROVE: typeof PEOPLE = [["Oak", 30071, 3351, 3549], ["Willow", 30074, 3353, 3546], ["Tool leprechaun", 30076, 3357, 3542]];
/** Inside the walls, the Fort's own ground. */
const isInside = ({ x, y }: { x: number; y: number }) => x >= 3278 && x <= 3332 && y >= 3532 && y <= 3574;

test("the same fort is full of people for who has built it, and empty for who has not", options, async () => {
  const { world, enter, tick } = await playWorld({ start: LODESTONE, load: [COURT, at(3345, 3549)], random: () => 0.5 });
  const ann = await enter("Ann"), bob = await enter("Bob");
  build(bob.player);
  for (const me of [ann, bob]) await me.go(COURT);
  const seen = ({ player }: typeof ann) => world.view(player).shown, shown = ({ player }: typeof ann, npc: Npc) => world.shownNpc(player, npc)?.config;
  for (const [name, shell, x, y] of PEOPLE) {
    const npc = world.npcs.all.find((n) => n.type === shell && n.x === x && n.y === y);
    assert.ok(npc, `${name} at ${x},${y}`);
    // both are told of the shell, as on the live game, which sends those that show nobody too; what it shows follows the player's varbits
    assert.deepEqual([ann, bob].map((me) => seen(me).includes(npc)), [true, true], name);
    assert.equal(shown(bob, npc)?.name, name);
    assert.equal(shown(ann, npc), undefined, `${name} is not there for who built nothing`);
  }
  const named = (me: typeof ann) => seen(me).filter((n) => isInside(n) && shown(me, n)?.name).map((n) => shown(me, n)!.name);
  assert.deepEqual(named(ann), [], "nobody at all inside the walls");
  assert.equal(named(bob).length, PEOPLE.filter(([, , x, y]) => isInside({ x, y })).length);

  // a click that no honest client sends
  const { who: { index } } = world.npcs.nearest(29814, ann.player)!, start = { x: ann.player.x, y: ann.player.y };
  ann.news();
  for (const option of [0, 1, 2, 3, EXAMINE]) await ann.send({ type: "use_npc", index, option }, 4);
  assert.deepEqual([{ x: ann.player.x, y: ann.player.y }, of(ann.news(), "message").length, ann.player.screen.isOpen(517)], [start, 0, false]);
  await bob.npc(29814, "Bank");
  assert.ok(bob.player.screen.isOpen(517), "Copperpot keeps a bank");

  await bob.go(at(3345, 3549)); await ann.go(at(3345, 3549));
  for (const [name, shell, x, y] of GROVE) {
    const npc = world.npcs.all.find((n) => n.type === shell && n.x === x && n.y === y)!;
    assert.deepEqual([shown(bob, npc)?.name, shown(ann, npc)?.name], [name, undefined], name);
  }
  await tick();
});

test("the guards at the gates stand still, those on the walls walk there and are seen from below, and no zombie gets in", options, async () => {
  const { world, enter, tick } = await playWorld({ start: LODESTONE, load: [COURT] }), me = await enter("Ann");
  build(me.player);
  await me.go(COURT);
  const gate = world.npcs.all.filter((n) => [30029, 30030].includes(n.type)), walls = world.npcs.all.filter((n) => ON_THE_WALLS.includes(n.type)), zombies = world.npcs.all.filter((n) => [30017, 30018].includes(n.type) && n.y < 3600);
  assert.deepEqual([gate.length, walls.length, zombies.length > 8], [4, 2, true]);
  const ways = new Set<string>();
  let told = 0;
  for (let i = 0; i < 600; i++) {
    await tick();
    for (const n of gate) assert.deepEqual([n.x, n.y], [n.spawn.x, n.spawn.y]);
    for (const n of walls) { assert.equal(n.plane, 1); ways.add(`${n.type} ${n.x},${n.y}`); told += Number(world.view(me.player).sees(n)); }
    for (const n of zombies) assert.ok(!isInside(n), `a zombie at ${n.x},${n.y}`);
  }
  assert.ok(ways.size > 10 && told > 300, `${ways.size} tiles, told ${told} times`);
  const { who: { index } } = walls.find((n) => world.view(me.player).sees(n))!;
  await me.send({ type: "use_npc", index, option: 0 }, 5); // up there: one can't get to them
  assert.deepEqual([me.player.x, me.player.y, me.player.using], [COURT.x, COURT.y, null]);
});

test("the ground is the same for both, and lets them walk as the two recorded players did", options, async () => {
  const { world, enter } = await playWorld({ start: LODESTONE, load: [COURT, at(3345, 3549)] }), { map } = world.ground;
  const ways = { built: [at(3298, 3525), at(3303, 3531), at(3303, 3540), at(3297, 3553), at(3288, 3555), at(3329, 3549), at(3333, 3549)], nothing: [at(3305, 3522), at(3305, 3537), at(3297, 3553), at(3288, 3555)] };
  for (const way of Object.values(ways)) for (let i = 1; i < way.length; i++) {
    const [from, to] = [way[i - 1], way[i]]; let { x, y } = from;
    for (const d of findRoute(map, x, y, 0, to.x, to.y)) { x += DIRECTIONS[d][0]; y += DIRECTIONS[d][1]; }
    assert.deepEqual({ x, y }, { x: to.x, y: to.y });
  }
  const ann = await enter("Ann"), bob = await enter("Bob");
  build(bob.player);
  // nobody walks through the side gate's wall or the rear gate, whatever they have built
  for (const [from, to] of [[at(3333, 3549), at(3338, 3549)], [at(3286, 3575), at(3286, 3578)]]) for (const me of [ann, bob]) {
    await me.go(from); await me.send({ type: "walk", x: to.x, y: to.y }, 4);
    assert.notDeepEqual({ x: me.player.x, y: me.player.y }, { x: to.x, y: to.y });
  }
});

test("the side gate brings who has built it through, both ways, and does nothing for who has not", options, async () => {
  const { world, enter, tick } = await playWorld({ start: LODESTONE, load: [COURT, at(3345, 3549)] }), ann = await enter("Ann"), bob = await enter("Bob"), [WEST, EAST] = [at(3333, 3549), at(3338, 3549)];
  build(bob.player);
  const gate = world.ground.map.near(3335, 3549, 0, 6).find((l) => l.id === SIDE_GATE)!, click = { type: "use_loc", id: gate.id, x: gate.x, y: gate.y, level: gate.level, shape: gate.type, option: 0 } as const;
  const where = ({ player: { x, y, plane } }: typeof ann) => ({ x, y, plane });
  await ann.go(WEST); await ann.send(click, 8);
  assert.deepEqual(where(ann), WEST);

  await bob.go(at(3329, 3549));
  await bob.send(click);
  while (bob.player.using) await tick();
  assert.deepEqual([where(bob), bob.player.screen.isOpen(89)], [WEST, true], "it goes black first");
  await tick();
  assert.deepEqual(where(bob), EAST, "one tick later, as in the recording");
  await tick(4);
  assert.deepEqual([bob.player.screen.isOpen(89), bob.player.locked], [false, false]);
  await bob.send(click, 8);
  assert.deepEqual(where(bob), WEST, "and back");
});

test("the blueprints show the plans to who has begun with the fort, and lead everybody else to Varrock", options, async () => {
  const { enter } = await playWorld({ start: LODESTONE, load: [COURT] }), ann = await enter("Ann"), bob = await enter("Bob");
  build(bob.player);
  await ann.go(at(3289, 3555)); await ann.loc(BLUEPRINTS, "Check plans");
  assert.ok(!ann.player.screen.isOpen(MAKE));
  await ann.talk(); assert.match(ann.heard(), /Varrock/);
  assert.equal(ann.count(TABLET), 1);
  await ann.loc(BLUEPRINTS, "Check plans"); await ann.talk();
  assert.equal(ann.count(TABLET), 1, "once only");

  await bob.go(at(3289, 3555)); await bob.loc(BLUEPRINTS, "Check plans");
  const { vars, screen, backpack } = bob.player, plans = () => [1168, 7881, 1169, 1170, 9409].map((id) => vars.get(id));
  assert.ok(screen.isOpen(MAKE) && screen.isOpen(1371));
  assert.deepEqual(plans(), [16786, 16785, 16787, 54423, 19], "the two lists, their names and the table, as recorded; and not a building that stands already");
  await bob.click("1477:944", 3); // the second row of the list of lists
  assert.deepEqual(plans().slice(2, 4), [16784, 54443]);
  bob.news(); await bob.send({ type: "resume", component: MAKE << 16 | 31, child: 65535 }, 2);
  assert.deepEqual([of(bob.news(), "message").length, screen.isOpen(MAKE), backpack.items.length], [1, true, 0], "says that one can't build yet");
  // which plan is chosen: what comes next, for the level they have
  const chosen = async () => { await bob.click("1370:33"); bob.news(); await bob.loc(BLUEPRINTS, "Check plans"); return vars.get(1170); };
  bob.player.skills.addXp("construction", 14_000_000);
  assert.equal(await chosen(), 55934, "the recorded one, for who has built as much and has the level");
  assert.ok(of(bob.news(), "message").some((m) => /not possible/.test(m.text)), "says at once that one can't build yet");
  const tiers = [52502, 52505, 52504, 33400, 52822, 52991, 53028, 54486].map((bit) => [bit, vars.bit(bit)]);
  for (const [bit] of tiers) vars.setBit(bit, 3);
  vars.setBit(52503, 7);
  assert.equal(await chosen(), 55934, "nothing is left to build");
  vars.setBit(52502, 0);
  assert.equal(await chosen(), 54419, "only the workshop is");
  // with all that the first workshop takes
  await bob.click("1370:33");
  for (const [item, amount] of [[2347, 1], [8794, 1], [54452, 8], [54460, 6]]) backpack.add(item, amount);
  const before = JSON.stringify(backpack.slots);
  await bob.loc(BLUEPRINTS, "Check plans");
  bob.news(); await bob.send({ type: "resume", component: MAKE << 16 | 31, child: 65535 }, 3);
  assert.deepEqual([of(bob.news(), "message").length, screen.isOpen(MAKE), JSON.stringify(backpack.slots)], [1, true, before], "nothing is taken for what is not built");
  await bob.click("1370:33");
  assert.ok(!screen.isOpen(MAKE)); assert.deepEqual(plans(), [-1, -1, -1, -1, 0]);
});

test("the rear gate lets who has built it out and in, for them alone", options, async () => {
  const { enter } = await playWorld({ start: LODESTONE, load: [COURT, at(3286, 3590)] }), bob = await enter("Bob"), ann = await enter("Ann");
  build(bob.player);
  for (const me of [ann, bob]) await me.go(at(3287, 3572));
  await bob.loc(REAR_DOOR, "Open");
  assert.deepEqual([bob.player.x, bob.player.y, bob.player.vars.bit(52520), ann.player.vars.bit(52520), bob.player.passing], [3287, 3578, 1, 0, false]);
  await bob.loc(REAR_DOOR, "Open");
  assert.deepEqual([bob.player.y, bob.player.locked], [3575, false]);
});
