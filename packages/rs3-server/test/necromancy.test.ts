// "Necromancy!" from the portal to the window at its end, with nothing but packets (skipped without the local mirror).
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { NO_CHILD, type GamePacket } from "../../rs3-protocol/src/index.ts";
import { component } from "../src/components.ts";
import { rituals, siteOf } from "../src/rituals.ts";
import { hasTalent, pointsOf } from "../src/talents.ts";
import { of, options } from "./island.ts";
import { CHOICE, NEXT, playWorld, type Me } from "./playWorld.ts";

const PORTAL = { x: 3104, y: 3311, plane: 0 }, OFFICE = { x: 414, y: 674, plane: 0 }, SITE = { x: 1038, y: 1770, plane: 1 }, EAST = { x: 1120, y: 1729, plane: 1 };
const LOC = 127139, STAGE = 53549, RITUAL = 53550, WELL = 53551, SEEN = 53554, DONE = 70, ACTIVE = 3260, KEY = 332, LODESTONE = { x: 3233, y: 3221, plane: 0 };
const BONES = 55243, INK = 55244, CANDLE = 55245, GUARD = 55502, LANTERN = 55503, ECTOPLASM = 55336, JUNK = 1944;
const DUSTY = [30502, 30503, 30504, 30505, 30514], GLYPHS = [30502, 30503, 30504, 30505], LIGHTS = [30512, 30513, 30514, 30515], TROLLS = [30260, 30261];
/** The stages in the order the recording has them. */
const STAGES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70];

afterEach(() => { rituals.rules = () => undefined; });
const begin = () => playWorld({ start: PORTAL, load: [OFFICE, SITE, EAST, { x: 1090, y: 1768, plane: 1 }, LODESTONE] });
type Game = Awaited<ReturnType<typeof begin>>;
const bit = (me: Me, id: number) => me.player.vars.bit(id);
const at = (me: Me) => [bit(me, STAGE), bit(me, STAGE) === 50 ? bit(me, RITUAL) : bit(me, STAGE) === 60 ? bit(me, WELL) : 0].join(".");

/** One click of a player who does what they are told. */
async function act(game: Game, me: Me) {
  const { player } = me, { screen } = player, box = Object.keys(NEXT).map(Number).find((group) => screen.isOpen(group)), site = siteOf(player), wait = () => game.tick();
  if (box !== undefined) return me.send({ type: "resume", component: component(NEXT[box]), child: NO_CHILD });
  assert.ok(!screen.isOpen(CHOICE), "no choices in this quest");
  if (screen.isOpen(1500)) return me.click("1500:410");
  if (player.locked && screen.isOpen(955)) return me.click("955:17");
  if (player.locked || player.scripts.running || player.enemy) return wait();
  if (!player.instance) return void (await me.loc(LOC, "Enter"));
  if (screen.isOpen(1222)) { // the well
    await me.click("1222:27", 1);
    if (bit(me, WELL) >= 5) { await me.click("1222:54"); await me.click("1222:74"); await me.click("1222:29"); }
    return wait();
  }
  if (bit(me, STAGE) === 50) {
    const free = (spots: number[]) => spots.find((s) => !site.spot(s).component)!, make = async (npc: number, option: string) => { await me.npc(npc, option); await me.send({ type: "resume", component: (1370 << 16) | 31, child: 0xffff }, 6); };
    if (bit(me, RITUAL) === 1) return me.npc(DUSTY.find((s) => site.spot(s).state < 2)!, "Clear");
    if (bit(me, RITUAL) === 4 && me.count(BONES)) { await me.loc(127375, "Place focus"); if (screen.isOpen(1224)) await me.click("1224:44"); return; }
    if (bit(me, RITUAL) === 5 && me.count(CANDLE)) return make(free(LIGHTS), "Place light source");
    if (bit(me, RITUAL) === 7 && me.count(INK)) return make(free(GLYPHS), "Draw glyph");
    if (bit(me, RITUAL) === 8 && me.count(INK)) { await me.npc(30501, "Repair"); if (screen.isOpen(847)) { await me.click("847:22"); await game.tick(6); } return; }
    if (bit(me, RITUAL) === 10 && !site.performing) return void (await me.loc(127224, "Start ritual"));
    return me.npc(30258, "Talk to");
  }
  if ([0, 1, 5].includes(bit(me, WELL))) return void (await me.loc(127273, "Manage", player.instance.at({ x: 1038, y: 1788, plane: 1 })));
  if (bit(me, WELL) === 4) {
    if (me.count(GUARD)) return me.item(GUARD, "Wield");
    const troll = TROLLS.find((t) => game.world.npcs.nearest(t, player));
    return troll ? me.npc(troll, "Attack") : wait();
  }
  return me.npc(30257, "Talk to");
}
/** Plays on until it says so; gives every stage and step with its tick. */
async function play(game: Game, me: Me, until: (me: Me) => boolean, most = 4000) {
  const seen: [string, number][] = [[at(me), game.world.now]];
  for (let i = 0; i < most; i++) {
    if (until(me)) return seen;
    await act(game, me);
    if (seen.at(-1)![0] !== at(me)) seen.push([at(me), game.world.now]);
  }
  throw new Error(`stands still at ${at(me)}: ${JSON.stringify(seen.slice(-3))} ${me.heard().slice(-300)}`);
}
/** Which arrows there are, from now on. */
const arrows = new WeakMap<object, Set<number>>();
function watch(me: Me): Me {
  const { player } = me, hint = player.hint.bind(player), there = new Set<number>();
  arrows.set(player, there);
  player.hint = (slot, at, o) => { if (at) there.add(slot); else there.delete(slot); hint(slot, at, o); };
  return me;
}
const isOver = (me: Me) => me.player.screen.isOpen(1244);
/** Nothing of the quest is left on the screen or around the player. */
function tidy(me: Me) {
  const { player } = me, { screen } = player;
  assert.deepEqual([89, 955, 1171, 1661, 1222, 1224, 1197].filter((w) => screen.isOpen(w)), [], "no window is left");
  assert.deepEqual([...arrows.get(player) ?? []], [], "no arrow is left");
  assert.deepEqual([player.instance, player.locked, [207, 21222, 3029].map((b) => player.vars.bit(b))], [null, false, [0, 0, 0]]);
}

