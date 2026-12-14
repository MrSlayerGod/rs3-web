// What nobody's client sends, but anyone can (skipped without the local mirror).
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { openBank } from "../src/bank.ts";
import type { GamePacket } from "../../rs3-protocol/src/index.ts";
import { component, type ComponentName } from "../src/components.ts";
import { combatControls } from "../src/content/skills/combat.ts";
import { constitution } from "../src/content/skills/constitution.ts";
import { prayer } from "../src/content/skills/prayer.ts";
import { openShop, shops } from "../src/content/shop.ts";
import { trading } from "../src/content/trade.ts";
import { inTutorial, stepOf } from "../src/content/tutorial/progress.ts";
import type { Player } from "../src/player.ts";
import { onDeal, type Deal } from "../src/shops.ts";
import type { World } from "../src/world.ts";
import { hostile, seeded } from "./hostile.ts";
import { HERE, island, of, options } from "./island.ts";
import { playTo, tutorialWorld } from "./tutorialPlayer.ts";

const LOGS = 1511, NOTED_LOGS = 1512, COINS = 995, SWORD = 1277, SHIELD = 1171, BOW = 841, ARROWS = 882, TWO_HANDED = 1307;
const KINDS = [LOGS, COINS, SWORD, SHIELD, BOW, ARROWS, TWO_HANDED], MOST = 0x7fffffff;
const WIELD = 2, DROP = 8;

/** All failures the server only writes down. */
function failures(t: TestContext) {
  const seen: unknown[] = [];
  t.mock.method(console, "error", (...what: unknown[]) => { seen.push(what.at(-1)); });
  return seen;
}
/** What a player could close now. */
const closable = ({ screen }: { screen: { isModal(group: number): boolean } }) => Array.from({ length: 2000 }, (_, group) => group).filter((group) => screen.isModal(group));
const total = (world: World, id: number) => [...world.online.flatMap((p) => [p.backpack, p.worn, p.bank, p.offer].flatMap((c) => c.items)), ...world.groundItems.all]
  .reduce((sum, i) => sum + ((i.id === NOTED_LOGS ? LOGS : i.id) === id ? i.amount : 0), 0);

for (const seed of [1, 2, 3]) test(`random packets make no item and lose none, and leave nobody stuck (${seed})`, options, async (t) => {
  const seen = failures(t), { world, join, tick } = await island(trading), players = [await join("Ann"), await join("Bob"), await join("Cat")];
  for (const { player } of players) {
    for (const [id, amount] of [[LOGS, 4], [NOTED_LOGS, 7], [COINS, 50], [SWORD, 2], [SHIELD, 1], [BOW, 1], [ARROWS, 30], [TWO_HANDED, 1]]) player.backpack.add(id, amount);
    player.bank.add(LOGS, 20); player.bank.add(ARROWS, 5);
  }
  const before = KINDS.map((id) => total(world, id)), random = seeded(seed), make = hostile(world, random, [1, WIELD, DROP, 10]);
  t.mock.method(Math, "random", random);
  for (let i = 0; i < 250; i++) { // shorter than items stay on the ground
    for (const { player, session } of players) {
      if (random() < 0.04) openBank(player);
      for (let n = Math.floor(random() * 8); n > 0; n--) world.receive(session, make(player));
    }
    await tick();
    assert.deepEqual(KINDS.map((id) => total(world, id)), before, `after ${i} ticks`);
  }
  assert.deepEqual(seen, []);
  for (const { player, send } of players) {
    await send({ type: "close_modal", groups: [...closable(player)] });
    player.moveTo(HERE);
    await send({ type: "walk", x: HERE.x + 1, y: HERE.y });
    await tick(2);
    assert.deepEqual([player.x, player.y, player.scripts.running], [HERE.x + 1, HERE.y, false]);
  }
});

