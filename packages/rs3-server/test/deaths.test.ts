// What comes after a player's death, as recorded from D154 to D230, and that nothing anybody had is lost on the way (skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_CHILD } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "../src/actor.ts";
import { component } from "../src/components.ts";
import type { Item } from "../src/container.ts";
import type { Player } from "../src/player.ts";
import { seeded } from "./hostile.ts";
import { of, options } from "./island.ts";
import { START } from "../src/content/creation.ts";
import { fade } from "../src/content/cutscene.ts";
import { AFTER_TUTORIAL, inMine } from "../src/content/tutorial/progress.ts";
import { playWorld, type Me } from "./playWorld.ts";

const FIELD: Tile = { x: 3232, y: 3230, plane: 0 }, OFFICE: Tile = { x: 414, y: 651, plane: 0 }, LUMBRIDGE: Tile = { x: 3221, y: 3219, plane: 0 };
const FIRST_DEATH = 27301, DEATH = 27299, GRAVE = 6565, HOURGLASS = 96782, MET = 1682, COINS = 995;
const at = ({ x, y, plane }: Tile) => ({ x, y, plane });
const opened = async () => playWorld({ start: FIELD, load: [OFFICE, LUMBRIDGE] });
const die = (player: Player) => player.world.combat.harm(player, 1e6);
const containers = (player: Player) => [player.backpack, player.worn, player.bank, player.coinPouch, player.metalBank, player.held, player.overflow];
/** How many there are of everything, wherever it is. */
function belongings(player: Player) {
  const all = new Map<number, number>(), { data } = player.world, plain = (id: number) => { const item = data.item(id)!; return item.noteTemplate >= 0 ? item.note : id; };
  for (const item of containers(player).flatMap((c) => c.items as Item[])) all.set(plain(item.id), (all.get(plain(item.id)) ?? 0) + item.amount);
  return Object.fromEntries([...all].sort(([a], [b]) => a - b));
}
const WHIP = 4151, LOADED: [item: number, amount: number][] = [[WHIP, 1], [6570, 1], [379, 4], [453, 1], [892, 50], [20786, 1]]; // none is of the kind that nobody loses: whip, cape, lobsters, coal, arrows, pickaxe
const load = (player: Player) => { for (const [id, amount] of LOADED) player.backpack.add(id, amount); };
const leaveOffice = async (me: Me, tick: (ticks?: number) => Promise<void>) => {
  me.player.start(() => {});
  await me.loc(HOURGLASS, "Exit", OFFICE, 4);
  assert.ok(me.player.screen.isOpen(720));
  await me.send({ type: "resume", component: component("720:1"), child: NO_CHILD });
  await tick(8);
};

test("the first death: they lie for 5 ticks, wake in Death's office with all their life, talk to him, and go back to Lumbridge", options, async () => {
  const { enter, tick, world } = await opened(), me = await enter("Ann"), { player } = me;
  player.skills.drain("attack", 1); player.prayerPoints = 0;
  me.news();
  die(player);
  const fell = me.news();
  assert.deepEqual([of(fell, "animate").at(-1)?.animation, of(fell, "music").map((m) => [m.id, m.volume, m.jingle]), of(fell, "sound").at(-1)?.volume], [17991, [[27656, 160, true]], 255]);
  await tick(4);
  assert.deepEqual([at(player), player.lifePoints, player.locked], [FIELD, 0, "everything"]);
  await me.send({ type: "walk", x: FIELD.x + 1, y: FIELD.y }, 0);
  await tick();
  const woke = me.news();
  assert.deepEqual([at(player), player.lifePoints, player.locked, player.skills.level("attack"), player.prayerPoints], [OFFICE, 1000, false, 1, player.maxPrayerPoints]);
  assert.ok(of(woke, "message").some((m) => /you are dead/.test(m.text)) && of(woke, "place").length === 1);
  await tick(2);
  const settled = me.news();
  assert.deepEqual([of(settled, "music").map((m) => m.id), of(settled, "camera").map((c) => [c.pitch, c.yaw])], [[6656], [[832, 16320]]]);

  const seen = () => world.npcs.all.filter((n) => world.view(player).sees(n)).map((n) => n.type).sort((a, b) => a - b);
  assert.deepEqual(seen(), [7910, FIRST_DEATH]);
  await me.send({ type: "use_npc", index: world.npcs.nearest(FIRST_DEATH, player)!.who.index, option: 0 }, 30);
  assert.deepEqual(at(player), { x: 414, y: 674, plane: 0 }, "before his desk");
  await me.talk("Is this what comes after?", "Which way is home?", "I'll be going.");
  await tick(2);
  assert.deepEqual([player.vars.bit(MET), seen()], [1, [7910, DEATH]]);
  await me.go(OFFICE);
  await leaveOffice(me, tick);
  assert.deepEqual([at(player), player.screen.isOpen(720), player.locked], [LUMBRIDGE, false, false]);
});

