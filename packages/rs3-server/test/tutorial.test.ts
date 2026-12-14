// The tutorial island from making a character to Lumbridge (skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { component } from "../src/components.ts";
import { Item, Person, Thing } from "../src/content/tutorial/ids.ts";
import { inTutorial } from "../src/content/tutorial/progress.ts";
import { readTexts } from "../src/content/tutorial/texts.ts";
import { options } from "./island.ts";
import { Distracted, meetAdventureGuide, PLAY, playTo, tutorialWorld, type Islander } from "./tutorialPlayer.ts";

const INTRODUCTION = 14906, AFTER_TUTORIAL = 49044;
/** Where the arrow of the tutorial was put, one after the other, without repeats. */
const arrows = (me: Islander, slot = 3) => me.packets().flatMap((p) => (p.type === "hint" && p.slot === slot ? p.tile.map((t) => `${t.x},${t.y}`) : []))
  .filter((to, i, all) => to !== all[i - 1]);
type Hint = Extract<ServerPacket, { type: "hint" }>;
const objectives = (me: Islander) => me.packets().flatMap((p) => (p.type === "varps" ? p.values.filter((v) => v.id === 7124).map((v) => v.value) : [])).filter((id) => id);
const arrowNow = (me: Islander) => me.packets().findLast((p): p is Hint => p.type === "hint" && p.slot === 3)?.tile.map((t) => `${t.x},${t.y}`)[0];
const messages = (me: Islander) => me.packets().flatMap((p) => (p.type === "message" ? [p.text] : []));

// docs/formats/tutorial.md 1 and 2.4
const LIVE_ARROWS = `3798,4259 3801,4259 3807,4250 3808,4242 3807,4250 3803,4250 3807,4250 3793,4244 3779,4236 3782,4236 3779,4236 3777,4242 3790,4274 3792,4271
  3664,4314 3655,4316 3657,4317 3654,4313 3654,4310 3664,4314 3664,4311 3664,4314 3662,4310 3662,4313 3678,4310 3679,4314 3685,4324 3679,4314 3685,4324 3698,4315
  3826,4273 3825,4274 3833,4276 3827,4259 3825,4258 3826,4254 3845,4241 3845,4246 3845,4241`.split(/\s+/);
/** Which other rock glows is chance: these two may as well be it as the recorded ones. */
const GLOWING: Record<string, string> = { "3653,4316": "3657,4317", "3652,4312": "3654,4310" };
// without the two that jump back and on again within one tick
const LIVE_OBJECTIVES = [
  3898, 3899, 3900, 3901, 4622, 3906, 3907, 3902, 3903, 3904, 3909, 3905, 3909, 3910, 3911, 3912, 3913, 3917, 3918, 3919, 3920, 3921, 3922, 4521, 3923, 3924, 3925,
  3926, 3927, 3928, 3929, 3930, 3931, 3932, 3933, 3934, 3935, 3937, 3938, 4522, 4523, 4524, 3939, 3940, 3941, 3942, 3943, 3944, 3945, 4525, 4526, 3946, 3945, 3946,
  3947, 3948, 3949, 4527, 4528, 4529, 4530, 3950,
];

test("who does as they are told plays every step with the live game's arrows and objectives, and ends in Lumbridge", options, async () => {
  const { world, begin } = await tutorialWorld(), me = await begin("Ann"), { player } = me;
  await playTo(me);
  assert.deepEqual(arrows(me).map((at) => GLOWING[at] ?? at), LIVE_ARROWS);
  assert.deepEqual(objectives(me), LIVE_OBJECTIVES);
  assert.equal(player.vars.bit(AFTER_TUTORIAL), 100);
  assert.deepEqual([player.x, player.y], [3233, 3221]);
  assert.equal(player.vars.get(9774), -1, "the chat window, which the game's script hides on the island, is there");
  const { backpack, skills } = player;
  assert.ok(backpack.has(Item.bucket) && backpack.has(Item.pot) && !backpack.has(Item.dagger) && !backpack.has(Item.emptyPot));
  assert.deepEqual((["fishing", "woodcutting", "firemaking", "cooking"] as const).map((s) => skills.xpIn(s)), [10, 25, 40, 110]);
  assert.equal(skills.level("cooking"), 2);
  assert.ok(!world.npcs.all.some((n) => n.type === Person.dragon));
  await meetAdventureGuide(me);
  assert.equal(player.vars.bit(INTRODUCTION), 6);
  assert.deepEqual(arrows(me, 1), ["3238,3223", "3244,3198"]);
  assert.equal(player.screen.hasModal, false);
});

