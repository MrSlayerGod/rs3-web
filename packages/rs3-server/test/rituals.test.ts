// Rituals at the site in the City of Um, as the recording of the makeshift communion has them (skipped without the local mirror).
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { gameData } from "../src/gameData.ts";
import { MAKESHIFT, ritualData, rituals, siteOf, SPOTS, type RitualEvent } from "../src/rituals.ts";
import { of, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const HALL = { x: 1038, y: 1768, plane: 1 }, OUTSIDE = { x: 1038, y: 1755, plane: 1 };
const BONES = 55243, INK = 55244, CANDLE = 55245, QUEST = 53549, ASK = 53838, XP = "necromancy";
const ELEMENTAL = 7665, COMMUNE = 7671, LIGHT = 7689, LESSER = 7653;
const GLYPHS = [30501, 30502, 30503], LIGHTS = [30512, 30513, 30514, 30515], SITE = 1171, CHOOSE = 1224, PEDESTAL = 53898;

afterEach(() => { rituals.rules = () => undefined; });
async function begin(names: string[] = ["Ann"]) {
  const game = await playWorld({ start: HALL, load: [OUTSIDE] }), events: RitualEvent[] = [];
  rituals.rules = () => ({ recipes: [MAKESHIFT], on: (event) => events.push(event) });
  const all = [];
  for (const name of names) {
    const me = await game.enter(name), { player } = me;
    player.vars.setBit(QUEST, 50); player.vars.setBit(ASK, 1);
    all.push({ ...me, site: siteOf(player), give: (...items: [number, number][]) => { for (const [item, amount] of items) assert.equal(player.backpack.add(item, amount), amount); }, xp: () => player.skills.xpIn(XP) * 10 });
    me.news();
  }
  return { ...game, all, me: all[0], events };
}
type Game = Awaited<ReturnType<typeof begin>>;
/** Runs something of the site as a click would, and gives what came of it. */
async function does<T>({ tick }: Game, { player }: Game["me"], what: () => Promise<T> | T, ticks = 8): Promise<T | undefined> {
  let got: T | undefined;
  player.start(async () => { got = await what(); });
  await tick(ticks);
  return got;
}
/** The whole site ready for the makeshift communion, with exactly what it takes. */
async function prepare(game: Game, me = game.me) {
  me.give([BONES, 1], [INK, 3 * 3 + 2], [CANDLE, 4]);
  assert.equal(await does(game, me, () => me.site.choose(MAKESHIFT)), true);
  for (const spot of [...GLYPHS, ...LIGHTS]) assert.equal(await does(game, me, () => me.site.clear(spot)), true, `${spot}`);
  for (const spot of LIGHTS) assert.equal(await does(game, me, () => me.site.place(spot, LIGHT)), true, `${spot}`);
  for (const [i, spot] of GLYPHS.entries()) assert.equal(await does(game, me, () => me.site.place(spot, i ? COMMUNE : ELEMENTAL)), true, `${spot}`);
}

test("the cache has the rituals and components", options, () => {
  const { rituals: all, components } = ritualData(gameData(path.resolve(import.meta.dirname, "../../../.local/cache"))), one = all.find((r) => r.row === MAKESHIFT)!;
  assert.deepEqual([one.name, one.level, one.steps, one.xp, one.wear, one.focus, one.glyphs], ["Makeshift communion", 1, 20, 1000, 1, [{ item: BONES, amount: 1, state: 1 }], [{ npc: 30434, amount: 1 }, { npc: 30446, amount: 2 }]]);
  assert.equal(one.words.length, 13);
  assert.deepEqual(components.filter((c) => [ELEMENTAL, COMMUNE, LIGHT].includes(c.row)).map((c) => [c.row, c.glyph, c.npc, c.state, c.spentState, c.item]), [[ELEMENTAL, true, 30434, 10, 11, 55638], [COMMUNE, true, 30446, 22, 23, 55644], [LIGHT, false, 30482, 58, 59, 55662]]);
  const states = all.flatMap((r) => r.focus.map((f) => f.state));
  assert.equal(new Set(states).size, states.length, "what lies on the pedestal says which ritual it is");
  for (const c of components) assert.ok(c.name && c.npc > 0 && c.item > 0, `${c.row}`);
});

test("a whole site gives 34 experience and the ritual 100, spread as recorded", options, async () => {
  const game = await begin(), { me, tick, events } = game, { player, site } = me;
  await prepare(game);
  assert.equal(me.xp(), 340);
  assert.deepEqual([BONES, INK, CANDLE].map(me.count), [0, 0, 0]);
  assert.deepEqual([...GLYPHS, ...LIGHTS].map((n) => site.spot(n).left), Array(7).fill(6));
  assert.equal(site.missing(), undefined);
  assert.deepEqual(events.map((e) => e.kind), ["chosen", ...Array(7).fill("cleared"), ...Array(7).fill("placed")]);
  let done = "";
  me.news(); player.start(async () => { done = await site.perform(); });
  await tick(0); const at: Record<number, number> = {};
  for (let t = 1; t <= 41; t++) { await tick(); at[t] = me.xp() - 340; }
  assert.deepEqual([at[1], at[2], at[3], at[4], at[40], at[41]], [0, 5, 5, 10, 100, 1000]);
  const news = me.news();
  assert.deepEqual(of(news, "say").length, 4, "words of power");
  assert.equal(of(news, "animate").at(-1)?.animation, -1, "they stop chanting");
  assert.deepEqual([done, events.at(-1)], ["done", { kind: "performed", recipe: MAKESHIFT }]);
  assert.deepEqual([...GLYPHS, ...LIGHTS].map((n) => site.spot(n).left), Array(7).fill(5));
  assert.deepEqual([site.ritual, player.vars.bit(53856), player.vars.get(11131)], [undefined, 0, -1]);
  await tick(5);
  assert.equal(me.xp(), 1340);
});

test("a component lasts six rituals, is used up then, and is repaired for what it took", options, async () => {
  const game = await begin(), { me } = game, { site } = me;
  await prepare(game);
  for (let i = 0; i < 6; i++) { if (i) { me.give([BONES, 1]); await does(game, me, () => site.choose(MAKESHIFT)); } assert.equal(await does(game, me, () => site.perform(), 43), "done", `${i}`); }
  assert.ok([...GLYPHS, ...LIGHTS].every((n) => site.spot(n).spent));
  me.give([BONES, 1]); await does(game, me, () => site.choose(MAKESHIFT));
  const xp = me.xp();
  assert.equal(await does(game, me, () => site.perform(), 43), "stopped", "used up");
  assert.equal(me.xp(), xp);
  me.give([INK, 2]);
  assert.equal(await does(game, me, () => site.repair(30501)), false, "too little ink");
  me.give([INK, 1]);
  assert.equal(await does(game, me, () => site.repair(30501)), true);
  assert.deepEqual([me.xp() - xp, me.count(INK), site.spot(30501).left, site.spot(30501).state], [100, 0, 6, 10]);
  assert.equal(await does(game, me, () => site.repair(30501)), false, "needs none");
});

test("who leaves while making something loses nothing, and who leaves a ritual loses it once", options, async () => {
  const game = await begin(), { me, tick, events } = game, { player, site } = me;
  me.give([CANDLE, 1]);
  await does(game, me, () => site.clear(30512));
  player.start(() => site.place(30512, LIGHT)); await tick(2);
  await me.send({ type: "walk", x: 1038, y: 1767, run: false } as never, 5);
  assert.deepEqual([me.count(CANDLE), site.spot(30512).state, me.xp(), player.screen.isOpen(1251)], [1, 2, 0, false]);
  player.backpack.remove(CANDLE, 1); player.vars.setBit(player.world.data.npc(30512)!.morph!.varbit, 1);
  await prepare(game);
  for (const away of ["walk", "teleport"] as const) {
    if (away === "teleport") { me.give([BONES, 1]); await does(game, me, () => site.choose(MAKESHIFT)); }
    const before = site.spot(30501).left, xp = me.xp();
    player.start(() => site.perform()); await tick(10);
    const channelled = me.xp() - xp;
    if (away === "walk") await me.send({ type: "walk", x: 1038, y: 1767, run: false } as never, 1); else { player.interrupt(); await me.go(OUTSIDE); }
    await tick(45);
    assert.deepEqual([site.spot(30501).left, player.vars.bit(PEDESTAL), player.vars.bit(53856), me.count(BONES), me.xp() - xp], [before - 1, 0, 0, 0, channelled], away);
    assert.ok(channelled > 0 && channelled < 100);
    assert.deepEqual(events.at(-1), { kind: "stopped", recipe: MAKESHIFT });
  }
  // and who leaves the game in the middle: it is saved as it is for who walked off
  me.give([BONES, 1]); await me.go(HALL); await does(game, me, () => site.choose(MAKESHIFT));
  const left = site.spot(30501).left;
  player.start(() => site.perform()); await tick(10);
  await game.leave(me.session);
  const again = await game.enter("Ann"), there = siteOf(again.player);
  assert.deepEqual([there.spot(30501).left, there.ritual, there.performing, again.count(BONES)], [left - 1, undefined, false, 0]);
});

test("two players have their own sites, and work on them at once", options, async () => {
  const game = await begin(["Ann", "Bob"]), [ann, bob] = game.all;
  await prepare(game, ann);
  assert.ok(bob.site.spots.every((s) => !s.component) && !bob.site.ritual);
  await prepare(game, bob);
  bob.news();
  ann.player.start(() => ann.site.perform()); await game.tick(6);
  assert.deepEqual([ann.site.performing, bob.site.performing], [true, false]);
  assert.deepEqual(of(bob.news(), "map_graphic"), [], "what glows is for oneself");
  bob.player.start(() => bob.site.perform()); await game.tick(50);
  assert.deepEqual([ann.xp(), bob.xp()], [1340, 1340]);
});

test("what can't be done is refused, and costs nothing", options, async () => {
  const game = await begin(), { me, events } = game, { player, site } = me;
  const no = async (what: () => Promise<unknown> | unknown, why: RegExp, gives: unknown = false) => {
    const had = [BONES, INK, CANDLE].map(me.count), xp = me.xp(), told = events.length; me.news();
    assert.equal(await does(game, me, what), gives, `${why}`);
    assert.match(of(me.news(), "message").map((m) => m.text).join("\n"), why);
    assert.deepEqual([[BONES, INK, CANDLE].map(me.count), me.xp(), events.length], [had, xp, told], `${why}`);
  };
  await no(() => site.place(30501, COMMUNE), /cleared first/);
  await no(() => site.clear(30506), /no dust here that you could clear/); // of a level that is not there yet
  await no(() => site.perform(), /Nothing lies on the pedestal/, "stopped");
  await no(() => site.choose(MAKESHIFT), /You need 1 x/);
  await does(game, me, () => site.clear(30501));
  await no(() => site.clear(30501), /no dust/);
  await no(() => site.place(30501, LIGHT), /doesn't belong/);
  me.give([INK, 3]);
  await no(() => site.place(30501, COMMUNE), /You (need|don't)/);
  await no(() => site.place(30501, 7666), /can't make that here yet/);
  me.give([INK, 5], [BONES, 2]);
  assert.equal(await does(game, me, () => site.place(30501, COMMUNE)), true);
  await no(() => site.place(30501, COMMUNE), /something on this spot/);
  await no(() => site.repair(30501), /needs no repair/);
  await no(() => site.repair(30512), /nothing here to repair/);
  await no(() => site.choose(LESSER), /Necromancy level of \d+/);
  assert.equal(await does(game, me, () => site.choose(MAKESHIFT)), true);
  await no(() => site.choose(MAKESHIFT), /already/);
  await no(() => site.perform(), /still needs/, "stopped");
  // the quest can say no itself, with words of its own or without
  rituals.rules = () => ({ recipes: [MAKESHIFT], refuses: (e) => (e.kind === "cleared" ? "Not now." : true) });
  await no(() => site.clear(30502), /Not now/);
  await no(() => site.perform(), /^$/, "stopped");
  // who is in no quest that needs it, and has not done it
  rituals.rules = () => undefined;
  await no(() => site.clear(30502), /don't know what to do/);
  player.vars.setBit(QUEST, 127);
  assert.equal(await does(game, me, () => site.clear(30502)), true);
  await no(() => site.place(30502, COMMUNE), /can't make that here yet/);
});

test("a free site asks for nothing", options, async () => {
  const game = await begin(), { me } = game, { site } = me;
  rituals.rules = () => ({ recipes: [MAKESHIFT], free: true });
  assert.equal(await does(game, me, () => site.choose(MAKESHIFT)), true);
  await does(game, me, () => site.clear(30501));
  assert.equal(await does(game, me, () => site.place(30501, ELEMENTAL)), true);
  assert.equal(await does(game, me, () => site.choose(null)), true);
  assert.equal(me.count(BONES), 0);
});

test("its windows come in the room and go with it, for who has done the quest", options, async () => {
  const game = await begin(), { me } = game, { player, site } = me, { screen } = player;
  await me.go(OUTSIDE); await me.go(HALL);
  assert.equal(screen.isOpen(SITE), false);
  player.vars.setBit(QUEST, 127);
  await me.go(OUTSIDE); await me.go(HALL);
  assert.ok([SITE, 1661, 1223, 1225].every((w) => screen.isOpen(w)));
  site.open(); // again, from where it is
  assert.ok(screen.isOpen(SITE));
  await me.go(OUTSIDE);
  assert.ok([SITE, 1661, 1223, 1225].every((w) => !screen.isOpen(w)));
});

test("by clicks: choosing in the window, clearing and drawing, and Start ritual", options, async () => {
  const game = await begin(), { me, tick, world } = game, { player, site } = me;
  site.open();
  me.give([BONES, 1], [INK, 4]);
  await me.loc(127375, "Place focus");
  assert.ok(player.screen.isOpen(CHOOSE));
  await me.click("1224:34", 50);
  await me.click("1224:34", 1);
  assert.equal(player.vars.get(11181), 1);
  await me.click("1224:44");
  assert.deepEqual([player.screen.isOpen(CHOOSE), site.ritual?.row, me.count(BONES)], [false, MAKESHIFT, 0]);
  await me.npc(30502, "Clear"); await tick(3);
  assert.equal(site.spot(30502).state, 2);
  await me.npc(30502, "Draw glyph"); await tick(1);
  assert.ok(player.screen.isOpen(1370));
  await me.send({ type: "resume", component: (1370 << 16) | 31, child: 0xffff }, 6);
  assert.deepEqual([site.spot(30502).component?.row, me.count(INK), me.xp()], [COMMUNE, 0, 100]);
  // repairing asks first, and No costs nothing
  player.vars.setBit(ASK, 0); player.vars.setBit(53921, 0); player.vars.setBit(world.data.npc(30502)!.morph!.varbit, 23); me.give([INK, 4]);
  for (const [button, left] of [["847:13", 4], ["847:22", 0]] as const) {
    await me.npc(30502, "Repair"); assert.ok(player.screen.isOpen(847));
    await me.click(button); await tick(6);
    assert.deepEqual([me.count(INK), site.spot(30502).left, player.screen.isOpen(847)], [left, left ? 0 : 6, false]);
  }
  await me.loc(127314, "Start ritual"); await tick(3);
  assert.deepEqual([player.x, player.y, site.performing], [1038, 1770, false]);
});

test("everyone's spots are there", options, async () => {
  const { me } = await begin();
  for (const spot of SPOTS) assert.ok(me.player.world.npcs.nearest(spot, me.player), `${spot}`);
});