for (const seed of [4, 5]) test(`random packets in a fight break nothing (${seed})`, options, async (t) => {
  const seen = failures(t), random = seeded(seed), spawn = { x: HERE.x + 1, y: HERE.y, plane: 0 };
  const { world, join, tick } = await island((game) => { combatControls(game); constitution(game); prayer(game); }, { npcs: [spawn, spawn].map((at) => ({ ...at, id: 25282 })), monsters: () => ({ lp: 900 }), random });
  for (const npc of world.npcs.all) Object.defineProperty(npc, "stats", { value: { ...npc.stats, maxHit: 400, accuracy: 5000 } });
  const players = [await join("Ann"), await join("Bob")], make = hostile(world, random);
  t.mock.method(Math, "random", random);
  for (const { player } of players) {
    for (const skill of ["attack", "strength", "ranged", "magic", "prayer", "necromancy"] as const) player.skills.addXp(skill, 200_000);
    player.restorePrayer();
    for (const [id, amount] of [[SWORD, 1], [BOW, 1], [ARROWS, 300], [TWO_HANDED, 1], [1379, 1], [55520, 1], [55522, 1], [864, 30], [556, 50], [379, 5], [526, 3]]) player.backpack.add(id, amount);
  }
  for (let i = 0; i < 1500; i++) {
    for (const { player, session, player: { world: { npcs } } } of players) {
      if (random() < 0.1 && !player.locked) world.combat.start(player, npcs.all[Math.floor(random() * 2)]);
      if (random() < 0.2) player.vars.set(679, 1000);
      for (let n = Math.floor(random() * 3); n > 0; n--) world.receive(session, make(player));
    }
    await tick();
    for (const { player: p } of players) {
      assert.ok(p.lifePoints >= 0 && p.lifePoints <= p.maxLifePoints && Number.isInteger(p.lifePoints), `${p.lifePoints}`);
      assert.ok(p.vars.get(679) >= 0 && p.vars.get(679) <= 1000 && p.prayerPoints >= 0 && p.prayerPoints <= p.maxPrayerPoints);
    }
    for (const npc of world.npcs.all) assert.ok(npc.lifePoints >= 0 && Number.isInteger(npc.lifePoints));
  }
  assert.deepEqual(seen, []);
});

for (const step of [0, 12, 34, 50, 58, 69, 82, 96]) test(`who sends random packets at step ${step} of the tutorial can still finish it`, options, async (t) => {
  const seen = failures(t), { world, begin } = await tutorialWorld(), me = await begin("Ann"), other = await begin("Bob"), random = seeded(step), make = hostile(world, random, [1, 2, 7]);
  t.mock.method(Math, "random", random);
  await playTo(me, step);
  for (let i = 0; i < 300; i++) {
    for (const p of [me, other]) for (let n = Math.floor(random() * 6); n > 0; n--) world.receive(p.session, make(p.player));
    await me.wait();
  }
  assert.deepEqual(seen, []);
  await me.until("a free player", () => !me.player.locked);
  await me.send({ type: "close_modal", groups: [...closable(me.player)] });
  assert.ok(stepOf(me.player) >= step);
  if (inTutorial(me.player)) await playTo(me);
  assert.ok(!inTutorial(me.player));
});

/** What there is of everything but money, notes counted as what they stand for: on players, on the ground, in their shops more or less than normal, and these. */
function wealth(world: World, besides: readonly number[]) {
  const sums = new Map<number, number>(), { data } = world;
  const add = (id: number, amount: number) => { const item = data.item(id)!, plain = item.noteTemplate >= 0 ? item.note : id; sums.set(plain, (sums.get(plain) ?? 0) + amount); };
  for (const { id, amount } of [...world.online.flatMap((p) => [p.backpack, p.worn, p.bank, p.offer].flatMap((c) => c.items)), ...world.groundItems.all]) add(id, amount);
  for (const id of besides) add(id, 1);
  for (const { counters } of world.online) for (const [name, amount] of counters) {
    const [, container, id] = /^shop (\d+):(\d+)$/.exec(name)?.map(Number) ?? [];
    if (id) add(id, amount - (data.container(container)!.stock.find((s) => s.id === id)?.amount ?? 0));
  }
  sums.delete(COINS);
  return Object.fromEntries([...sums].filter(([, amount]) => amount).sort(([a], [b]) => a - b));
}

