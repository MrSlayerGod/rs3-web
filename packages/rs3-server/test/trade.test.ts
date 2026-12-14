// Trading between two players (skipped without the local mirror). Above all: no item is ever lost or there twice.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { MessageKind, type GamePacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import { openBank } from "../src/bank.ts";
import { component } from "../src/components.ts";
import { MAX_AMOUNT } from "../src/container.ts";
import { emotes } from "../src/content/emotes.ts";
import { trading } from "../src/content/trade.ts";
import type { SavedPlayer } from "../src/player.ts";
import type { World, WorldOptions } from "../src/world.ts";
import { hostile, seeded } from "./hostile.ts";
import { HERE, island, MINE, of, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const BONES = 526, NOTED_BONES = 527, LOGS = 1511, COINS = 995, FIRE_CAPE = 6570;
const TRADE_WITH = 3, MAIN = 335, CONFIRM = 334, COMPONENTS = { pack: "336:0", mine: "335:14", theirs: "335:17", accept: "335:48", decline: "335:50", confirm: "334:44", refuse: "334:49", all: "335:27" } as const;
const ALL = 4, X = 5, DECLINED = "<col=ff0000>Other player declined trade!";

const texts = (packets: ServerPacket[]) => of(packets, "message").map((p) => p.text);
const on = (packets: ServerPacket[], name: `${number}:${number}`) => of(packets, "if_text").filter((p) => p.component === component(name)).map((p) => p.text);

async function pair(o: Omit<WorldOptions, "data" | "content"> = {}) {
  const game = await island((content) => { trading(content); emotes(content); }, o), { world, tick } = game;
  const join = async (name: string, dx: number) => {
    const me = await game.join(name, { ...HERE, x: HERE.x + dx }), { player } = me;
    const slots = (on: "pack" | "mine") => (on === "pack" ? player.backpack : player.offer).slots;
    return {
      ...me,
      ask: (other: { player: { index: number } }): GamePacket => ({ type: "use_player", index: other.player.index, option: TRADE_WITH }),
      /** option `option` of where this item is first */
      item: (on: "pack" | "mine", id: number, option = 1) => me.click(COMPONENTS[on], { child: slots(on).findIndex((s) => s?.id === id), item: id, option }),
      press: (button: keyof typeof COMPONENTS) => me.click(COMPONENTS[button]),
      type: async (value: number) => { await me.send({ type: "resume_number", value }); },
    };
  };
  const ann = await join("Ann", 0), bob = await join("Bob", 1);
  const open = async () => { await ann.send(ann.ask(bob)); await bob.send(bob.ask(ann)); await tick(); assert.ok(ann.player.trade && ann.player.trade === bob.player.trade, "they trade"); };
  const total = (id: number) => everything(world).get(id) ?? 0;
  const settled = () => { for (const { player } of [ann, bob]) assert.deepEqual([player.trade, player.offer.items.length, [MAIN, 336, 449, CONFIRM].filter((g) => player.screen.isOpen(g))], [null, 0, []], player.name); };
  return { ...game, join, ann, bob, open, total, settled, both: [ann, bob] as const };
}
/** How many of everything there are in the world; a note counts as itself. */
function everything(world: World) {
  const sum = new Map<number, number>();
  for (const { id, amount } of [...world.online.flatMap((p) => [p.backpack, p.worn, p.bank, p.offer].flatMap((c) => c.items)), ...world.groundItems.all]) sum.set(id, (sum.get(id) ?? 0) + amount);
  return sum;
}
/** Both accept the first window, with the time one has to look. */
async function toConfirm({ ann, bob, tick }: Awaited<ReturnType<typeof pair>>) {
  await tick(3); await ann.press("accept"); await bob.press("accept");
  assert.ok(ann.player.screen.isOpen(CONFIRM) && bob.player.screen.isOpen(CONFIRM), "the second window");
}

test("as recorded: asked, answered, declined; then once more and accepted twice", options, async () => {
  const game = await pair(), { ann, bob, world, tick, open, settled } = game;
  ann.player.backpack.add(LOGS, 8); ann.player.backpack.add(BONES); bob.player.backpack.add(LOGS, 6);
  await tick(); ann.news(); bob.news();
  await ann.send(ann.ask(bob));
  assert.deepEqual(of(ann.news(), "message").map((p) => [p.kind, p.name, p.text]), [[MessageKind.Trade, "", "Sending trade offer..."]]);
  assert.deepEqual(of(bob.news(), "message").map((p) => [p.kind, p.name, p.text]), [[MessageKind.TradeRequest, "Ann", "wishes to trade with you."]]);
  assert.equal(ann.player.facing, bob.player);
  await tick(); assert.equal(ann.player.facing, null, "for one tick");
  ann.news();
  await bob.send(bob.ask(ann));
  const opening = bob.news(), hers = ann.news(), index = (find: (p: ServerPacket) => boolean) => opening.findIndex(find);
  assert.deepEqual(texts(opening), ["Sending trade offer..."]); assert.deepEqual(texts(hers), []);
  const worth = index((p) => p.type === "long_varps"), boxes = index((p) => p.type === "items" && p.container === 90), opened = index((p) => p.type === "if_open" && p.group === MAIN), filled = index((p) => p.type === "script" && p.id === 695);
  assert.ok(worth >= 0 && worth < boxes && boxes < opened && opened < filled, "in the order of the live game");
  assert.deepEqual(of(opening, "if_open").map((p) => [p.parent & 0xffff, p.group, p.modal]), [[781, 335, true], [786, 336, true], [785, 449, true]]);
  assert.deepEqual(of(opening, "if_events").map((p) => p.events), [0x47e, 0x402, 0x4fe]);
  assert.deepEqual([on(opening, "335:1"), on(hers, "335:1")], [["has 19 free inventory slots."], ["has 22 free inventory slots."]]);
  assert.deepEqual(of(opening, "varcs").flatMap((p) => p.texts), [{ id: 2504, value: "Ann" }, { id: 2519, value: "Ann" }]);

  await ann.item("pack", BONES);
  const given = ann.news(), seen = bob.news();
  assert.deepEqual([ann.player.backpack.slots[8], ann.player.offer.slots[0]], [null, { id: BONES, amount: 1 }]);
  assert.deepEqual(of(seen, "items").map((p) => [p.container, p.other, p.slots.map((s) => [s.slot, s.item])]), [[90, true, [[0, BONES]]]]);
  assert.deepEqual([of(given, "long_varps")[0].values.map((v) => v.value), of(seen, "long_varps")[0].values.map((v) => v.value)], [[26n, 0n], [0n, 26n]]);
  assert.deepEqual(on(seen, "335:1"), ["has 20 free inventory slots."]);
  await bob.press("decline");
  assert.deepEqual([of(ann.news(), "message").map((p) => [p.kind, p.text]), texts(bob.news())], [[[MessageKind.Always, DECLINED]], []], "only the other one is told");
  assert.equal(ann.player.backpack.slots[8]?.id, BONES); settled();

  await open(); await ann.item("pack", BONES); await tick(3); ann.news(); bob.news();
  await ann.press("accept");
  assert.deepEqual([on(ann.news(), "335:21"), on(bob.news(), "335:21")], [["Waiting for other player..."], ["Other player has accepted."]]);
  await bob.press("accept");
  const sure = bob.news();
  assert.deepEqual([on(sure, "334:11"), of(sure, "if_open").map((p) => [p.parent & 0xffff, p.group]), of(sure, "if_close").map((p) => p.parent & 0xffff)], [["Are you sure you want to make this trade?"], [[781, 334]], [786, 785, 781]]);
  ann.news();
  await bob.press("confirm");
  assert.deepEqual([on(ann.news(), "334:11"), on(bob.news(), "334:11")], [["Other player has accepted."], ["Waiting for other player..."]]);
  await ann.press("confirm");
  for (const me of [ann, bob]) assert.deepEqual(of(me.news(), "message").map((p) => [p.kind, p.text]), [[MessageKind.Trade, "Accepted trade."]]);
  assert.deepEqual([bob.player.backpack.slots[6], ann.player.backpack.has(BONES)], [{ id: BONES, amount: 1 }, false], "in the first free slot"); settled();
  assert.equal(world.online.length, 2);
});

test("who asks from further off does so with the last step; both asking in one tick trade; an old request does not count", options, async () => {
  const { ann, bob, world, tick } = await pair();
  ann.player.moveTo({ ...HERE, x: HERE.x - 2 }); await tick(); ann.news();
  world.receive(ann.session, ann.ask(bob)); await tick();
  const walked = ann.player.x; await tick();
  assert.deepEqual([walked, ann.player.x, texts(ann.news())], [HERE.x - 1, HERE.x, ["Sending trade offer..."]]);
  await tick(101); await bob.send(bob.ask(ann));
  assert.equal(ann.player.trade, null, "too old");
  world.receive(ann.session, ann.ask(bob)); world.receive(bob.session, bob.ask(ann)); await tick();
  assert.ok(ann.player.trade && ann.player.trade === bob.player.trade);
});

test("who trades, or has something open, is busy for a third; the trade goes on", options, async () => {
  const { ann, bob, open, join } = await pair(), cat = await join("Cat", -1); await open(); cat.news();
  await cat.send(cat.ask(ann));
  assert.deepEqual([texts(cat.news()), !!ann.player.trade], [["Ann is busy at the moment."], true]);
  await ann.press("decline"); openBank(ann.player);
  await bob.send(bob.ask(ann));
  assert.match(texts(bob.news()).join(), /Ann is busy/);
});

for (const [lag, works] of [[0, false], [1, false], [2, false], [3, true]] as const) test(`an accept ${lag} ticks after the other changed the offer ${works ? "counts" : "does not count"}`, options, async () => {
  for (const order of [0, 1]) {
    const { ann, bob, world, tick, open } = await pair();
    ann.player.backpack.add(BONES, 2); await open(); await ann.item("pack", BONES, ALL); await tick(3); await ann.press("accept"); await bob.press("accept");
    assert.ok(bob.player.screen.isOpen(CONFIRM)); await ann.press("refuse"); await open(); await ann.item("pack", BONES, ALL); await tick(3);
    const take: GamePacket = { type: "if_button", component: component("335:14"), child: 0, item: BONES, option: 1 }, accept: GamePacket = { type: "if_button", component: component("335:48"), child: 0xffff, item: -1, option: 1 };
    const sends = [() => world.receive(ann.session, take), () => { if (!lag) world.receive(bob.session, accept); }];
    for (const send of order ? [...sends].reverse() : sends) send();
    await tick(); if (lag) { await tick(lag - 1); await bob.send(accept); }
    await ann.press("accept");
    assert.equal(bob.player.screen.isOpen(CONFIRM), works, `order ${order}`);
  }
});

test("every change of either offer takes both accepts back", options, async () => {
  const { ann, bob, tick, open } = await pair();
  ann.player.backpack.add(BONES, 2); bob.player.backpack.add(LOGS, 2); await open();
  for (const change of [() => ann.item("pack", BONES), () => bob.item("pack", LOGS), () => bob.item("mine", LOGS), () => ann.press("all")]) {
    await tick(3); await ann.press("accept"); await change(); await tick(3); await bob.press("accept");
    assert.ok(!bob.player.screen.isOpen(CONFIRM)); await bob.press("accept"); assert.ok(!bob.player.screen.isOpen(CONFIRM), "twice the same one is not both");
    await ann.item("pack", BONES); await ann.item("mine", BONES);
  }
});

test("in the second window nothing of the first works any more, and it can't be accepted before it is seen", options, async () => {
  const game = await pair(), { ann, bob, world, tick, open, total } = game;
  ann.player.backpack.add(BONES, 3); bob.player.backpack.add(COINS, 10); await open(); await ann.item("pack", BONES); await bob.item("pack", COINS, ALL); await tick(3);
  await ann.press("accept");
  const button = (name: `${number}:${number}`): GamePacket => ({ type: "if_button", component: component(name), child: 0xffff, item: -1, option: 1 });
  for (const p of [button("335:48"), button("334:44")]) world.receive(bob.session, p);
  for (const p of [button("334:44"), button("334:44")]) world.receive(ann.session, p);
  await tick();
  assert.ok(ann.player.trade && bob.player.screen.isOpen(CONFIRM));
  for (const [on, id] of [["pack", BONES], ["mine", BONES]] as const) await ann.item(on, id);
  await ann.press("all"); await ann.press("accept"); await bob.press("accept"); await bob.press("decline");
  assert.deepEqual([ann.player.offer.items, total(BONES), !!ann.player.trade], [[{ id: BONES, amount: 1 }], 3, true]);
  await ann.press("confirm"); await ann.press("confirm"); assert.ok(ann.player.trade, "one can't accept for both");
  await bob.press("confirm"); game.settled();
  assert.deepEqual([bob.player.backpack.items, ann.player.backpack.count(COINS), ann.player.backpack.count(BONES)], [[{ id: BONES, amount: 1 }], 10, 2]);
});

const WAYS: Record<string, (game: Awaited<ReturnType<typeof pair>>) => unknown> = {
  "declines": async ({ bob }) => { await bob.press(bob.player.screen.isOpen(CONFIRM) ? "refuse" : "decline"); },
  "closes it": ({ bob }) => bob.send({ type: "close_modal", groups: [bob.player.screen.isOpen(CONFIRM) ? CONFIRM : MAIN] }),
  "walks off": ({ bob }) => bob.send({ type: "walk", x: HERE.x + 2, y: HERE.y }),
  "waves": ({ bob }) => bob.click("590:8", { child: 5 }),
  "opens a bank": ({ bob, tick }) => { bob.player.interrupt(); openBank(bob.player); return tick(); },
  "opens another window in its place": ({ bob, tick }) => { bob.player.screen.openModal(1370, "1477:781"); return tick(); },
  "asks a third": async ({ bob, join }) => { const cat = await join("Cat", 2); await bob.send(bob.ask(cat)); },
  "leaves": ({ bob, world, tick }) => { world.leave(bob.session); return tick(); },
  "enters from somewhere else": ({ join }) => join("Bob", 1),
  "dies": ({ bob, world, tick }) => { world.combat.harm(bob.player, 1e6); return tick(); },
};
for (const [how, end] of Object.entries(WAYS)) test(`both have everything back when one ${how}, in either window`, options, async () => {
  for (const second of [false, true]) {
    const game = await pair({ saves: memory() }), { ann, bob, world, open, tick } = game;
    ann.player.backpack.set(3, { id: BONES, amount: 1 }); bob.player.backpack.add(COINS, 500); bob.player.backpack.add(LOGS, 2);
    await open(); await ann.press("all"); await bob.press("all");
    const before = everything(world); if (second) await toConfirm(game);
    const { trade } = ann.player; ann.news();
    await end(game);
    const partner = world.online.find((p) => p.name === "Bob");
    assert.ok(trade && !ann.player.trade && !partner?.trade, `second window: ${second}`);
    assert.deepEqual([ann.player.offer.items, ann.player.backpack.items, [MAIN, 336, 449, CONFIRM].filter((g) => ann.player.screen.isOpen(g))], [[], [{ id: BONES, amount: 1 }], []]);
    assert.deepEqual(of(ann.news(), "message").filter((p) => p.kind === MessageKind.Always).map((p) => p.text), [DECLINED]);
    if (!partner) { await game.join("Bob", 1); }
    await tick(); assert.deepEqual([...everything(world)].sort(), [...before].sort());
    assert.deepEqual(world.online.find((p) => p.name === "Bob")!.offer.items, []);
  }
});
/** Saves that forget what they were given by reference, as files do. */
function memory(saved = new Map<string, string>()) {
  return { load: (account: string) => { const text = saved.get(account); return text ? JSON.parse(text) as SavedPlayer : null; }, save: (...players: SavedPlayer[]) => { for (const p of players) saved.set(p.account, JSON.stringify(p)); }, names: () => [] };
}

test("who was brought far away can press nothing: it is off for both, and both are told", options, async () => {
  for (const second of [false, true]) {
    const game = await pair(), { ann, bob, world, open, settled, tick } = game;
    ann.player.backpack.add(BONES); await open(); await ann.press("all"); if (second) await toConfirm(game); await tick(); ann.news(); bob.news();
    world.teleport(bob.player, second ? { ...HERE, plane: 1 } : MINE); await ann.press(second ? "confirm" : "accept");
    settled(); for (const { news } of [ann, bob]) assert.deepEqual(texts(news()).filter((text) => text === DECLINED), [DECLINED]);
    assert.ok(ann.player.backpack.has(BONES));
  }
});

test("who leaves with a request, or whose trade is over, can be asked anew", options, async () => {
  const { ann, bob, world, tick, open, join } = await pair();
  await open(); await ann.press("decline"); await bob.send(bob.ask(ann)); await tick();
  assert.equal(bob.player.trade, null, "the first request is used up");
  world.leave(bob.session); await tick();
  const again = await join("Bob", 1); await ann.send(ann.ask(again)); assert.equal(ann.player.trade, null);
  await again.send(again.ask(ann)); assert.ok(ann.player.trade);
});

test("1, 5, 10, all or a number, there and back; notes stay notes and a typed number counts only for what it was typed for", options, async () => {
  const { ann, bob, open, tick, total } = await pair(), { backpack, offer } = ann.player;
  backpack.add(BONES, 14); backpack.add(NOTED_BONES, 30); backpack.add(COINS, 100); await open();
  const left = () => [offer.count(BONES), offer.count(NOTED_BONES), offer.count(COINS)];
  await ann.item("pack", BONES, 2); await ann.item("pack", NOTED_BONES, 3); assert.deepEqual(left(), [5, 10, 0]);
  await ann.item("pack", BONES, ALL); await ann.item("mine", NOTED_BONES, 2); assert.deepEqual(left(), [14, 5, 0]);
  for (const [typed, has] of [[0, 0], [-5, 0], [40, 40], [MAX_AMOUNT, 100]]) { await ann.item("pack", COINS, X); await ann.type(typed); assert.equal(offer.count(COINS), has, `${typed}`); }
  await ann.item("mine", COINS, X); await ann.type(30); assert.deepEqual([offer.count(COINS), backpack.count(COINS)], [70, 30]);
  await ann.item("pack", COINS, X); backpack.swap(backpack.slots.findIndex((s) => s?.id === COINS), 20); await ann.type(30); assert.equal(offer.count(COINS), 70, "something else is there now");
  await ann.item("mine", COINS, X); await bob.press("decline"); await ann.type(50); assert.deepEqual([left(), ann.player.scripts.running], [[0, 0, 0], false]);
  await open(); await ann.item("pack", COINS, X); await tick(3); await bob.press("accept"); await ann.press("accept"); await ann.type(50);
  assert.deepEqual([offer.count(COINS), ann.player.screen.isOpen(CONFIRM)], [0, true], "not in the second window");
  assert.deepEqual([total(BONES), total(NOTED_BONES), total(COINS)], [14, 30, 100]);
});

test("the clicked slot is the one that empties, and a mark shows the other one where", options, async () => {
  const { ann, bob, open } = await pair(), { backpack, offer } = ann.player;
  backpack.add(BONES, 5); await open(); bob.news();
  await ann.click("336:0", { child: 3, item: BONES }); assert.deepEqual(backpack.slots.slice(0, 5).map(Boolean), [true, true, true, false, true]);
  await ann.item("pack", BONES, ALL); bob.news(); await ann.click("335:14", { child: 1, item: BONES });
  assert.deepEqual(offer.slots.slice(0, 5).map(Boolean), [true, false, true, true, true]);
  assert.deepEqual(of(bob.news(), "script").filter((p) => p.id === 143 || p.id === 146).map((p) => p.args), [[component("335:18"), 4, 7, 1], [1]]);
});

test("what only its owner can have stays; coins and notes go; an item with variables is the same afterwards", options, async () => {
  const game = await pair(), { ann, bob, open, world: { data } } = game, { backpack } = ann.player;
  assert.deepEqual([FIRE_CAPE, BONES, NOTED_BONES, COINS].map((id) => data.item(id)!.untradeable), [true, false, false, false]);
  backpack.add(FIRE_CAPE); backpack.set(9, { id: LOGS, amount: 1, vars: [0, 7] }); backpack.set(2, { id: LOGS, amount: 1 }); backpack.add(NOTED_BONES, 4); await open(); ann.news();
  await ann.item("pack", FIRE_CAPE); assert.match(texts(ann.news()).join(), /can't trade that/);
  await ann.press("all"); assert.deepEqual(ann.player.backpack.items, [{ id: FIRE_CAPE, amount: 1 }]);
  await toConfirm(game); await ann.press("confirm"); await bob.press("confirm");
  assert.deepEqual(bob.player.backpack.items.filter((i) => i.vars), [{ id: LOGS, amount: 1, vars: [0, 7] }]);
  assert.deepEqual([bob.player.backpack.count(LOGS), bob.player.backpack.count(NOTED_BONES)], [2, 4]);
});

test("there must be room: nothing over the most one can have, what one gives away makes some, and it is looked at again at the end", options, async () => {
  const game = await pair(), { ann, bob, open, tick, total, settled } = game;
  ann.player.backpack.add(COINS, 1); bob.player.backpack.add(COINS, MAX_AMOUNT); await open(); await ann.press("all"); await tick(3); ann.news(); bob.news(); await ann.press("accept"); await bob.press("accept");
  assert.ok(!ann.player.screen.isOpen(CONFIRM)); assert.match(texts(ann.news()).join(), /Bob doesn't have enough room/); assert.match(texts(bob.news()).join(), /You don't have enough room/);
  await ann.press("decline"); ann.player.backpack.add(BONES, 1); bob.player.backpack.add(LOGS, 27);
  await open(); await ann.item("pack", BONES); await bob.item("pack", LOGS); await toConfirm(game);
  bob.player.backpack.set(bob.player.backpack.slots.indexOf(null), { id: LOGS, amount: 1 }); // from anywhere, e.g. a script
  await ann.press("confirm"); await bob.press("confirm"); settled();
  assert.deepEqual([ann.player.backpack.count(BONES), bob.player.backpack.count(LOGS), bob.player.bank.count(LOGS), total(COINS)], [1, 27, 1, MAX_AMOUNT + 1], "everyone has their own, the last log in the bank");
});

test("clicks that fit nothing do nothing, nor do the backpack and what is worn while trading", options, async () => {
  const game = await pair(), { ann, bob, world, open, tick } = game;
  ann.player.backpack.add(BONES, 2); ann.player.worn.set(1, { id: FIRE_CAPE, amount: 1 }); bob.player.backpack.add(COINS, 5); await open(); await bob.press("all");
  for (const on of ["336:0", "335:14", "335:17"] as const) for (const child of [0, 5, 28, 0xfffe, 0xffff]) for (const item of [BONES, COINS, LOGS, -1]) for (const option of [0, 8, 9, 10, 255]) await ann.click(on, { child, item, option });
  assert.deepEqual([ann.player.offer.items, bob.player.offer.items], [[], [{ id: COINS, amount: 5 }]]);
  await ann.click("1473:5", { child: 0, item: BONES, option: 8 }); await ann.click("1464:15", { child: 1, item: FIRE_CAPE });
  await ann.send({ type: "drag", component: component("1473:5"), child: 0, item: BONES, on: { component: component("1473:5"), child: 9, item: -1 } });
  assert.deepEqual([ann.player.backpack.slots[0]?.id, ann.player.backpack.slots[9], ann.player.worn.slots[1]?.id], [BONES, null, FIRE_CAPE]);
  for (let i = 0; i < 2; i++) world.receive(ann.session, { type: "if_button", component: component("336:0"), child: 0, item: BONES, option: 1 });
  await tick(); assert.equal(ann.player.offer.count(BONES), 1, "one slot, one item");
  await ann.press("decline"); await ann.click("1473:5", { child: 1, item: BONES, option: 8 }); assert.equal(world.groundItems.all.length, 1, "afterwards it works again");
});

test("what is offered is saved and back in the backpack after the server stopped; a disk that is full undoes no trade", options, async (t) => {
  const kept = new Map<string, string>(), disk = memory(kept), game = await pair({ saves: disk }), { ann, bob, open, tick } = game;
  ann.player.backpack.add(BONES, 3); await open(); await ann.press("all"); await tick(17);
  const next = await island(trading, { saves: disk }), back = await next.join("Ann");
  assert.deepEqual([back.player.backpack.count(BONES), back.player.offer.items], [3, []]);
  t.mock.method(console, "error", () => {});
  const { save } = disk; disk.save = () => { throw new Error("disk full"); };
  await toConfirm(game); await ann.press("confirm"); await bob.press("confirm"); game.settled();
  assert.deepEqual([bob.player.backpack.count(BONES), JSON.parse(kept.get("Bob")!).containers[93].filter(Boolean)], [3, []]);
  disk.save = save; game.world.leave(ann.session); await tick();
  assert.deepEqual(["Ann", "Bob"].map((name) => JSON.parse(kept.get(name)!).containers[93].filter(Boolean).length), [0, 3], "both at once, when one leaves");
});

function failures(t: TestContext) { const seen: unknown[] = []; t.mock.method(console, "error", (...what: unknown[]) => { seen.push(what.at(-1)); }); return seen; }
for (const seed of [1, 2, 3, 4, 5, 6]) test(`whatever two players send, nothing is ever lost or there twice (${seed})`, options, async (t) => {
  const seen = failures(t), random = seeded(seed), { ann, bob, both, world, tick } = await pair({ random }), one = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
  for (const { player } of both) {
    for (const [id, amount] of [[BONES, 5], [LOGS, 4], [NOTED_BONES, 20], [FIRE_CAPE, 1], [COINS, player.name === "Ann" ? MAX_AMOUNT - 5 : 50]]) player.backpack.add(id, amount);
    player.backpack.set(27, { id: LOGS, amount: 1, vars: [0, 7] }); player.bank.add(LOGS, 9);
  }
  const before = [...everything(world)].sort(), wild = hostile(world, random, [1, 2, 8, 10]); let trades = 0, swaps = 0;
  t.mock.method(Math, "random", random);
  const item = (me: typeof ann): GamePacket => {
    const [on, slots] = one([["336:0", me.player.backpack.slots], ["336:0", me.player.backpack.slots], ["335:14", me.player.offer.slots], ["335:17", ann.player.offer.slots]] as const), child = one([...slots.keys()].filter((i) => slots[i] || random() < 0.1)) ?? 0;
    return { type: "if_button", component: component(on), child, item: slots[child]?.id ?? -1, option: one([1, 1, 2, 3, 4, 5, 6, 10]) };
  };
  const press = (name: `${number}:${number}`): GamePacket => ({ type: "if_button", component: component(name), child: 0xffff, item: -1, option: 1 });
  for (let i = 0; i < 1500; i++) {
    const trading = !!ann.player.trade, held = ann.player.backpack.count(NOTED_BONES) + ann.player.offer.count(NOTED_BONES);
    if (!trading && random() < 0.7) { ann.player.moveTo(HERE); bob.player.moveTo({ ...HERE, x: HERE.x + 1 }); for (const me of random() < 0.5 ? [ann, bob] : [bob, ann]) world.receive(me.session, me.ask(me === ann ? bob : ann)); }
    else for (const me of random() < 0.5 ? [ann, bob] : [bob, ann]) for (let n = Math.floor(random() * 4); n > 0; n--) {
      const what = random();
      world.receive(me.session, what < 0.35 ? item(me) : what < 0.8 ? press(me.player.screen.isOpen(CONFIRM) ? "334:44" : "335:48") : what < 0.9 ? { type: "resume_number", value: one([0, -1, 1, 3, 7, MAX_AMOUNT]) } : what < 0.92 ? press(one(["335:50", "334:49", "335:27"])) : what < 0.98 ? { type: "keep_varcs", values: [] } : wild(me.player));
    }
    await tick();
    if (ann.player.trade && !trading) trades++;
    if (trading && !ann.player.trade && ann.player.backpack.count(NOTED_BONES) !== held) swaps++;
    assert.deepEqual([...everything(world)].sort(), before, `after ${i} ticks`);
    assert.equal(ann.player.trade, bob.player.trade);
    for (const { player } of both) assert.ok(player.trade || !player.offer.items.length, `${player.name} has nothing offered without a trade`);
    if (i % 60 === 59) for (const lying of [...world.groundItems.all]) { world.groundItems.remove(lying); bob.player.bank.add(lying.id, lying.amount); } // before they vanish
  }
  assert.deepEqual(seen, []);
  assert.ok(trades > 50 && swaps > 3, `${trades} trades, ${swaps} with notes going over`);
});

test("who goes to trade with someone, or to give them something, stops where they are when that one is far away at once", options, async () => {
  for (const uses of [false, true]) for (const gone of [{ x: 3240, y: 3290, plane: 0 }, { x: 3232, y: 3228, plane: 1 }]) {
    const start = { x: 3232, y: 3230, plane: 0 }, { world, enter, tick } = await playWorld({ start, load: [gone] }), ann = await enter("Ann"), bob = await enter("Bob"), { player } = ann;
    world.teleport(bob.player, { ...start, y: 3222 }); player.backpack.add(1925); await tick(2);
    await ann.send(uses ? { type: "use_on_player", ...ann.held(1925), index: bob.player.index } : { type: "use_player", index: bob.player.index, option: 3 });
    assert.ok(player.using && player.route.length);
    world.teleport(bob.player, gone); ann.news(); await tick(2);
    const { x, y } = player; await tick(4);
    assert.deepEqual([player.x, player.y, player.using, player.route.length, player.facing], [x, y, null, 0, null]);
    assert.deepEqual(of(ann.news(), "message").map((m) => m.text), ["You can't see Bob any more."]);
  }
});