test("who knows Death and loses nothing wakes in Lumbridge; the hourglass lets one stay", options, async () => {
  const { enter, tick } = await opened(), me = await enter("Ann"), { player } = me;
  player.vars.setBit(MET, 1);
  for (const [id] of LOADED.slice(0, 2)) player.backpack.add(id);
  die(player); await tick(5);
  assert.deepEqual([at(player), player.backpack.items.length, player.held.items.length], [LUMBRIDGE, 2, 0]);
  await me.go(OFFICE);
  await me.loc(HOURGLASS, "Exit", OFFICE, 4);
  await me.send({ type: "resume", component: component("720:20"), child: NO_CHILD }, 3);
  assert.deepEqual([at(player).x, player.screen.isOpen(720)], [414, false]);
});

test("in the office nobody sees or hears anybody", options, async () => {
  const { enter, tick, world } = await opened(), [ann, bob] = [await enter("Ann"), await enter("Bob")];
  assert.ok(world.view(ann.player).sees(bob.player));
  for (const { player } of [ann, bob]) world.teleport(player, OFFICE);
  await tick(2); bob.news();
  await ann.send({ type: "chat", text: "hello" });
  assert.deepEqual([world.view(ann.player).sees(bob.player), of(bob.news(), "chat").length], [false, 0]);
});

test("three stacks stay with the dead; the rest waits under a stone for nothing, for a while", options, async () => {
  const { enter, tick, world } = await opened(), me = await enter("Ann"), { player } = me;
  load(player);
  const all = belongings(player);
  die(player); await tick(5);
  assert.deepEqual(at(player), OFFICE);
  assert.deepEqual([player.backpack.items.length, player.held.items.length], [3, 6]);
  assert.ok([WHIP, 6570, 20786].every((id) => player.backpack.has(id)), "the dearest");
  assert.deepEqual(belongings(player), all);
  assert.equal(world.npcs.nearest(GRAVE, player), undefined, "not while they are in the office");
  await leaveOffice(me, tick);
  const grave = world.npcs.nearest(GRAVE, player)!;
  assert.deepEqual([at(grave), player.screen.isOpen(1483), player.vars.bit(52409)], [FIELD, true, 6]);
  assert.ok(player.vars.bit(52412) >= 170 && player.vars.bit(52412) <= 175);
  const bob = await enter("Bob");
  assert.equal(world.view(bob.player).sees(grave), false);
  await me.go({ ...FIELD, x: FIELD.x + 1 });
  await me.send({ type: "use_npc", index: grave.who.index, option: grave.config!.options.indexOf("Inspect") }, 6);
  assert.deepEqual([player.held.items.length, player.screen.isOpen(1483), world.npcs.nearest(GRAVE, player)], [0, false, undefined]);
  assert.deepEqual([belongings(player), player.backpack.items.length], [all, 9]);
});