test("from the portal to the window at the end", options, async () => {
  const game = await begin(), me = watch(await game.enter("Ann")), { player } = me;
  const seen = await play(game, me, isOver);
  assert.deepEqual([...new Set(seen.map(([s]) => Number(s.split(".")[0])))].filter(Boolean), STAGES);
  for (const [stage, steps] of [[50, 12], [60, 7]]) assert.deepEqual(seen.filter(([s]) => s.startsWith(`${stage}.`)).map(([s]) => Number(s.split(".")[1])).filter((s) => s !== 0 && s < steps).length > 5, true);
  me.heard();
  assert.deepEqual([player.skills.xpIn("necromancy"), player.skills.base("necromancy")], [414, 5], "34 for making, 100 for the ritual, 80 for the trolls, 200 in the end");
  assert.deepEqual([me.count(ECTOPLASM), player.worn.has(GUARD), me.count(LANTERN), [BONES, INK, CANDLE].map(me.count)], [25, true, 1, [0, 0, 0]]);
  assert.deepEqual([hasTalent(player, 7607), pointsOf(player).available, bit(me, SEEN), bit(me, ACTIVE), player.vars.get(1297)], [true, 0, 1, 0, 1]);
  assert.deepEqual([player.x, player.y, player.plane], [1038, 1760, 1]);
  await me.click("1244:23"); await game.tick(12);
  tidy(me);
  // afterwards
  assert.ok(game.world.npcs.nearest(30289, player));
  await me.npc(30289, "Talk to"); await me.talk("Talk about 'Necromancy!'.", "How does a ritual go?");
  await me.go({ x: 1023, y: 1762, plane: 1 }); await me.loc(127269, "Enter");
  assert.deepEqual([player.x, player.y], [3104, 3311]);
  await me.loc(LOC, "Enter"); assert.deepEqual([player.x, player.y], [1038, 1760]);
});

test("nobody waits for a place that their camera does not look at", options, async () => {
  const game = await begin(), me = await game.enter("Ann"), { player, session } = me, { world } = game;
  // like the real client, this one loads what the camera looks at, so it is nowhere while that is elsewhere
  let eye: { x: number; y: number } | null = null, put: GamePacket | null = null;
  const receive = world.receive.bind(world), send = player.send.bind(player);
  const answer = () => { const at = put as { x: number; y: number } | null; if (at && (!eye || Math.hypot(eye.x - at.x, eye.y - at.y) < 64)) { receive(session, put!); put = null; } };
  world.receive = (from, packet) => { if (packet.type !== "arrived") return receive(from, packet); put = packet; answer(); };
  player.send = (packet) => {
    send(packet);
    if (packet.type === "cutscene_camera") { const { x, y } = packet.target.to; eye = { x: x / 512, y: y / 512 }; answer(); } else if (packet.type === "camera_return") { eye = null; answer(); }
  };
  let since = 0, longest = 0;
  await play(game, me, (m) => { if (!player.loading) since = world.now; longest = Math.max(longest, world.now - since); return isOver(m); });
  assert.ok(longest < 10, `${longest} ticks`);
});