for (const seed of [6, 7, 8]) test(`random packets in shops make no item and no coin, and lose none (${seed})`, options, async (t) => {
  const AXES = 1, GENERAL = 3, RUNES = 5, OBSIDIAN = 325, TOKKUL = 6526, LIMITS = [4878, 4879], ADAMANT = 1357, RUNE = 554, OBSIDIAN_SWORD = 6523;
  const onBelts: number[] = []; // a tool that goes there is an item no more
  const seen = failures(t), { world, join, tick } = await island((game) => { trading(game); shops(game); game.onToolbelt((_, id) => { onBelts.push(id); }); }), players = [await join("Ann"), await join("Bob"), await join("Cat")], random = seeded(seed);
  const upTo = (n: number) => Math.floor(random() * n), one = <T>(from: readonly T[]) => from[upTo(from.length)], wild = hostile(world, random, [1, WIELD, DROP, 10]);
  t.mock.method(Math, "random", random); t.mock.method(Date, "now", () => 1.8e12); // no time passes, so nothing comes back
  const deals = new Map<string, number>(), paid = { coins: 0, tokkul: 0 };
  const hear = ({ from, shop, total: sum, amount, player }: Deal) => { // the last of these is there so that the test can't pass by doing nothing
    paid[shop.currency ? "tokkul" : "coins"] += from === "backpack" ? sum : -sum;
    for (const kind of [`${from} ${shop.container}`, ...(player.scripts.running ? ["asked"] : []), ...(amount > 1 ? ["many"] : [])]) deals.set(kind, (deals.get(kind) ?? 0) + 1);
  };
  onDeal.add(hear); t.after(() => onDeal.delete(hear));
  players.forEach(({ player }, i) => {
    for (const [id, amount] of [[LOGS, 3], [NOTED_LOGS, 900], [ADAMANT, 2], [RUNE, 40], [SWORD, 1], [OBSIDIAN_SWORD, 1], [COINS, 20_000]]) player.backpack.add(id, amount);
    player.coinPouch.add(COINS, [300, 2e6, MOST - 20_000][i]); // poor, rich, and no room for more
    player.vars.setAll({ [TOKKUL]: [1000, 1e6, MOST - 10][i], [LIMITS[0]]: [0, 5, 500][i], [LIMITS[1]]: [20, 100, 3000][i] });
    player.bank.add(LOGS, 20); player.bank.add(RUNE, 5000);
    if (i === 2) player.counters.set(`shop ${GENERAL}:${LOGS}`, MOST - 30).set(`shop ${GENERAL} at`, 3e7); // a shop with no room for more
  });
  const coins = () => total(world, COINS) + world.online.reduce((sum, p) => sum + p.coinPouch.count(COINS), 0), tokkul = () => world.online.reduce((sum, p) => sum + p.vars.get(TOKKUL), 0);
  const STEPS: ComponentName[] = ["1265:69", "1265:79", "1265:89", "1265:99", "1265:109", "1265:119"], ANSWERS: ComponentName[] = [...Array<ComponentName[]>(6).fill(["1265:170", "1265:195"]).flat(), "1265:161", "1265:186", "1265:151", "1265:176"];
  const OTHERS: ComponentName[] = ["1265:32", "1265:41", "1265:32", "1265:41", "1265:46", "1265:47", "1265:48", "1265:217"];
  /** A click in the window of the shop, mostly on something that is there. */
  const inShop = ({ backpack, scripts }: Player): GamePacket => {
    const on = scripts.running && random() < 0.7 ? ANSWERS : one<readonly ComponentName[]>([["1265:20"], ["1265:20"], ["1265:20"], ["1265:14"], ["1265:144"], ["1265:144"], STEPS, ANSWERS, ANSWERS, OTHERS]), list = on[0] === "1265:20" || on[0] === "1265:14";
    const full = backpack.slots.flatMap((s, slot) => (s ? [slot] : [])), child = !list || random() < 0.05 ? 0xffff : full.length && random() < 0.5 ? one(full) : upTo(32);
    return { type: "if_button", component: component(one(on)), child, item: random() < 0.9 ? -1 : backpack.slots[child]?.id ?? one(KINDS), option: list ? (random() < 0.05 ? upTo(256) : 1 + upTo(7)) : 1 };
  };
  const everything = () => ({ items: wealth(world, onBelts), coins: coins() - paid.coins, tokkul: tokkul() - paid.tokkul });
  let before = everything();
  for (let i = 0; i < 1000; i++) {
    if (i % 200 === 0) { for (const item of [...world.groundItems.all]) world.groundItems.remove(item); before = everything(); } // before they vanish by themselves
    for (const { player, session } of players) {
      if (random() < (player.screen.isOpen(1265) ? 0.01 : 0.5)) openShop(player, one([AXES, GENERAL, GENERAL, RUNES, OBSIDIAN]));
      if (random() < 0.02) openBank(player);
      for (let n = player.scripts.running && random() < 0.7 ? 1 : upTo(12); n > 0; n--) world.receive(session, random() < 0.85 ? inShop(player) : random() < 0.1 ? { type: "if_button", component: component("1473:10"), child: 4865, item: -1, option: 3 } : wild(player));
    }
    await tick();
    assert.deepEqual(everything(), before, `after ${i} ticks`);
    for (const { player: p } of players) for (const amount of [...[p.backpack, p.worn, p.bank, p.offer, p.coinPouch].flatMap((c) => c.items.map((s) => s.amount)), p.vars.get(TOKKUL), p.vars.get(302), ...p.counters.values()]) assert.ok(Number.isInteger(amount) && amount >= 0 && amount <= MOST, `${amount} after ${i} ticks`);
  }
  assert.deepEqual(seen, []);
  for (const kind of ["many", "asked", `backpack ${GENERAL}`, ...[AXES, GENERAL, RUNES, OBSIDIAN].map((c) => `stock ${c}`)]) assert.ok(deals.get(kind), `${kind} in ${[...deals].join(" ")}`);
  for (const { player, send } of players) {
    await send({ type: "close_modal", groups: [...closable(player)] });
    player.moveTo(HERE); await send({ type: "walk", x: HERE.x + 1, y: HERE.y }); await tick(2);
    assert.deepEqual([player.x, player.scripts.running, player.vars.get(304)], [HERE.x + 1, false, -1]);
  }
});

