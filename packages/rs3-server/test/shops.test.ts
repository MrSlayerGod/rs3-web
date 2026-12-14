// Shops, played with nothing but packets: the window as recorded at Bob's, the stock of each player, and that no deal is half done.
// That our prices are those of the client's scripts is in shopPrices.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { component, type ComponentName } from "../src/components.ts";
import { MAX_AMOUNT } from "../src/container.ts";
import { plainOption, type Content } from "../src/content.ts";
import { openShop } from "../src/content/shop.ts";
import type { Player } from "../src/player.ts";
import { SHOPS, Visit } from "../src/shops.ts";
import { of, options } from "./island.ts";
import "./noMistakes.ts";
import { playWorld, type Me } from "./playWorld.ts";

const AT = { x: 3229, y: 3203, plane: 0 }, BOB = 519, COINS = 995, BRONZE = 1351, ADAMANT = 1357, LOGS = 1511, NOTED_LOGS = 1512, RAW_CHICKEN = 2138, WHIP = 4151, FIRE_RUNE = 554, TOKKUL = 6526;
const AXES = 1, SAMPLES = 554, GENERAL = 3, RUNES = 5, OBSIDIAN = 325, WANTED = 1879;
const FREE = "1265:14", LIST = "1265:20", SELL = "1265:32", BUY = "1265:41", TRADE = "1265:144", CROSS = "1265:217";
const PRICE = 3340, PAID = 100; // of the adamant hatchet [C]
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE, START = Date.UTC(2026, 11, 14, 12);

const town = (write?: (game: Content) => void) => playWorld({ start: AT, load: [{ x: 3222, y: 3222, plane: 0 }], write });
const rich = (me: Me, coins = 1e6) => { me.player.coinPouch.add(COINS, coins); return me.player; };
const money = ({ coinPouch, backpack }: Player) => [coinPouch.count(COINS), backpack.count(COINS)];
const lineOf = (player: Player, container: number, item: number) => player.world.data.container(container)!.stock.findIndex((s) => s.id === item);
/** How many a shop has for this player, as their counters say. */
const stock = (player: Player, container: number, item: number) => player.counters.get(`shop ${container}:${item}`) ?? player.world.data.container(container)!.stock.find((s) => s.id === item)?.amount ?? 0;
const kept = (player: Player) => [...player.counters.keys()].filter((name) => name.startsWith("shop "));
const texts = (news: ServerPacket[]) => of(news, "message").map((m) => m.text);
const buy = (me: Me, container: number, item: number, option = 2) => me.click(LIST, lineOf(me.player, container, item), option);
const sell = (me: Me, item: number, option = 2) => me.click(LIST, me.player.backpack.slots.findIndex((s) => s?.id === item), option);
const isOpen = (me: Me) => me.player.screen.isOpen(1265);
/** What came, in short, to compare orders. */
const brief = (news: ServerPacket[]) => news.flatMap((p) => {
  if (p.type === "varps") return p.values.filter(({ id }) => id >= 299 && id <= 306).map(({ id, value }) => `varp ${id}=${value}`);
  if (p.type === "varcs") return p.numbers.filter(({ id }) => id === WANTED).map(({ id, value }) => `varc ${id}=${value}`);
  if (p.type === "items") return [`items ${p.container} ${p.reset ? "all" : p.slots.map((s) => `${s.slot}:${s.item}x${s.amount}`).join()}`];
  if (p.type === "sound") return [`sound ${p.id}`];
  if (p.type === "script") return [`script ${p.id}${[6086, 20907, 5559, 12833].includes(p.id) ? ` ${p.args.join()}` : ""}`];
  return p.type === "if_open" || p.type === "if_close" || p.type === "if_events" ? [p.type] : [];
});
/** That these came in this order, whatever came between. */
function inOrder(news: string[], ...wanted: string[]) {
  let from = 0;
  for (const want of wanted) { const at = news.findIndex((what, i) => i >= from && what.startsWith(want)); assert.ok(at >= 0, `${want} after ${wanted[wanted.indexOf(want) - 1]} in\n${news.join("\n")}`); from = at + 1; }
}