test("a stone's time goes on while its owner is away; after it Death asks his fee, in his window", options, async (t) => {
  const { enter, leave, tick, world } = await opened();
  let me = await enter("Ann");
  load(me.player); me.player.vars.setBit(MET, 1);
  die(me.player); await tick(5); await leaveOffice(me, tick);
  const before = Date.now();
  await leave(me.session);
  t.mock.method(Date, "now", () => before + 60_000);
  me = await enter("Ann"); await tick(2);
  assert.ok(Math.abs(me.player.vars.bit(52412) - 75) <= 12 && world.npcs.nearest(GRAVE, me.player), `${me.player.vars.bit(52412)}`);
  await leave(me.session);
  t.mock.method(Date, "now", () => before + 110_000);
  me = await enter("Ann"); await tick(2);
  const { player } = me;
  assert.deepEqual([world.npcs.nearest(GRAVE, player), player.held.items.length], [undefined, 6]);

  const ask = async () => { await me.send({ type: "use_npc", index: world.npcs.nearest(DEATH, player)!.who.index, option: 3 }, 30); assert.ok(player.screen.isOpen(1626)); me.news(); await me.click("1626:47"); };
  await me.go(OFFICE); await ask();
  assert.match(of(me.news(), "if_text").find((t) => t.component === component("1626:70"))!.text, /600 coins/);
  await me.send({ type: "if_button", component: component("1626:71"), child: NO_CHILD, item: -1, option: 1 });
  assert.equal(player.held.items.length, 6, "not without coins");
  player.coinPouch.add(COINS, 1000);
  player.interrupt(); await ask();
  await me.send({ type: "resume", component: component("1626:73"), child: NO_CHILD }, 2);
  assert.deepEqual([player.held.items.length, player.coinPouch.count(COINS)], [6, 1000], "they said no");
  player.interrupt(); await ask();
  await me.send({ type: "resume", component: component("1626:72"), child: NO_CHILD }, 2);
  assert.deepEqual([player.held.items.length, player.coinPouch.count(COINS), player.backpack.items.length], [0, 400, 9]);
});

test("dying again before that moves the rest to the overflow, from which single things can be bought back or destroyed", options, async () => {
  const { enter, tick } = await opened(), me = await enter("Ann"), { player } = me;
  load(player);
  die(player); await tick(5);
  await me.go(FIELD);
  load(player);
  die(player); await tick(5);
  assert.equal(player.overflow.items.length, 6);
  const all = belongings(player);
  player.coinPouch.add(COINS, 1000);
  player.vars.setBit(MET, 1); await tick(2);
  await me.send({ type: "use_npc", index: player.world.npcs.nearest(DEATH, player)!.who.index, option: 3 }, 30);
  me.news();
  await me.click("1626:82");
  assert.ok(of(me.news(), "varps").some((p) => p.values.some(({ id, value }) => id === 5435 && !(value & (1 << 24)))), "the prices have come, though the server had not heard that they were to");
  const [first, second] = player.overflow.items;
  await me.click("1626:79", 0); await me.click("1626:88");
  await me.send({ type: "resume", component: component("1626:72"), child: NO_CHILD }, 2);
  assert.ok(!player.overflow.slots.includes(first) && player.bank.has(first.id, first.amount) && player.coinPouch.count(COINS) < 1000);
  await me.click("1626:79", 1); await me.click("1626:91");
  await me.send({ type: "resume", component: component("1626:72"), child: NO_CHILD }, 2);
  const left = belongings(player);
  assert.equal(left[second.id] ?? 0, all[second.id] - second.amount);
});

test("who leaves in any tick of a death, or whose server stops then, has died all the same and has everything", options, async () => {
  for (let ticks = 0; ticks <= 12; ticks++) for (const how of ["leaves", "server stops"]) {
    const { enter, leave, tick, world } = await opened(), me = await enter("Ann");
    load(me.player); me.player.bank.add(1511, 7);
    const all = belongings(me.player);
    die(me.player);
    await tick(ticks);
    const left = me.player;
    if (how === "leaves") { await leave(me.session); await tick(3); } else { world.saveAll(); left.session.send = () => {}; world["players"].clear(); world["views"].clear(); }
    const { player } = await enter("Ann");
    assert.notEqual(player, left);
    assert.deepEqual(belongings(player), all, `${how} after ${ticks}`);
    assert.deepEqual([at(player), player.lifePoints, player.held.items.length, player.locked], [OFFICE, 1000, 6, false], `${how} after ${ticks}`);
  }
});