/** Plays on, but at each step the player gives up after `packets` packets and `then` does something else; returns them at the end. */
async function playDistracted(me: Islander, packets: number, then: (me: Islander) => Promise<Islander>) {
  const before = new Set<number>();
  while (inTutorial(me.player)) {
    await me.until("a free player", () => !me.player.locked);
    const step = me.step();
    if (before.has(step)) { await playTo(me, step + 1); continue; }
    before.add(step);
    me.distractAfter(packets);
    try { await PLAY[step](me); } catch (e) {
      if (!(e instanceof Distracted)) throw e;
      me.distractAfter(Infinity);
      me = await then(me);
    }
    me.distractAfter(Infinity);
    await me.wait(2);
  }
  return me;
}

for (const packets of [1, 2, 4]) {
  test(`who leaves after ${packets} things at every step comes back to the same step with an arrow or something that blinks`, options, async () => {
    const { begin, enter } = await tutorialWorld();
    const me = await playDistracted(await begin("Ann"), packets, async (before) => {
      const step = before.step(), objective = before.player.vars.get(7124);
      await before.leave();
      const back = await enter("Ann");
      assert.equal(back.step(), step);
      assert.equal(back.player.vars.get(7124), objective);
      const blinks = back.packets().some((p) => p.type === "varcs" && p.numbers.some((v) => v.id === 1957 && v.value > 0)), panel = back.player.screen.isOpen(955);
      if (inTutorial(back.player) && step !== 43) assert.ok(arrowNow(back) || blinks || panel || (step === 96 && back.player.worn.has(Item.staff)), `a hint at ${step}`);
      return back;
    });
    assert.equal(me.player.vars.bit(AFTER_TUTORIAL), 100);
  });

  test(`who walks off after ${packets} things at every step can still finish`, options, async () => {
    const { begin } = await tutorialWorld();
    const me = await playDistracted(await begin("Ann"), packets, async (me) => {
      await me.send({ type: "walk", x: me.player.x - 1, y: me.player.y + 1 });
      await me.wait(3);
      return me;
    });
    assert.equal(me.player.vars.bit(AFTER_TUTORIAL), 100);
  });
}

test("what comes later can't be done yet, and changes nothing", options, async () => {
  const { begin } = await tutorialWorld(), me = await begin("Ann"), { player } = me;
  const refused = async (what: () => Promise<unknown>) => {
    await me.until("a free player", () => !player.locked);
    const step = me.step(), told = messages(me).length;
    await what();
    await me.until("an answer", () => messages(me).length > told);
    await me.wait(2);
    assert.equal(me.step(), step);
  };
  await refused(() => me.loc(Thing.guideDoor, "Open"));
  await playTo(me, 8);
  await refused(() => me.npc(Person.fishingSpot, "Net"));
  await refused(() => me.loc(Thing.trees[0], "Chop down"));
  await refused(() => me.loc(Thing.survivalGate[0], "Open"));
  await playTo(me, 32);
  await refused(() => me.loc(Thing.chefDoor, "Open"));
  await playTo(me, 40);
  await refused(() => me.loc(Thing.caveEntrance, "Climb down"));
  await playTo(me, 48);
  await refused(() => me.loc(Thing.largeTin, "Mine"));
  await refused(() => me.loc(Thing.furnace, "Smelt"));
  await refused(() => me.loc(Thing.anvil, "Smith"));
  await refused(() => me.loc(Thing.mineGate[0], "Open"));
  await playTo(me, 64);
  await refused(() => me.npc(Person.rat, "Attack"));
  await refused(() => me.loc(Thing.caveExit, "Go through"));
  await playTo(me, 72);
  await refused(() => me.loc(Thing.bankBooth, "Bank"));
  await refused(() => me.loc(Thing.financeDoor, "Open"));
  await playTo(me, 78);
  await refused(() => me.loc(Thing.altar, "Pray"));
  await refused(() => me.loc(Thing.prayerDoor, "Open"));
  await playTo(me, 92);
  await refused(() => me.npc(Person.chicken, "Attack"));
  await playTo(me);
  assert.equal(player.vars.bit(AFTER_TUTORIAL), 100);
});