test("Bob's shop as recorded: opened, a free hatchet, one bought and sold again", options, async () => {
  const { enter } = await town(), me = await enter("Ann"), player = rich(me, 10_000);
  me.news();
  await me.npc(BOB, "Trade");
  let news = me.news(), short = brief(news);
  inOrder(short, "sound 14375", "varp 301=-1", "items 1 all", "items 554 all", "script 8178", "if_open", "varc 1879=0", "if_events", "if_events", "script 9553");
  assert.ok(short.indexOf("varp 304=1") < short.indexOf("if_open") && short.includes("varp 305=554"));
  const first = of(news, "items").find((p) => p.container === AXES)!.slots, free = of(news, "items").find((p) => p.container === SAMPLES)!.slots;
  assert.deepEqual([first.length, free.length, free.every((s) => s.amount === 1)], [24, 6, true]);
  assert.deepEqual(of(news, "if_events").filter((e) => e.component >>> 16 === 1265).map((e) => [e.component, e.from, e.to, e.events]), [[component(FREE), 0, 6, 0x2000fe], [component(LIST), 0, 28, 0x2000fe]]);
  assert.deepEqual(of(news, "script").find((s) => s.id === 9553)!.args, [component("1265:8"), component("1265:216"), component("1265:9"), "Bob's Brilliant Axes", 21218]);
  assert.equal(player.facing, null);

  const line = lineOf(player, SAMPLES, BRONZE);
  await me.click(FREE, line);
  news = me.news();
  assert.deepEqual(texts(news), [], "no price for what is free");
  inOrder(brief(news), `varp 299=${SAMPLES}`, `script 12833 ${SAMPLES},${line}`);
  await me.click(TRADE);
  inOrder(brief(me.news()), "sound 9704", "varp 303=0", `items 554 ${line}:${BRONZE}x0`, `items 93 0:${BRONZE}x1`, "script 40", "script 6086 1,554,0,1", "script 6106");
  assert.deepEqual([player.backpack.count(BRONZE), money(player)], [1, [10_000, 0]]);

  const at = lineOf(player, AXES, ADAMANT);
  await me.click(LIST, at);
  news = me.news();
  assert.match(texts(news)[0], /one costs 3,340 coins/);
  const about = of(news, "varcs").at(-1)!;
  assert.deepEqual(about.numbers, [{ id: 1876, value: 32 }, { id: 1878, value: -1 }]);
  assert.match(about.texts.find((t) => t.id === 2356)!.value, /^<br>To work with it:<br><col=ff0000>Level \d+ Woodcutting<\/col>$/);
  await me.click(TRADE);
  inOrder(brief(me.news()), "sound 9182", "sound 9704", `items 1 ${at}:${ADAMANT}x1`, `items 93 1:${ADAMANT}x1`, `items 623 0:995x${10_000 - PRICE}`, `script 12833 1,${at}`, "script 40", `script 20907 1,-${PRICE}`, `script 5559 ${10_000 - PRICE}`, "varc 1879=2", "script 6086", "script 6104");
  assert.equal(stock(player, AXES, ADAMANT), 1);

  await me.click(SELL);
  inOrder(brief(me.news()), "varp 303=1", "varc 1879=2", "script 6083", "script 6106");
  await me.click(LIST, 0); // the bronze one: not bought here
  assert.deepEqual(texts(me.news()), []);
  await me.click(TRADE);
  assert.deepEqual(texts(me.news()), ["This shop doesn't buy that."]);
  await me.click(LIST, 1);
  assert.match(texts(me.news())[0], /the shop pays 100 coins/);
  await me.click(TRADE);
  short = brief(me.news());
  inOrder(short, "sound 9184", "sound 9189", "varp 300=-1", `items 1 ${at}:${ADAMANT}x2`, "items 93 1:-1x0", `items 623 0:995x${10_000 - PRICE + PAID}`, "script 40", `script 20907 1,${PAID}`, "script 5559", "varc 1879=0", "script 6083", "script 6106");
  assert.ok(!short.some((s) => s.startsWith("script 6086")));
  assert.deepEqual([stock(player, AXES, ADAMANT), kept(player).length, money(player)[0]], [2, 2, 10_000 - PRICE + PAID]); // only the free hatchet is missing
  await me.click(SELL); // a tab that is open already still draws itself: the client has changed its own variable
  assert.ok(brief(me.news()).includes("varp 303=1"));
  await me.click(CROSS);
  inOrder(brief(me.news()), "if_close", "varp 304=-1"); // the live game the other way round; `Screen.close` is the same for all windows
});