test("whatever one has, however often one dies, and whenever one leaves: it is all there, once", options, async () => {
  const random = seeded(3), upTo = (n: number) => Math.floor(random() * n), { enter, leave, tick, world } = await opened(), kinds = [...LOADED.map(([id]) => id), 380, 454, 526, 1511, 1512, 1925, 24304, 1127, 561];
  let me = await enter("Ann");
  for (let round = 0; round < 60; round++) {
    const { player } = me;
    for (let i = upTo(29); i > 0; i--) player.backpack.add(kinds[upTo(kinds.length)], 1 + upTo(3));
    if (upTo(2)) player.backpack.slots.forEach((item, slot) => { if (item && !player.worn.slots[slot % 19] && upTo(3) === 0) { player.worn.set(slot % 19, item); player.backpack.set(slot, null); } });
    if (upTo(4) === 0) { const slot = player.backpack.slots.indexOf(null); if (slot >= 0) player.backpack.set(slot, { id: 47068, amount: 1, vars: [5, round] }); }
    if (upTo(3) === 0) player.bank.slots.fill({ id: 1, amount: 1 }); else player.bank.slots.forEach((item, slot) => { if (item?.id === 1) player.bank.slots[slot] = null; });
    const all = belongings(player), own = () => containers(me.player).flatMap((c) => c.items).filter((i) => i.vars).map((i) => i.vars!.join()).sort(), special = own();
    die(player);
    await tick(upTo(9));
    if (upTo(2)) { await leave(me.session); me = await enter("Ann"); } else await tick(6);
    assert.deepEqual(belongings(me.player), all, `round ${round}`);
    assert.deepEqual(own(), special);
    await me.go(FIELD);
    const grave = world.npcs.nearest(GRAVE, me.player);
    if (grave && upTo(2)) { await me.send({ type: "use_npc", index: grave.who.index, option: grave.config!.options.indexOf("Inspect") }, 4); assert.deepEqual(belongings(me.player), all); }
    for (const c of [me.player.backpack, me.player.worn]) if (upTo(3) === 0) c.clear(); // or it all ends up in the bank
  }
});

test("a quest can make a death cost nothing and say where one wakes; a save from before has nothing with Death", options, async () => {
  const heard: Tile[] = [], { enter, tick } = await playWorld({ start: FIELD, write: (game) => { game.safeDeath((p) => (p.x === FIELD.x ? { ...FIELD, x: FIELD.x + 5 } : undefined)); game.onDeath((p) => { heard.push(at(p)); }); } }), me = await enter("Ann"), { player } = me;
  load(player);
  die(player); await tick(5);
  assert.deepEqual([at(player), player.held.items.length, player.backpack.items.length, heard], [{ ...FIELD, x: FIELD.x + 5 }, 0, 9, [{ ...FIELD, x: FIELD.x + 5 }]]);
});

test("the windows of a death do nothing where they are not open", options, async () => {
  const { enter, tick } = await opened(), me = await enter("Ann"), { player } = me;
  load(player); die(player); await tick(5); await me.go(FIELD);
  player.coinPouch.add(COINS, 1e6);
  for (const button of ["1626:47", "1626:88", "1626:91", "1626:82"] as const) await me.click(button);
  for (const button of ["720:1", "1626:72"] as const) await me.send({ type: "resume", component: component(button), child: NO_CHILD });
  assert.deepEqual([player.held.items.length, player.coinPouch.count(COINS), at(player)], [6, 1e6, FIELD]);
  await me.click("1464:20", 4097);
  assert.ok(player.screen.isOpen(1626));
  await me.click("1626:47");
  assert.equal(player.held.items.length, 6, "the preview gives nothing back");
});

test("a Constitution level that comes while one lies dead, from an arrow on its way or by another's blow, gives no life: they wake all the same", options, async () => {
  for (const how of ["arrow", "friend"]) {
    const { enter, tick, world } = await opened(), me = await enter("Ann"), { player } = me, bob = (await enter("Bob")).player, goblin = world.npcs.spawn({ id: 12353, x: FIELD.x + 3, y: FIELD.y, plane: 0 });
    const arm = (who: Player) => { who.worn.set(3, { id: 841, amount: 1 }); who.worn.set(13, { id: 882, amount: 20 }); }, wound = async () => { for (let i = 0; i < 40 && goblin.lifePoints === goblin.stats.lifePoints; i++) await tick(); };
    arm(player); arm(bob);
    player.skills.addXp("constitution", 1357.9 - player.skills.xpIn("constitution"));
    assert.equal(player.skills.base("constitution"), 10);
    world.combat.start(player, goblin);
    await wound();
    if (how === "arrow") { goblin.lifePoints = 20; me.news(); while (!of(me.news(), "projectile").length) await tick(); }
    die(player);
    if (how === "friend") { goblin.lifePoints = 1; world.combat.start(bob, goblin); }
    for (let i = 0; i < 4 && !goblin.dying && !goblin.hidden; i++) await tick();
    assert.ok(player.skills.base("constitution") === 11 && player.locked === "everything", `${how}: the level comes while they lie there`);
    assert.equal(player.lifePoints, 0);
    await tick(6);
    assert.deepEqual([at(player), player.lifePoints, player.locked], [OFFICE, 1100, false], how);
  }
});