test("who wants to trade on the island is told in a box that it has to wait, as there is no chat window", options, async () => {
  const { begin, tick } = await tutorialWorld(), ann = await begin("Ann"), bob = await begin("Bob"), BOX = 1186, TRADE_WITH = 3;
  await ann.until("a free player", () => !ann.player.locked);
  ann.player.moveTo({ x: bob.player.x + 1, y: bob.player.y, plane: bob.player.plane }); await tick(2);
  await ann.send({ type: "use_player", index: bob.player.index, option: TRADE_WITH });
  await ann.until("the box", () => ann.page() === BOX);
  assert.ok(ann.packets().some((p) => p.type === "if_text" && /trade once you have left/.test(p.text)));
  await ann.next();
  assert.deepEqual([ann.page(), ann.player.trade, bob.player.trade], [undefined, null, null]);
});

test("who leaves while the dragon is there comes back to an ordinary screen", options, async () => {
  const { begin, enter, world } = await tutorialWorld(), me = await begin("Ann");
  await playTo(me, 96);
  await me.item(Item.staff, 2);
  await me.click("1461:1", 14, 2);
  await me.npc(Person.chicken, "Attack");
  await me.read();
  await me.until("the dragon", () => world.npcs.all.some((n) => n.type === Person.dragon));
  assert.equal(me.player.vars.bit(207), 1);
  await me.leave();
  assert.ok(!world.npcs.all.some((n) => n.type === Person.dragon));
  const back = await enter("Ann");
  assert.equal(back.step(), 97);
  assert.equal(back.player.vars.bit(207), 0);
  await playTo(back);
  assert.equal(back.player.vars.bit(AFTER_TUTORIAL), 100);
});

test("who comes back sees the windows of their step once their screen stands", options, async () => {
  const { begin, enter } = await tutorialWorld(), me = await begin("Ann");
  await playTo(me, 14);
  await me.leave();
  const back = await enter("Ann"), broughtUp = () => back.packets().flatMap((p) => (p.type === "script" && p.id === 8310 ? p.args : []));
  assert.deepEqual(broughtUp(), []);
  await back.send({ type: "ready" });
  assert.deepEqual(broughtUp(), [2, 32]);
});