test("every shop of the list can be had: stock, keepers, quests and money", options, async () => {
  const { world: { data } } = await town(), taken = new Set<string>(), wrong: string[] = [];
  for (const { name, container, free, currency = 0, keepers, option, needs } of SHOPS) {
    const say = (what: string) => wrong.push(`${name}: ${what}`);
    if (!data.container(container)?.stock.length) say("no stock");
    if (free !== undefined && !data.container(free)?.stock.length) say("no free stock");
    if (!(Number.isInteger(currency) && currency >= 0 && currency <= 7)) say(`currency ${currency}`);
    if (needs?.quest && !data.quests.some((q) => q.name === needs.quest)) say(`no quest ${needs.quest}`);
    if (!keepers.length) say("nobody keeps it");
    for (const id of keepers) {
      const key = `${id} ${plainOption(option ?? "")}`, has = data.npc(id)?.options.filter(Boolean).map(plainOption) ?? [];
      if (taken.has(key)) say(`${key} twice`);
      taken.add(key);
      if (!has.some((o) => (option ? o === plainOption(option) : /trade|shop|goods|market/.test(o)))) say(`${id} has ${has.join()}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test("nobody gets rich between two shops: none sells for coins below what another pays", options, async () => {
  const { world, enter } = await town(), { player } = await enter("Ann"), { data } = world, cheapest = new Map<number, [number, string]>(), wrong: string[] = [];
  const visits = SHOPS.filter((s) => !s.currency).map((s) => new Visit(player, s));
  for (const visit of visits) for (const line of visit.slots("stock")) {
    if (!line?.amount) continue;
    const price = visit.price("stock", line.id), item = data.item(line.id)!, plain = item.noteTemplate >= 0 ? item.note : line.id;
    if (price >= 0 && price < (cheapest.get(plain)?.[0] ?? Infinity)) cheapest.set(plain, [price, visit.shop.name]);
  }
  assert.ok(cheapest.size > 500, `${cheapest.size} items`);
  for (const visit of visits) for (const [id, [price, where]] of cheapest) if (visit.wants(id) && visit.price("backpack", id) > price) wrong.push(`${data.item(id)!.name}: ${price} at ${where}, ${visit.shop.name} pays ${visit.price("backpack", id)}`);
  assert.deepEqual(wrong, []);
});

test("amounts: as many as asked, as there are, as fit and as can be paid, or nothing", options, async () => {
  const { enter } = await town(), me = await enter("Ann"), player = rich(me, 0);
  openShop(player, RUNES); me.news();
  await buy(me, RUNES, FIRE_RUNE, 3);
  assert.match(texts(me.news())[0], /don't have enough coins/);
  assert.equal(player.backpack.free, 28);
  rich(me, 50_000);
  let had = 0;
  for (const [option, amount] of [[1, 0], [2, 1], [3, 5], [4, 10], [5, 50], [6, 500], [7, 2100 - 566]]) { await buy(me, RUNES, FIRE_RUNE, option); assert.equal(player.backpack.count(FIRE_RUNE), had += amount, `option ${option}`); }
  assert.equal(stock(player, RUNES, FIRE_RUNE), 0);
  me.news(); await buy(me, RUNES, FIRE_RUNE);
  assert.match(texts(me.news())[0], /run out/);

  // the buttons go as far as it goes, and say so again when nothing changes
  const amount = () => player.vars.get(302);
  player.backpack.clear(); player.vars.setAll({ 4879: 0 }); rich(me, 5e6);
  openShop(player, AXES);
  await me.click("1265:69"); assert.equal(amount(), 1, "nothing is chosen");
  await buy(me, AXES, 1267, 1); // ten of them
  for (const [button, then] of [["1265:69", 2], ["1265:79", 7], ["1265:79", 10], ["1265:99", 9], ["1265:109", 4], ["1265:109", 1], ["1265:89", 10], ["1265:119", 1]] as const) { me.news(); await me.click(button); assert.equal(amount(), then, button); assert.ok(brief(me.news()).includes(`varp 302=${then}`)); }
  player.backpack.add(LOGS, 25);
  await me.click("1265:89"); assert.equal(amount(), 3, "as many as fit");
  await me.click(TRADE);
  assert.deepEqual([player.backpack.count(1267), stock(player, AXES, 1267)], [3, 7]);
  me.news(); await buy(me, AXES, ADAMANT);
  assert.match(texts(me.news())[0], /enough free space/);
  assert.equal(stock(player, AXES, ADAMANT), 2);
});

test("pouch and backpack pay together, and a sale goes where there is room", options, async () => {
  const { enter } = await town(), me = await enter("Ann"), player = rich(me, 3000);
  player.backpack.add(COINS, 500);
  openShop(player, AXES);
  await buy(me, AXES, ADAMANT);
  assert.deepEqual([money(player), player.backpack.count(ADAMANT)], [[0, 160], 1]);
  player.coinPouch.add(COINS, MAX_AMOUNT - 30);
  await me.click(SELL); await sell(me, ADAMANT);
  assert.deepEqual(money(player), [MAX_AMOUNT, 160 + 70]);
  player.backpack.add(COINS, MAX_AMOUNT - 230 - 50); player.backpack.add(ADAMANT);
  await me.click(SELL); me.news(); await sell(me, ADAMANT);
  assert.match(texts(me.news())[0], /no room for so many coins/);
  assert.equal(player.backpack.count(ADAMANT), 1);
});

test("coins come out of the pouch by the button under the backpack, as many as there are and fit", options, async () => {
  const { enter } = await town(), me = await enter("Ann"), player = rich(me, 1000), ask = async (value: number) => { await me.click("1473:10", 4865, 3); await me.send({ type: "resume_number", value }); };
  await ask(300); assert.deepEqual(money(player), [700, 300]);
  for (const value of [0, -5]) { await ask(value); assert.deepEqual(money(player), [700, 300]); }
  await me.click("1473:10", 4865, 3); await me.send({ type: "walk", x: AT.x + 1, y: AT.y }); await me.send({ type: "resume_number", value: 5 });
  assert.deepEqual(money(player), [700, 300], "walked off");
  player.backpack.add(COINS, MAX_AMOUNT - 400); await ask(500);
  assert.deepEqual(money(player), [600, MAX_AMOUNT]);
  player.backpack.clear(); await ask(MAX_AMOUNT); assert.deepEqual(money(player), [0, 600]);
  me.news(); await me.click("1473:10", 4865, 3); assert.deepEqual(texts(me.news()), ["Your money pouch is empty."]);
  rich(me, 5); player.backpack.clear(); player.backpack.add(LOGS, 28); await ask(5);
  assert.deepEqual(money(player), [5, 0]);
});

test("other money: TokKul is only a number, and trade sticks lie in the backpack", options, async () => {
  const { enter } = await town(), me = await enter("Ann"), { player } = me, { data } = player.world;
  player.vars.set(TOKKUL, 1e6);
  openShop(player, OBSIDIAN);
  const { id } = data.container(OBSIDIAN)!.stock[0], visit = new Visit(player, SHOPS.find((s) => s.container === OBSIDIAN)!), price = visit.price("stock", id);
  assert.ok(price > 0);
  await buy(me, OBSIDIAN, id);
  assert.deepEqual([player.backpack.count(id), player.vars.get(TOKKUL)], [1, 1e6 - price]);
  await me.click(SELL); me.news(); await sell(me, id);
  const back = visit.price("backpack", id);
  assert.deepEqual([player.backpack.count(id), player.vars.get(TOKKUL)], [0, 1e6 - price + back]);
  assert.match(texts(me.news()).at(-1)!, /TokKul/);

  const sticks = SHOPS.find((s) => s.currency === 1)!, first = data.container(sticks.container)!.stock[0].id;
  player.backpack.add(6306, 10_000);
  openShop(player, sticks.container);
  await buy(me, sticks.container, first);
  assert.ok(player.backpack.count(first) === 1 && player.backpack.count(6306) < 10_000);
  assert.ok(!new Visit(player, SHOPS.find((s) => s.container === GENERAL)!).wants(6306), "money is not bought");
});

test("notes are bought as what they stand for; some things by nobody", options, async () => {
  const { enter } = await town(), me = await enter("Ann"), { player } = me, { data } = player.world;
  player.backpack.add(NOTED_LOGS, 700); player.backpack.add(LOGS, 2);
  openShop(player, GENERAL);
  await me.click(SELL);
  await sell(me, NOTED_LOGS, 6); await sell(me, LOGS, 7);
  assert.deepEqual([player.backpack.count(NOTED_LOGS), player.backpack.count(LOGS), stock(player, GENERAL, LOGS)], [200, 0, 502]);
  await me.click(BUY); await me.click(LIST, data.container(GENERAL)!.stock.length, 3);
  assert.equal(player.backpack.count(LOGS), 5, "and they come back as logs");

  const visit = new Visit(player, SHOPS.find((s) => s.container === GENERAL)!), bound = [...Array(5000).keys()].find((id) => data.item(id)?.untradeable && data.item(id)!.name)!;
  assert.ok(visit.wants(WHIP) && visit.wants(BRONZE));
  for (const id of [bound, 1038, COINS, 31337, 34338]) assert.ok(!visit.wants(id), data.item(id)?.name);
  player.backpack.slots[20] = { id: WHIP, amount: 1, vars: [1] };
  assert.ok(!visit.wants(WHIP), "what it is like would be lost");
});

test("a general store gives a slot to what players sell, as long as it has one, and forgets it again", options, async (t) => {
  let now = START; t.mock.method(Date, "now", () => now);
  const { enter } = await town(), me = await enter("Ann"), { player } = me, { data } = player.world, normal = data.container(GENERAL)!.stock.length, { size } = data.container(GENERAL)!;
  rich(me);
  for (const id of [LOGS, RAW_CHICKEN, BRONZE]) player.backpack.add(id);
  openShop(player, GENERAL);
  await me.click(SELL);
  for (const id of [LOGS, RAW_CHICKEN]) await sell(me, id);
  await me.click(BUY); me.news();
  await me.click(LIST, normal); await me.click(TRADE); // the logs: none left
  assert.equal(player.backpack.count(LOGS), 1);
  assert.ok(brief(me.news()).includes(`items 3 ${normal}:-1x0`));
  await me.click(LIST, normal + 1, 2);
  assert.equal(player.backpack.count(RAW_CHICKEN), 1, "which has not moved");

  player.backpack.clear();
  const others = [...Array(3000).keys()].filter((id) => new Visit(player, SHOPS.find((s) => s.container === GENERAL)!).wants(id) && data.item(id)!.noteTemplate < 0 && data.item(id)!.stackability === 0 && lineOf(player, GENERAL, id) < 0).slice(0, size - normal + 1);
  await me.click(SELL);
  for (const id of others) { player.backpack.add(id); await me.click(SELL); await sell(me, id); }
  assert.deepEqual(player.backpack.items.map((s) => s.id), [others.at(-1)], "the last one found no place");
  assert.equal(kept(player).length, size - normal + 1);
  now += MINUTE; await me.click(CROSS); openShop(player, GENERAL);
  await me.click(CROSS);
  now += 60 * MINUTE; openShop(player, GENERAL);
  assert.deepEqual(kept(player), [], "nothing is remembered of what is normal again");
});

test("stock comes back by the minute, at midnight, with the window open or closed, and while the player is away", options, async (t) => {
  let now = START; t.mock.method(Date, "now", () => now);
  const { enter, leave, tick } = await town(), me = await enter("Ann"), player = rich(me), hatchet = 1267;
  openShop(player, AXES);
  await buy(me, AXES, hatchet, 4);
  assert.equal(stock(player, AXES, hatchet), 0);
  now += MINUTE; me.news(); await tick(6);
  const each = stock(player, AXES, hatchet);
  assert.ok(each > 0 && each < 10, `${each} a minute`);
  inOrder(brief(me.news()), `items 1 ${lineOf(player, AXES, hatchet)}:${hatchet}x${each}`, "script 6086", "script 6106");
  await me.click(CROSS);
  now += MINUTE; await tick(6);
  assert.equal(stock(player, AXES, hatchet), each, "nobody looks");
  openShop(player, AXES);
  assert.equal(stock(player, AXES, hatchet), 2 * each);
  player.backpack.clear(); await buy(me, AXES, ADAMANT);
  await leave(me.session);
  now += 100 * MINUTE;
  const again = (await enter("Ann")).player;
  assert.equal(stock(again, AXES, ADAMANT), 1);
  openShop(again, AXES);
  assert.deepEqual([stock(again, AXES, ADAMANT), kept(again)], [2, []]);

  // by days: feathers in one, runes in seven
  const bob = await enter("Bob"), feathers = { name: "Feathers", container: RUNES, restock: { days: 1, items: [FIRE_RUNE] } }, rune = { ...feathers, restock: { days: 7, items: [FIRE_RUNE] } };
  for (const [shop, days] of [[feathers, 1], [rune, 7]] as const) {
    now = START; bob.player.counters.clear(); bob.player.backpack.clear(); bob.player.coinPouch.clear(); rich(bob); bob.player.vars.setAll({ 4879: 0 });
    openShop(bob.player, shop); await buy(bob, RUNES, FIRE_RUNE, 7);
    assert.equal(stock(bob.player, RUNES, FIRE_RUNE), 0);
    const later = (time: number) => { now = time; new Visit(bob.player, shop); return stock(bob.player, RUNES, FIRE_RUNE); };
    assert.equal(later(START + 11 * 60 * MINUTE), 0, "not before midnight");
    assert.equal(later(START + DAY / 2), 2100 / days);
    assert.equal(later(START + DAY), 2100 / days, "once a day");
    assert.equal(later(START + 10 * DAY), 2100);
    assert.deepEqual(kept(bob.player), []);
  }
  now = START; openShop(player, AXES); // a clock that was set back does no harm
});

test("each player has a stock of their own: two buy the last one in the same tick", options, async () => {
  const { world, enter, tick } = await town(), both = [await enter("Ann"), await enter("Bob")];
  for (const me of both) { rich(me); openShop(me.player, AXES); await buy(me, AXES, ADAMANT); }
  for (const me of both) world.receive(me.session, { type: "if_button", component: component(LIST), child: lineOf(me.player, AXES, ADAMANT), item: -1, option: 2 });
  await tick();
  for (const { player } of both) assert.deepEqual([player.backpack.count(ADAMANT), stock(player, AXES, ADAMANT), money(player)[0]], [2, 0, 1e6 - 2 * PRICE]);
});

test("whatever takes a player away closes the shop, and then nothing can be bought", options, async () => {
  const { world, enter, tick, leave } = await town(), other = await enter("Bob"), FAR = { x: 3222, y: 3222, plane: 0 };
  const ways: Record<string, (me: Me) => unknown> = {
    cross: (me) => me.click(CROSS),
    escape: (me) => me.send({ type: "close_modal", groups: [1265] }),
    walk: (me) => me.send({ type: "walk", x: AT.x + 1, y: AT.y }),
    "a step nobody clicked for": async (me) => { me.player.route.push(...world.route(me.player, AT.x + 1, AT.y)); await tick(2); },
    "talking to somebody": (me) => me.npc(BOB),
    teleport: async (me) => { world.teleport(me.player, FAR); await tick(6); },
    "another window there": (me) => me.player.screen.openModal(1251, "1477:781"),
    death: (me) => world.combat.harm(me.player, 1e6),
    logout: (me) => leave(me.session),
    "entering elsewhere": (me) => enter(me.player.name),
  };
  let n = 0;
  for (const [how, go] of Object.entries(ways)) {
    const me = await enter(`Way${n++}`), player = rich(me);
    openShop(player, AXES); await tick();
    await me.click(LIST, lineOf(player, AXES, ADAMANT));
    assert.ok(isOpen(me), how);
    await go(me);
    assert.deepEqual([304, 305, 306].map((id) => player.vars.get(id)), [-1, -1, -1], how);
    assert.ok(!isOpen(me), how);
    world.receive(me.session, { type: "if_button", component: component(TRADE), child: 0xffff, item: -1, option: 1 }); await tick();
    assert.deepEqual([player.backpack.count(ADAMANT), kept(player)], [0, []], how);
  }
  // brought away, and the click comes before anybody has noticed
  const me = other, player = rich(me);
  openShop(player, AXES); await tick(); await me.click(LIST, lineOf(player, AXES, ADAMANT));
  world.teleport(player, FAR); await me.click(TRADE);
  assert.deepEqual([player.backpack.count(ADAMANT), isOpen(me)], [0, false]);
});

test("a dear deal is asked about first, and only a yes to the same one counts", options, async () => {
  const { enter } = await town(), me = await enter("Ann"), player = rich(me), { vars } = player, hidden = (layer: ComponentName) => of(me.news(), "if_hide").filter((p) => p.component === component(layer)).at(-1)?.hidden;
  assert.deepEqual([vars.get(4879), vars.get(4878), vars.bit(987)], [100_000, 30_000, 1]);
  vars.setAll({ 4879: PRICE, 4878: PAID });
  openShop(player, AXES); await me.click(LIST, lineOf(player, AXES, ADAMANT));
  const have = () => player.backpack.count(ADAMANT), ask = async () => { await me.click(LIST, lineOf(player, AXES, ADAMANT)); await me.click("1265:89"); me.news(); await me.click(TRADE); };
  await ask();
  const news = me.news();
  assert.match(of(news, "if_text").find((p) => p.component === component("1265:155"))!.text, /more than 3,340 coins\.<br>/);
  assert.ok(of(news, "if_hide").some((p) => p.component === component("1265:150") && !p.hidden));
  for (const button of ["1265:161", "1265:151"] as const) { await me.click(button); assert.deepEqual([have(), hidden("1265:150")], [0, true], button); await ask(); }
  await me.click(SELL); // another click ends it
  assert.equal(hidden("1265:150"), true);
  await me.click("1265:170"); assert.equal(have(), 0, "yes to nothing");
  await me.click(BUY); await ask();
  player.coinPouch.remove(COINS, 1e6 - PRICE); // too poor meanwhile
  await me.click("1265:170");
  assert.deepEqual([have(), texts(me.news())], [0, ["Something has changed meanwhile. Look at it again first."]]);
  rich(me); await ask(); player.backpack.add(LOGS, 27);
  await me.click("1265:170"); assert.equal(have(), 0, "only one would fit now");
  player.backpack.clear(); await ask();
  await me.click("1265:170");
  assert.deepEqual([have(), hidden("1265:150")], [2, true]);

  await me.click(SELL); await sell(me, ADAMANT, 7);
  assert.ok(of(me.news(), "if_hide").some((p) => p.component === component("1265:175") && !p.hidden));
  player.backpack.swap(0, 5); // moved while it was asked
  await me.click("1265:195"); assert.equal(have(), 2);
  await me.click(SELL); await sell(me, ADAMANT, 7); await me.click("1265:195");
  assert.equal(have(), 0);

  await me.click(BUY); vars.set(4879, 1);
  await buy(me, AXES, ADAMANT);
  await me.send({ type: "walk", x: AT.x + 1, y: AT.y });
  assert.deepEqual([have(), isOpen(me)], [0, false], "walked off");
  vars.set(4879, 0); openShop(player, AXES); await buy(me, AXES, ADAMANT);
  assert.equal(have(), 1, "0 asks for nothing");
});

test("a yes counts also when stock came back while it was asked, for as many as were asked about", options, async (t) => {
  let now = START; t.mock.method(Date, "now", () => now);
  const { enter, tick } = await town(), me = await enter("Ann"), player = rich(me), pickaxe = player.world.data.container(AXES)!.stock.find((s) => s.amount >= 10)!, { id, amount } = pickaxe;
  openShop(player, AXES);
  await buy(me, AXES, id, 3);
  player.vars.set(4879, 1);
  await buy(me, AXES, id, 7);
  now += MINUTE; await tick(6);
  assert.equal(stock(player, AXES, id), amount - 4, "one came back");
  await me.click("1265:170");
  assert.deepEqual([player.backpack.count(id), stock(player, AXES, id)], [amount, 1]);
});

test("free samples come back at midnight, so that nobody lives on selling them", options, async (t) => {
  let now = START; t.mock.method(Date, "now", () => now);
  const { enter } = await town(), me = await enter("Ann"), { player } = me, take = async () => { openShop(player, GENERAL); for (let slot = 0; slot < 4; slot++) await me.click(FREE, slot, 2); return player.backpack.items.length; };
  assert.equal(await take(), 4);
  await me.click(SELL);
  for (let slot = 0; slot < 4; slot++) await me.click(LIST, slot, 2);
  assert.ok(player.backpack.free === 28 && money(player)[0] > 0);
  now += 11 * 60 * MINUTE; assert.equal(await take(), 0);
  now = START + DAY / 2; assert.equal(await take(), 4);
});

test("there are as many battlestaves as the window can show", options, async () => {
  const { enter } = await town(), me = await enter("Ann"), player = rich(me), shown = (of: number, varbit: number) => of - player.vars.bit(varbit);
  player.vars.set(4879, 0);
  for (const [container, varbit, of] of [[734, 30004, 16], [418, 30113, 20]] as const) {
    const staff = 1392, have = () => stock(player, container, staff);
    player.backpack.clear(); openShop(player, container);
    assert.deepEqual([shown(of, varbit), new Visit(player, SHOPS.find((s) => s.container === container)!).slots("stock").find((s) => s?.id === staff)!.amount], [of, of]);
    await buy(me, container, staff, 3); assert.deepEqual([have(), shown(of, varbit)], [of - 5, of - 5]);
    await buy(me, container, staff, 7); assert.deepEqual([player.backpack.count(staff), have(), shown(of, varbit)], [of, 0, 0]);
    await me.click(CROSS);
  }
});

test("a trader that we know nothing of says so; a file of its own, other stock and a refusal come first", options, async () => {
  const GERRANT = 558, DIANGO = 970, KEEPER = 520, near = { x: AT.x + 1, y: AT.y, plane: 0 };
  let refuse: string | undefined = "Not today.", own = 0;
  const { enter } = await town((game) => {
    for (const id of [DIANGO, GERRANT]) game.npcSpawn({ id, ...near });
    game.npcSpawn({ id: KEEPER, x: AT.x, y: AT.y + 1, plane: 0 });
    game.onNpc(GERRANT, "Trade", () => { own++; });
    game.shop(GENERAL, { refuses: () => refuse, stock: () => 34 });
    assert.throws(() => game.shop(GENERAL, {}), /shop 3/);
  }), me = await enter("Ann"), { player } = me;
  me.news();
  await me.npc(DIANGO, "Trade");
  assert.match(texts(me.news()).join(), /has nothing to sell at the moment/);
  await me.npc(GERRANT, "Trade");
  assert.deepEqual([own, isOpen(me)], [1, false]);
  await me.npc(KEEPER, "Trade"); await me.talk();
  assert.match(me.heard(), /Not today/);
  assert.ok(!isOpen(me));
  refuse = undefined;
  await me.npc(KEEPER, "Trade");
  assert.deepEqual([isOpen(me), player.vars.get(304), player.vars.get(305)], [true, 34, 553]);
  assert.throws(() => openShop(player, 99_999), /no shop with container/);
});