test("who leaves the game at any point goes on from there", options, async () => {
  const game = await begin();
  let me = await game.enter("Ann");
  const left = new Set<string>();
  // not before it has begun, and once at each stage and step
  await play(game, me, (m) => bit(m, STAGE) > 0);
  for (let i = 0; i < 60 && !bit(me, SEEN); i++) {
    const now = at(me);
    left.add(now);
    await game.leave(me.session); me = await game.enter("Ann");
    tidy(me);
    assert.equal(at(me), now);
    assert.ok(bit(me, STAGE) === DONE || (Math.abs(me.player.x - PORTAL.x) < 3 && Math.abs(me.player.y - PORTAL.y) < 3), now);
    if (bit(me, STAGE) === DONE) { game.world.receive(me.session, { type: "ready" } as never); await game.tick(3); }
    await play(game, me, (m) => at(m) !== now || isOver(m));
  }
  assert.ok([5, 10, 15, 20, 25, 30, 35, 40, 45, 55].every((s) => left.has(`${s}.0`)), [...left].join(" "));
  assert.equal(me.player.skills.xpIn("necromancy"), 414);
  assert.deepEqual([me.count(ECTOPLASM), me.count(LANTERN), me.count(BONES) + me.count(INK) + me.count(CANDLE)], [25, 1, 0]);
});

test("another click in the middle of what is said loses nothing", options, async () => {
  const game = await begin(), me = watch(await game.enter("Ann")), { player } = me;
  await play(game, me, (m) => bit(m, STAGE) === 50);
  let walked = 0;
  for (let i = 0; i < 3000 && bit(me, STAGE) < 65; i++) {
    if (i % 37 === 36 && !player.locked && player.instance && !siteOf(player).performing) { const to = player.instance.at({ x: 1038 + (i % 3), y: 1772 }); await me.send({ type: "walk", x: to.x, y: to.y, run: false } as never, 2); walked++; }
    await act(game, me);
  }
  assert.ok(walked > 4 && bit(me, STAGE) >= 65, `${walked} ${at(me)}`);
  await play(game, me, isOver);
  assert.equal(player.skills.xpIn("necromancy"), 414);
});

test("who runs at a troll stops 6 tiles off its near side, two ticks after the click, as recorded from T1877 to T1879, and strikes from there", options, async () => {
  const game = await begin(), me = watch(await game.enter("Ann")), { player } = me;
  await play(game, me, (m) => bit(m, WELL) === 4 && !m.player.locked && !m.player.scripts.running && !m.count(GUARD));
  player.interrupt(); player.run = true;
  await me.go(player.instance!.at({ x: 1038, y: 1782, plane: 1 }));
  const troll = game.world.npcs.nearest(TROLLS[0], player)!, option = game.world.shownNpc(player, troll)!.config.options.indexOf("Attack"), seen: [far: number, struck: boolean][] = [], far = () => player.y - (troll.y + troll.size - 1);
  assert.deepEqual([troll.size, far()], [2, 12]);
  game.world.receive(me.session, { type: "use_npc", index: troll.who.index, option });
  for (let i = 0; i < 4; i++) { await game.tick(); seen.push([far(), me.news().some((p) => p.type === "animate" && !p.who.npc)]); }
  assert.deepEqual(seen, [[10, false], [8, false], [6, false], [6, true]], "the recorded blow came in the third of these ticks: docs/mechanics/combat.md, what is uncertain");
});

test("whoever falls to a troll is at the well again, and each troll counts once", options, async () => {
  const game = await begin(), me = watch(await game.enter("Ann")), { player, player: { vars } } = me;
  await play(game, me, (m) => bit(m, WELL) === 4 && !m.player.locked);
  const fall = async () => { game.world.combat.harm(player, 100000); await game.tick(12); };
  player.backpack.add(JUNK);
  const { copy } = player.instance!;
  await fall();
  assert.deepEqual([player.instance?.copy, player.instance!.home(player).x, player.y, me.count(JUNK)], [copy, 1038, 1782, 1]);
  assert.equal(TROLLS.filter((t) => game.world.npcs.nearest(t, player)).length, 2);
  await play(game, me, () => vars.bit(53552) + vars.bit(53553) === 1);
  const xp = player.skills.xpIn("necromancy");
  await fall();
  assert.equal(TROLLS.filter((t) => game.world.npcs.nearest(t, player)).length, 1);
  await play(game, me, (m) => bit(m, WELL) > 4);
  assert.deepEqual([player.skills.xpIn("necromancy") - xp, pointsOf(player).available], [40, 1]);
  assert.ok(player.instance, "still there");
});