test("without a recording the island speaks in our own words, and none is missing", options, async () => {
  const { begin } = await tutorialWorld(readTexts("no such file.json")), me = await begin("Ann");
  await playTo(me);
  const said = me.packets().flatMap((p) => (p.type === "if_text" || p.type === "message" ? [p.text] : []));
  assert.ok(said.length > 100);
  assert.deepEqual(said.filter((text) => /^\[.+ #\d+\]$/.test(text)), []);
  assert.equal(me.player.vars.bit(AFTER_TUTORIAL), 100);
});

test("the tutorial leaves who has done it alone", options, async () => {
  const { begin, enter } = await tutorialWorld(), me = await begin("Ann");
  await playTo(me);
  await me.until("a free player", () => !me.player.locked);
  await me.leave();
  const back = await enter("Ann");
  assert.ok(!back.packets().some((p) => p.type === "hint" && p.slot === 3));
  assert.deepEqual([back.player.x, back.player.y], [3233, 3221]);
});

test("windows explain themselves once: the skill guide and the combat settings, and the ironman tutor offers the game modes", options, async () => {
  const { begin } = await tutorialWorld(), me = await begin("Ann"), { player } = me, { screen, vars } = player, PANEL = 955;
  await playTo(me, 92);
  player.moveTo({ x: 3832, y: 4238, plane: 0 });
  await me.wait();
  await me.npc(Person.ironman, "Talk to");
  for (let i = 0; i < 20 && !screen.isOpen(1188); i++) { if (me.page()) await me.next(); else await me.wait(); }
  await me.send({ type: "resume", component: component("1188:13"), child: 0xffff });
  await me.wait(2);
  assert.ok(screen.isOpen(798));
  await me.click("798:22"); await me.click("798:6"); await me.click("798:6");
  assert.deepEqual([vars.bit(49039), screen.isOpen(798)], [1, false]);

  await playTo(me);
  await me.until("a free player", () => !player.locked);
  await me.send({ type: "close_modal", groups: [PANEL, 1218] });
  const attack = async () => { await me.click("1466:7", 0); await me.wait(2); return screen.isOpen(PANEL); };
  assert.equal(await attack(), true);
  assert.ok(screen.isOpen(1218));
  await me.send({ type: "close_modal", groups: [PANEL, 1218] });
  assert.equal(screen.isOpen(PANEL), false);
  assert.equal(await attack(), false, "only the first time");
  await me.send({ type: "close_modal", groups: [PANEL, 1218] });

  const settings = async () => { await me.click("1431:0", 12); return screen.isOpen(PANEL); };
  assert.deepEqual([await settings(), await settings(), await settings()], [true, false, true], "until it is read");
  await me.click("955:17");
  assert.deepEqual([await settings(), await settings()], [false, false]);
});

test("the unfinished dagger holds its heat and work for the tooltip, as recorded", options, async () => {
  const { begin } = await tutorialWorld(), me = await begin("Ida");
  await playTo(me, 62);
  const states = me.packets().flatMap((p) => (p.type === "items" && p.container === 93 ? p.slots.filter((s) => s.item === Item.unfinished).map((s) => s.vars) : []));
  const hot = [1, 2, 3, 4, 5, 6, 7, 8].map((blow) => [0, ((23 + 20 * blow) << 16) | 1, 266 - 30 * blow, (6 << 16) | (306 - 10 * blow)]);
  assert.deepEqual(states.slice(0, 3), [[0, 1, 300, 393226], [0, 851969, 281, 262144], [0, 1507329, 266, 262144]]);
  assert.deepEqual(states.filter((s) => s[2] < 266), hot);
  assert.ok(states.some((s) => s[3] === 393522));
});

test("clicking twice on what opens a window leaves it open and working", options, async () => {
  const { begin } = await tutorialWorld(), me = await begin("Ann"), { player } = me, { screen } = player;
  await playTo(me, 54);
  await me.loc(Thing.furnace, "Smelt");
  await me.until("the window", () => screen.isOpen(37));
  await me.loc(Thing.furnace, "Smelt");
  await me.wait(2);
  assert.ok(screen.isOpen(37));
  await me.click("37:137");
  await me.read();
  assert.ok(player.backpack.has(Item.bar, 2));

  await playTo(me, 98);
  await me.until("a free player", () => !player.locked);
  await me.click("1465:34"); await me.click("1465:34"); await me.wait(2);
  assert.ok(screen.isOpen(1092) && screen.isOpen(955), "the map and what is said about it");
  assert.equal(player.vars.get(8746), 5619);
});

test("who walks up to the adventure guide to talk hears it once, and no arrow stays", options, async () => {
  const { begin } = await tutorialWorld(), me = await begin("Ann");
  await playTo(me);
  await me.until("a free player", () => !me.player.locked);
  const before = me.packets().length;
  await me.talk(Person.adventureGuide);
  assert.equal(me.packets().slice(before).filter((p) => p.type === "if_text" && p.component === component("1184:10")).length, 3);
  assert.equal(me.packets().findLast((p): p is Hint => p.type === "hint" && p.slot === 1)?.tile.length, 0);
});

test("fishing, chopping, lighting, cooking and baking take the recorded ticks", options, async () => {
  const { begin } = await tutorialWorld(), me = await begin("Jo");
  await playTo(me, 38);
  const tickOf = (after: number, so: (p: ServerPacket) => boolean) => me.got.find((g) => g.tick >= after && so(g.packet))?.tick ?? NaN;
  const shown = (animation: number, from = 0) => tickOf(from, (p) => p.type === "animate" && p.animation === animation);
  const gained = (from: number, skill: number) => tickOf(from, (p) => p.type === "stats" && p.stats.length === 1 && p.stats[0].skill === skill && p.stats[0].xp > 0) - from;
  const net = shown(24930), axe = shown(21191), fire = shown(25600), cook = shown(35803), bake = shown(35803, cook + 5);
  // T202 to T208, T238 to T244, T265 to T266, T277 to T280, T345 to T348
  assert.deepEqual([gained(net, 10), gained(axe, 8), gained(fire, 11), gained(cook, 7), gained(bake, 7)], [6, 6, 1, 3, 3]);
  assert.equal(tickOf(fire, (p) => p.type === "locs" && !p.reset && p.added.some((l) => l.id === Thing.fire)) - fire, 1);
});

test("with a square minimap the adventure guide is in the menu behind the cog, and the panel points there", options, async () => {
  const { begin } = await tutorialWorld(), me = await begin("Ann"), { vars, screen } = me.player, SHAPE = 60446, PAGE = 8746;
  await playTo(me);
  await me.until("a free player", () => !me.player.locked);
  vars.setBit(SHAPE, 0);
  await me.send({ type: "walk", x: 3237, y: 3222 });
  await me.read();
  assert.equal(vars.get(PAGE), 21490);
  await me.click("1433:6", 0);
  await me.until("the book", () => screen.isOpen(870));
});