test("a shop looks again at every click of one tick, and believes nothing that a client says", options, async () => {
  const { world, join, tick } = await island(shops), me = await join("Ann"), { player, session } = me, HATCHET = 1267, ADAMANT = 1357, AXES = 1, GENERAL = 3, PRICE = 3340;
  const lines = world.data.container(AXES)!.stock, lineOf = (id: number) => lines.findIndex((s) => s.id === id), has = (id: number) => player.backpack.count(id), left = (id: number) => player.counters.get(`shop ${AXES}:${id}`);
  const list = (child: number, option = 2, item = -1): GamePacket => ({ type: "if_button", component: component("1265:20"), child, item, option }), on = (button: ComponentName): GamePacket => ({ type: "if_button", component: component(button), child: 0xffff, item: -1, option: 1 });
  const inOneTick = async (...packets: GamePacket[]) => { for (const packet of packets) world.receive(session, packet); await tick(); }, pouch = () => player.coinPouch.count(COINS);
  player.vars.setAll({ 4878: 0, 4879: 0 }); player.coinPouch.add(COINS, 1e6);

  await inOneTick(list(0), on("1265:144"), on("1265:170"), on("1265:69"));
  assert.deepEqual([player.backpack.free, player.vars.get(302)], [28, 0], "no shop is open");
  openShop(player, AXES);
  await inOneTick(on("1265:144"), on("1265:170"), on("1265:195"), list(200), list(0xffff), list(0, 255), list(lineOf(ADAMANT), 2, LOGS));
  assert.deepEqual([player.backpack.free, pouch()], [28, 1e6], "nothing chosen, no question, no such line or option, another item");
  await inOneTick(...Array<GamePacket>(50).fill(list(lineOf(ADAMANT))));
  assert.deepEqual([has(ADAMANT), left(ADAMANT), pouch()], [2, 0, 1e6 - 2 * PRICE]);
  await inOneTick(list(lineOf(HATCHET), 1), ...Array<GamePacket>(1000).fill(on("1265:79")));
  assert.equal(player.vars.get(302), 10, "as many as there are");
  await inOneTick({ type: "keep_varcs", values: [1876, 1877, 1878, 1879].map((id) => ({ id, value: -1 })) });

  // the tab that counts is the server's, and one slot is sold once
  player.backpack.set(1, { id: LOGS, amount: 1 });
  await inOneTick(on("1265:32"), list(0), list(0), list(1), list(1, 7));
  assert.deepEqual([has(ADAMANT), left(ADAMANT), has(LOGS), pouch()], [0, 1, 1, 1e6 - 2 * PRICE + 100], "logs are not bought here");
  // what is chosen goes away, or something else takes its place, before it is sold
  openShop(player, GENERAL); await inOneTick(on("1265:32"), list(1, 1));
  player.backpack.remove(LOGS); await inOneTick(on("1265:144"));
  player.backpack.set(1, { id: LOGS, amount: 1 }); await inOneTick(on("1265:32"), list(1, 1));
  player.backpack.set(1, { id: SWORD, amount: 1 }); const before = pouch(); await inOneTick(list(1));
  assert.deepEqual([has(SWORD), pouch()], [1, before], "the player has not seen that it is another one");
  await inOneTick(list(1));
  assert.deepEqual([has(SWORD), pouch() > before], [0, true]);
});