test("a death in the tutorial ends on its island, or in its mine, though the world starts in Lumbridge", options, async () => {
  const mine = { x: 3682, y: 4324, plane: 0 }, { enter, tick } = await playWorld({ start: LUMBRIDGE, load: [START, mine] }), { player } = await enter("Ann");
  player.vars.setBit(AFTER_TUTORIAL, 0);
  load(player);
  for (const [place, wakes] of [[{ ...START, x: START.x + 9 }, START], [mine, { x: 3672, y: 4327, plane: 0 }]]) {
    player.moveTo(place);
    die(player); await tick(5);
    assert.deepEqual([at(player), inMine(player), player.held.items.length, player.locked], [wakes, place === mine, 0, false]);
  }
});

test("a computer's clock that is set back stops no gravestone, neither theirs nor anybody else's", options, async (t) => {
  const { enter, tick, leave } = await opened(), ann = await enter("Ann"), { player } = ann;
  player.vars.setBit(MET, 1); load(player);
  die(player); await tick(5); await ann.go(FIELD);
  assert.ok(player.vars.bit(52412) > 0);
  await leave(ann.session);
  const now = Date.now();
  t.mock.method(Date, "now", () => now - 25 * 60_000);
  const { player: back } = await enter("Ann");
  await tick(2);
  assert.ok(back.vars.bit(52412) > 170 && back.vars.bit(52412) <= 175, `${back.vars.bit(52412)}`);
  const { player: bob, go } = await enter("Bob");
  await go(OFFICE);
  assert.equal(bob.alone, true);
});

test("what goes wrong with one gravestone is nobody else's trouble", options, async (t) => {
  const { enter, tick } = await opened(), ann = await enter("Ann"), bob = await enter("Bob");
  t.mock.method(console, "error", () => {});
  ann.player.counters.set("died at", 1);
  Object.defineProperty(ann.player.held, "items", { get() { throw new Error("broken"); } });
  await tick(2); await bob.go(OFFICE);
  assert.equal(bob.player.alone, true);
});

test("the office's music ends with it, whichever way one leaves", options, async () => {
  const { enter, tick } = await opened(), me = await enter("Ann"), { player } = me, songs = () => of(me.news(), "music").filter((m) => !m.jingle).map((m) => m.id);
  const isOfLumbridge = (song: number) => [37990, 35960, 35099, 36067].includes(song), [there, ...more] = (player.world.teleport(player, OFFICE), await tick(2), songs());
  assert.deepEqual([isOfLumbridge(there), more], [true, [6656]], "Lumbridge's, then the office's");
  player.world.combat.harm(player, 1e6); await tick(8);
  assert.deepEqual([at(player), songs()], [OFFICE, []], "it goes on");
  player.world.teleport(player, FIELD); await tick(2);
  assert.ok(songs().every(isOfLumbridge));
  player.music(5); player.vars.setBit(MET, 0);
  die(player); await tick(8);
  assert.deepEqual(songs(), [5, 6656]);
  player.world.teleport(player, FIELD); await tick(2);
  assert.deepEqual(songs().map(isOfLumbridge), [true]);
  await me.go(OFFICE); player.vars.setBit(MET, 1); die(player); await tick(5);
  await me.go(OFFICE); await leaveOffice(me, tick);
  const [silence, song, ...others] = songs().slice(-2);
  assert.deepEqual([silence, isOfLumbridge(song), others], [2167, true, []], "the hourglass leads out in silence");
});

test("a death in the black before a scene that never comes does not leave the screen black", options, async () => {
  const { enter, tick } = await opened(), { player } = await enter("Ann");
  player.vars.setBit(MET, 1);
  player.start(() => player.uninterrupted(async () => { fade(player, -7); await player.delay(2); }));
  die(player); await tick(6);
  assert.deepEqual([at(player), player.screen.isOpen(89)], [LUMBRIDGE, false]);
});