test("with a full backpack everything comes once there is room, and the reward goes to the bank", options, async () => {
  const game = await begin(), me = watch(await game.enter("Ann")), { player, player: { backpack } } = me;
  await play(game, me, (m) => bit(m, RITUAL) === 2);
  const fill = () => { while (backpack.free) backpack.add(JUNK); };
  const waits = async (item: number, step: () => number) => {
    fill();
    const before = step();
    for (let i = 0; i < 60; i++) await act(game, me);
    assert.equal(step(), before); assert.equal(me.count(item), 0);
    assert.match(me.heard(), /backpack is too full/);
    backpack.remove(JUNK, 9);
  };
  await play(game, me, (m) => bit(m, RITUAL) === 4 || m.player.screen.isOpen(1191)); fill();
  await play(game, me, (m) => bit(m, RITUAL) === 4); await waits(BONES, () => bit(me, RITUAL));
  await play(game, me, (m) => bit(m, RITUAL) === 5); fill(); await waits(CANDLE, () => bit(me, RITUAL));
  await play(game, me, (m) => bit(m, WELL) === 2); fill(); await waits(GUARD, () => bit(me, WELL));
  await play(game, me, (m) => bit(m, STAGE) === 65); fill();
  await play(game, me, isOver);
  assert.equal(player.bank.count(ECTOPLASM), 25);
});

test("the site does only what it is time for", options, async () => {
  const game = await begin(), me = watch(await game.enter("Ann")), { player } = me, site = siteOf(player);
  await play(game, me, (m) => bit(m, RITUAL) === 1 && !m.player.scripts.running);
  await me.loc(127375, "Place focus"); assert.ok(!player.screen.isOpen(1224));
  assert.match(me.heard(), /leave that alone/); await me.talk();
  await me.npc(30501, "Repair"); assert.match(me.heard(), /leave that alone/); await me.talk();
  assert.equal(site.isOpen, false);
  // a ritual that is broken off takes the focus, and Malignius has another; its experience comes once
  await play(game, me, () => site.performing);
  await game.tick(10);
  const xp = player.skills.xpIn("necromancy");
  for (let i = 1; i <= 6; i++) {
    const to = player.instance!.at({ x: 1038, y: 1772 });
    await me.send({ type: "walk", x: to.x, y: to.y, run: false } as never, 4);
    assert.deepEqual([site.performing, site.ritual, bit(me, RITUAL)], [false, undefined, 10]);
    if (i === 6) assert.ok(site.spots.every((s) => !s.component || s.spent));
    await (i < 6 ? again(game, me) : undefined);
  }
  await again(game, me);
  assert.ok(player.skills.xpIn("necromancy") <= xp + 0.5, `${xp} to ${player.skills.xpIn("necromancy")}`);
  await play(game, me, isOver);
  assert.equal(player.skills.xpIn("necromancy"), 414);
});
/** Makes what a broken ritual has used up once more, as Malignius hands it out, until the next one goes on. */
async function again(game: Game, me: Me) {
  const { player } = me, site = siteOf(player);
  await me.npc(30258, "Talk to"); await me.talk();
  for (const s of site.spots.filter((s) => s.spent)) { await me.npc(s.npc, "Repair"); if (player.screen.isOpen(847)) { await me.click("847:22"); await game.tick(6); } }
  await me.loc(127375, "Place focus"); await me.click("1224:44"); await game.tick(2);
  await me.loc(127224, "Start ritual"); await game.tick(3);
  assert.ok(site.performing, me.heard());
}