test("a player who leaves while dying comes back alive where the dead wake up", options, async () => {
  const { begin, enter, world } = await tutorialWorld(), me = await begin("Ann");
  me.player.lifePoints = 0;
  await me.leave();
  const { player } = await enter("Ann");
  assert.deepEqual([player.lifePoints, player.x, player.y], [player.maxLifePoints, world.spawn.x, world.spawn.y]);
});

test("buttons can't stop what nothing may stop", options, async () => {
  const { join, tick } = await island(), me = await join("Ann");
  let done = false;
  me.player.start(() => me.player.uninterrupted(async () => { await me.player.delay(5); done = true; }));
  for (const close of ["1477:774", "1477:752", "1477:763"] as const) await me.click(close);
  await me.send({ type: "close_modal", groups: [...closable(me.player)] });
  await tick(3);
  assert.deepEqual([done, me.player.locked], [true, false]);
});

test("a full stack worn takes no more, and what is left stays in the backpack", options, async () => {
  const { join } = await island(), { player, click } = await join("Ann");
  player.worn.add(ARROWS, 1);
  const at = player.worn.slots.findIndex(Boolean);
  player.worn.set(at, null);
  player.backpack.add(ARROWS, MOST - 5);
  await click("1473:5", { child: 0, item: ARROWS, option: WIELD });
  player.backpack.add(ARROWS, 20);
  await click("1473:5", { child: 0, item: ARROWS, option: WIELD });
  assert.deepEqual([player.worn.items[0], player.backpack.slots[0]], [{ id: ARROWS, amount: MOST }, { id: ARROWS, amount: 15 }]);
});

test("a file that can't be written stops neither the world nor who leaves", options, async (t) => {
  const seen = failures(t), { world, join, tick } = await island(() => {}, { saves: { load: () => null, save() { throw new Error("disk full"); }, names: () => [] } });
  const ann = await join("Ann");
  world.leave(ann.session);
  await tick();
  assert.equal(world.online.length, 0);
  assert.equal(seen.length, 1);
  assert.ok((await join("Bob")).player);
});

test("of two who take the same thing in one tick one gets it, also when a script of theirs is still running", options, async () => {
  for (const busy of [0, 1]) for (const first of [0, 1]) {
    const { world, join, tick } = await island(), both = [await join("Ann"), await join("Bob")];
    world.groundItems.drop({ id: COINS, amount: 1000 }, HERE);
    both[busy].player.start(() => both[busy].player.delay(50));
    for (const { session } of [both[first], both[1 - first]]) world.receive(session, { type: "use_ground_item", id: COINS, x: HERE.x, y: HERE.y, plane: 0, option: 2 });
    await tick(3);
    assert.deepEqual([total(world, COINS), world.groundItems.all.length], [1000, 0], `${busy} is busy, ${first} is first`);
  }
});

test("what is done with an item after a script has ended is done with what is in its slot by then", options, async () => {
  const SHRIMPS = 315, BACKPACK = component("1473:5"), EAT = 1, ALL = component("517:39");
  const start = async (item: number, amount = 1) => {
    const game = await island(constitution), me = await game.join("Ann"), { player } = me;
    player.backpack.set(0, { id: item, amount }); player.backpack.set(1, item === COINS ? null : { id: COINS, amount: 1000 });
    const use = (option: number): GamePacket => ({ type: "if_button", component: BACKPACK, child: 0, item, option }), move: GamePacket = { type: "drag", component: BACKPACK, child: 0, item, on: { component: BACKPACK, child: 1, item: -1 } };
    const inOneTick = async (...packets: GamePacket[]) => { player.start(() => player.delay(50)); for (const packet of packets) game.world.receive(me.session, packet); await game.tick(2); };
    return { ...game, player, use, move, inOneTick };
  };
  for (const [item, option] of [[LOGS, DROP], [SHRIMPS, EAT]]) {
    const { world, player, use, move, inOneTick } = await start(item);
    await inOneTick(use(option), move);
    assert.deepEqual([player.backpack.slots[0], player.backpack.slots[1], world.groundItems.all.length], [{ id: COINS, amount: 1000 }, { id: item, amount: 1 }, 0]);
  }
  const { world, player, use, inOneTick } = await start(COINS, 1000);
  openBank(player);
  await inOneTick(use(DROP), { type: "if_button", component: ALL, child: 0xffff, item: -1, option: 1 });
  assert.deepEqual([player.bank.count(COINS), total(world, COINS)], [1000, 1000]);
  player.backpack.add(COINS, 1000); player.backpack.set(1, { id: LOGS, amount: 1 });
  await inOneTick(use(DROP), { type: "if_button", component: component("517:15"), child: 0, item: COINS, option: 3 });
  assert.deepEqual([player.backpack.count(COINS), player.bank.count(COINS), total(world, COINS)], [0, 1005, 2000], "only what is left of a stack");
});

test("an item without variables never joins one that has them", options, async () => {
  const { join } = await island(), { player: { bank } } = await join("Ann"), own = { id: LOGS, amount: 1, vars: [0, 7] };
  bank.set(0, own);
  assert.deepEqual(bank.with([{ id: LOGS, amount: 2 }])!.slice(0, 2), [own, { id: LOGS, amount: 2 }]);
  bank.add(LOGS, 2); bank.add(LOGS, 3);
  assert.deepEqual(bank.items, [own, { id: LOGS, amount: 5 }]);
  bank.slots.fill(own, 1);
  assert.deepEqual([bank.space(LOGS), bank.add(LOGS)], [0, 0]);
});

test("the number beside X in the bank can be typed, and closing it leaves the bank open", options, async () => {
  const { join, tick } = await island(), { player, click, send, news } = await join("Ann"), LAST_AMOUNT = 111, LISTENER = 2235;
  const listener = () => of(news(), "varcs").flatMap(({ numbers }) => numbers).filter(({ id }) => id === LISTENER).map(({ value }) => value);
  openBank(player); news();
  await click("517:114");
  assert.deepEqual(listener(), [component("517:111")]);
  await send({ type: "resume_number", value: 25 }); await tick();
  assert.deepEqual([player.vars.get(LAST_AMOUNT), listener(), player.scripts.running], [25, [-1], false]);
  await click("517:114"); await send({ type: "resume_abort" });
  assert.deepEqual([player.vars.get(LAST_AMOUNT), player.scripts.running, player.screen.isOpen(517)], [25, false, true]);
});

test("a click on the bank that comes too late moves nothing else", options, async () => {
  const { join } = await island(), { player, click } = await join("Ann");
  player.bank.add(LOGS, 1); player.bank.add(COINS, 10);
  openBank(player);
  await click("517:201", { child: 0, item: LOGS, option: 7 });
  await click("517:201", { child: 0, item: LOGS, option: 7 });
  assert.deepEqual([player.backpack.count(LOGS), player.bank.count(COINS)], [1, 10]);
});