test("each has a copy of their own, a fourth waits, and a lodestone leaves nothing behind", options, async () => {
  const game = await begin(), all: Me[] = [];
  for (const name of ["Ann", "Ben", "Cat", "Dan"]) all.push(watch(await game.enter(name)));
  const [ann, ben, cat, dan] = all;
  for (const me of [ann, ben, cat]) await play(game, me, (m) => bit(m, STAGE) === 50 && bit(m, RITUAL) === 1 && !m.player.scripts.running);
  assert.equal(new Set([ann, ben, cat].map((m) => m.player.instance!.copy)).size, 3);
  await play(game, ann, (m) => bit(m, RITUAL) === 4);
  assert.equal(bit(ben, RITUAL), 1);
  await dan.loc(LOC, "Enter"); await dan.talk();
  assert.match(dan.heard(), /lets nobody through/); assert.equal(bit(dan, STAGE), 0);
  await ann.go(LODESTONE); await game.tick(3);
  tidy(ann);
  await dan.loc(LOC, "Enter"); await play(game, dan, (m) => bit(m, STAGE) === 15);
  assert.equal(bit(ann, ACTIVE), KEY);
});

test("the sword's blow is a mark only, and in the office who was hurt gets well", options, async () => {
  const game = await begin(), me = await game.enter("Ann"), { player } = me, most = player.maxLifePoints, hurt = Math.floor(most / 3);
  player.setLifePoints(hurt);
  const least = async (until: (me: Me) => boolean) => { let low = most; await play(game, me, (m) => { low = Math.min(low, m.player.lifePoints); return until(m); }); return low; };
  me.news();
  assert.ok((await least((m) => bit(m, STAGE) === 15)) >= hurt);
  assert.ok(of(me.news(), "hit").some((h) => h.mark === 419 && h.amount >= hurt));
  assert.ok((await least((m) => bit(m, STAGE) === 20)) >= hurt);
  assert.equal(player.lifePoints, most);
});

test("arrows, the player's camera and who speaks from afar are as recorded", options, async () => {
  const game = await begin(), me = await game.enter("Ann"), { player } = me, hints = () => of(me.news(), "hint").filter((h) => h.tile.length || h.npc.length), views: number[] = [], send = player.send.bind(player);
  player.send = (packet) => { if (packet.type === "camera" && !packet.reset) views.push(packet.yaw); send(packet); };
  await play(game, me, (m) => bit(m, RITUAL) === 1 && !m.player.scripts.running);
  const sites = hints();
  assert.equal(sites.length, DUSTY.length);
  assert.ok(sites.every((h) => h.graphic === 92026 && h.height === 60));
  // T1400: he is heard in the tick after the last dust, while the player comes nearer; T1423: and from where they stand
  await play(game, me, (m) => bit(m, RITUAL) === 2);
  await game.tick(2);
  assert.ok(player.screen.isOpen(1184));
  const { x, y } = player.instance!.at({ x: 1038, y: 1775 });
  await me.send({ type: "walk", x, y, run: false } as never, 6);
  await me.npc(30258, "Talk to");
  assert.deepEqual([player.x, player.y, player.screen.isOpen(1184)], [x, y, true]);
  await play(game, me, (m) => bit(m, WELL) === 4 && !m.player.locked);
  assert.ok(hints().filter((h) => h.npc.length).slice(-2).every((h) => h.graphic === 92026 && h.height === 0));
  assert.deepEqual(views.map((yaw) => (8192 - yaw) & 16383), [1024, 9216, 1], "T1347, T1768, T1864");
  player.backpack.add(1944); // the backpack is not what it is about
  me.news(); await me.item(GUARD, "Wield");
  assert.ok(of(me.news(), "sound").some((s) => s.id === 7208));
});

test("the last window comes once, at the end of the tour, whatever the client says, and its first text as long after the reward as recorded", options, async () => {
  const game = await begin(), me = await game.enter("Ann"), { screen } = me.player, { world } = game;
  let level = 0, box = 0;
  const open = screen.open.bind(screen);
  let ends = 0;
  screen.open = (place, group, modal) => { if (group === 1216) level = world.now; if (group === 955 && bit(me, STAGE) === DONE) box ||= world.now; if (group === 1244) ends++; open(place, group, modal); };
  await play(game, me, (m) => bit(m, STAGE) === DONE);
  for (let i = 0; i < 12; i++) { await me.send({ type: "ready" } as never); assert.equal(ends, 0); }
  me.news();
  await play(game, me, isOver);
  assert.deepEqual([ends, box - level], [1, 11], "T2170, T2181");
  const ages = of(me.news(), "if_hide").filter((p) => [21, 22].includes(p.component & 0xffff) && p.component >>> 16 === 1244).map((p) => p.hidden);
  assert.deepEqual(ages.slice(-2), [true, false], "the Sixth Age");
  await me.send({ type: "ready" } as never, 3);
  assert.equal(ends, 1);
});
