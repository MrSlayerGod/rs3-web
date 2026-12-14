import { buyPrice, mostToBuy, mostToSell, NOT_FOR_SALE, restocked, sellPrice } from "../../rs3-mechanics/src/shops.ts";
import { Container, MAX_AMOUNT, type Item } from "./container.ts";
import { definitions } from "./definitions.ts";
import type { Player } from "./player.ts";

/**
 * What a shop has, buys and sells. What is sold, how many of it and at what price is in the cache; data/rs3/wiki/shops.json says
 * only who keeps which shop. Each player has a stock of their own (wiki "Shop" revision 37329109, DOCUMENTED), kept in their
 * counters, so that coins, items and stock are always saved together. content/shop.ts has the window.
 */
export interface Shop {
  name: string;
  /** what is sold, and what is given away: containers of the cache */
  container: number; free?: number;
  /** a number of CURRENCIES, 0 for coins */
  currency?: number;
  /** what comes back at midnight (UTC), all of it over so many days; without `items` that is everything */
  restock?: { days: number; items?: readonly number[] };
}
/** `option`: only where the keeper has more than one shop; `needs`: what has to be done for the shop itself, not for the way there. */
export interface ShopRecord extends Shop { keepers: readonly number[]; option?: string; needs?: { quest?: string }; page?: string; read?: number }
export const SHOPS = definitions<ShopRecord>("wiki/shops");

/** UNRESOLVED how fast free samples come back. Ours do at midnight: by the minute one could sell them in the same general store without end. */
const SAMPLES_RESTOCK = { days: 1 };
const MINUTE_MS = 60_000, DAY = 24 * 60;
export const minuteNow = () => Math.floor(Date.now() / MINUTE_MS);

// --- stock

/**
 * The counters of a player have what differs from the normal stock, "shop 1:1357", and the minute for which that is right,
 * "shop 1 at". So time goes on for a shop while nobody looks, also while the player is away [I], and a stock that is normal
 * again leaves nothing behind.
 */
const lines = (container: number) => `shop ${container}:`, since = (container: number) => `shop ${container} at`;

/** One container of a shop as a player finds it: the lines of the normal stock, also those that are sold out, then what they sold here themselves. */
class Shelf {
  readonly items: Container;
  private readonly player: Player;
  private readonly normal: ReadonlyMap<number, number>;
  private readonly restock: Shop["restock"];

  constructor(player: Player, container: number, restock?: Shop["restock"]) {
    const { size, stock } = player.world.data.container(container)!;
    this.player = player; this.restock = restock;
    this.normal = new Map(stock.map(({ id, amount }) => [id, id === STAFF ? Math.min(amount, STAFFS_SOLD[container]?.of ?? amount) : amount]));
    this.items = new Container(container, size, player.world.data, (packet) => player.send(packet));
    this.passTime();
    const sold = this.counted().map(([id]) => id).filter((id) => !this.normal.has(id));
    [...this.normal.keys(), ...sold].slice(0, size).forEach((id, slot) => { this.items.slots[slot] = { id, amount: this.kept(id) }; }); // not with `add`: it knows no lines with nothing in them
  }

  private counted() {
    const start = lines(this.items.id);
    return [...this.player.counters].flatMap(([name, amount]) => (name.startsWith(start) ? [[Number(name.slice(start.length)), amount] as const] : []));
  }
  private normally(id: number) { return this.normal.get(id) ?? 0; }
  private kept(id: number) { return this.player.counters.get(lines(this.items.id) + id) ?? this.normally(id); }
  private keep(id: number, amount: number) {
    const { counters } = this.player, name = lines(this.items.id) + id, at = since(this.items.id);
    if (amount === this.normally(id)) counters.delete(name); else counters.set(name, amount);
    if (!this.counted().length) counters.delete(at); else if (!counters.has(at)) counters.set(at, minuteNow());
  }

  /** Changes what is in a slot, and what is kept of it. What players sold here goes when the last one does; its slot stays empty then, as a click names nothing but a slot. */
  put(slot: number, id: number, amount: number) {
    this.items.set(slot, amount || this.normal.has(id) ? { id, amount } : null);
    this.keep(id, amount);
  }

  /** Lets the time since the last look do its work. Returns whether anything is different now. */
  refill(): boolean {
    this.passTime();
    const changed = this.items.slots.flatMap((item, slot) => (item && item.amount !== this.kept(item.id) ? [{ slot, id: item.id }] : []));
    for (const { slot, id } of changed) this.put(slot, id, this.kept(id));
    return changed.length > 0;
  }
  private passTime() {
    const { counters } = this.player, at = since(this.items.id), now = minuteNow(), before = counters.get(at);
    if (before === undefined || before === now) return;
    const days = Math.max(0, Math.floor(now / DAY) - Math.floor(before / DAY)), { restock } = this;
    for (const [id, amount] of this.counted()) {
      const normal = this.normally(id), daily = restock && amount < normal && (!restock.items || restock.items.includes(id));
      this.keep(id, daily ? Math.min(normal, amount + days * Math.ceil(normal / restock.days)) : restocked(amount, normal, now - before));
    }
    if (counters.has(at)) counters.set(at, now);
  }
}

// --- money

/** `varp`: it is only a number; `item`: it lies in the backpack. [C: client script 12750, and most names from enum 1442] */
type Currency = { one: string; many: string } & ({ varp: number } | { item: number });
const COINS = 995;
export const CURRENCIES: readonly Currency[] = [
  { one: "coin", many: "coins", item: COINS }, { one: "trade stick", many: "trade sticks", item: 6306 }, { one: "TokKul", many: "TokKul", varp: 6526 }, { one: "piece of eight", many: "pieces of eight", varp: 6527 },
  { one: "magic bean", many: "magic beans", item: 31337 }, { one: "zemomark", many: "zemomarks", item: 34338 }, { one: "chime", many: "chimes", varp: 6528 }, { one: "taijitu", many: "taijitu", varp: 6529 },
];
const MONEY = CURRENCIES.flatMap((c) => ("item" in c ? [c.item] : []));
export const priceText = (amount: number, currency = 0) => `${amount.toLocaleString("en")} ${CURRENCIES[currency][amount === 1 ? "one" : "many"]}`;

/** What a player pays from and is paid into. Coins come out of the pouch first [C], then out of the backpack [I], and go into the pouch as long as it has room. */
function purseOf({ backpack, coinPouch, vars }: Player, currency: number) {
  const kind = CURRENCIES[currency];
  if ("varp" in kind) {
    const { varp } = kind, count = vars.get(varp);
    return { count, room: MAX_AMOUNT - count, take: (n: number) => vars.set(varp, count - n), give: (n: number) => vars.set(varp, count + n) };
  }
  const { item } = kind, places = item === COINS ? [coinPouch, backpack] : [backpack];
  return {
    count: places.reduce((sum, c) => sum + c.count(item), 0), room: places.reduce((sum, c) => sum + c.space(item), 0),
    take(n: number) { for (const c of places) { const part = Math.min(n, c.count(item)); if (part) c.remove(item, part); n -= part; } },
    give(n: number) { for (const c of places) n -= c.add(item, n); },
  };
}

// --- dealing

/** Where the item is that a deal is about. */
export type From = "stock" | "free" | "backpack";
export interface Offer { amount: number; /** of one */ price: number; total: number }
export interface Deal extends Offer { player: Player; shop: Shop; from: From; item: number }
/** Hears of every deal, for tests that count the money. */
export const onDeal = new Set<(deal: Deal) => void>();

/** A list of partyhats and the like, and a param that bonds and the like have. UNRESOLVED: that shops don't buy those. */
const NEVER_BOUGHT = 924, KEPT = 3759;
const GENERAL_STORES = 921;
/**
 * The window shows no amount of battlestaves (noted ones) but these numbers less a varbit of those sold [C: client script 6093]. So there are never
 * more of them to begin with: Haf has 31 in the cache, but sells 16 (wiki "Haf's Battlestaves" revision 37335707, DOCUMENTED).
 */
const STAFF = 1392, STAFFS_SOLD: Record<number, { varbit: number; of: number }> = { 734: { varbit: 30004, of: 16 }, 418: { varbit: 30113, of: 20 }, 419: { varbit: 30113, of: 20 } };

/** One player at one shop. The words are ours. */
export class Visit {
  readonly shop: Shop;
  private readonly stock: Shelf;
  private readonly free: Shelf | null;
  private readonly player: Player;

  /** `container`: the one that this player finds there, which can depend on what they have done. */
  constructor(player: Player, shop: Shop, container = shop.container) {
    this.player = player;
    this.shop = { ...shop, container };
    this.stock = new Shelf(player, container, shop.restock);
    this.free = shop.free === undefined ? null : new Shelf(player, shop.free, SAMPLES_RESTOCK);
  }

  private containerAt(from: From) { return from === "backpack" ? this.player.backpack : this[from]?.items; }
  slots(from: From): readonly (Item | null)[] { return this.containerAt(from)?.slots ?? []; }
  /** The container's number in the cache, or undefined when the shop gives nothing away. */
  containerOf(from: From) { return this.containerAt(from)?.id; }
  private get currency() { return this.shop.currency ?? 0; }
  /** A note is bought as what it stands for, and arrives as that (wiki "General stores" revision 37310024, DOCUMENTED). */
  private plain(id: number) { const item = this.player.world.data.item(id); return item && item.noteTemplate >= 0 ? item.note : id; }

  price(from: From, id: number) {
    const { world: { data }, vars } = this.player, item = data.item(this.plain(id));
    if (from === "free") return 0;
    return item ? (from === "stock" ? buyPrice : sellPrice)(item, { container: this.shop.container, currency: this.currency }, { listed: data.listed, bit: (varbit) => vars.bit(varbit) }) : NOT_FOR_SALE;
  }
  /** How many of it one click can move. */
  most(from: From, { id, amount }: Item) {
    const { backpack } = this.player, price = this.price(from, id);
    return from === "backpack" ? mostToSell(backpack.count(id), price) : mostToBuy(amount, backpack.space(id), price);
  }

  /** Where in the stock something goes that the player sells, or -1: to what is there of it, also as notes, or in a general store to an empty slot. */
  private lineFor(plain: number) {
    const { slots } = this.stock.items, at = slots.findIndex((s) => s && this.plain(s.id) === plain);
    return at < 0 && this.player.world.data.listed(GENERAL_STORES, this.shop.container) === 1 ? slots.indexOf(null) : at;
  }
  /** Whether the shop buys it: a general store nearly everything, the others what they sell; free samples don't count [C]. */
  wants(id: number) {
    const { world: { data }, backpack } = this.player, plain = this.plain(id), item = data.item(plain);
    if (!item || item.untradeable || item.params[KEPT] || data.listed(NEVER_BOUGHT, plain) === 1 || MONEY.includes(plain)) return false;
    return !backpack.slots.some((s) => s?.id === id && s.vars) && this.lineFor(plain) >= 0; // what such an item is like would be lost
  }

  /** What a deal would come to, or why there is none: up to `wanted`, and less when there is less. Changes nothing. */
  offer(from: From, slot: number, id: number, wanted: number): Offer | string {
    const { backpack } = this.player, item = this.slots(from)[slot], money = CURRENCIES[this.currency].many, selling = from === "backpack";
    if (item?.id !== id) return "That isn't there any more.";
    if (!item.amount) return "The shop has run out of that. Come back later.";
    if (selling && !this.wants(id)) return "This shop doesn't buy that.";
    const price = this.price(from, id);
    if (!selling && price === NOT_FOR_SALE) return "That isn't for sale.";
    if (!selling && !backpack.space(id)) return "You don't have enough free space in your backpack.";
    const amount = Math.min(wanted, this.most(from, item)), total = price * amount, purse = purseOf(this.player, this.currency);
    if (amount < 1) return "Nobody could pay for that.";
    if (!selling) return purse.count < total ? `You don't have enough ${money}: that costs ${priceText(total, this.currency)}.` : { amount, price, total }; // buys nothing then, also for "All": nobody is to empty their purse by a slip [U]
    if ((this.stock.items.slots[this.lineFor(this.plain(id))]?.amount ?? 0) + amount > MAX_AMOUNT) return "The shop has no room for more of that.";
    return purse.room < total ? `You have no room for so many ${money}.` : { amount, price, total };
  }

  /** Moves items one way and money the other: everything or nothing, with no wait in between. Whatever was seen before, this looks again. */
  deal(from: From, slot: number, id: number, wanted: number): Offer | string {
    const { player } = this, offer = this.offer(from, slot, id, wanted);
    if (typeof offer === "string") return offer;
    const { amount, total } = offer, purse = purseOf(player, this.currency);
    if (from === "backpack") {
      const plain = this.plain(id), line = this.lineFor(plain), there = this.stock.items.slots[line];
      if (!player.backpack.remove(id, amount, slot)) player.backpack.remove(id, amount);
      this.stock.put(line, there?.id ?? plain, (there?.amount ?? 0) + amount);
      purse.give(total);
    } else {
      purse.take(total);
      this[from]!.put(slot, id, this.slots(from)[slot]!.amount - amount);
      player.backpack.add(id, amount);
    }
    for (const hear of onDeal) hear({ ...offer, player, shop: this.shop, from, item: id });
    return offer;
  }

  /** Lets time pass for all that is here; returns whether anything has changed. */
  refill() { const stock = this.stock.refill(), free = this.free?.refill() ?? false; return stock || free; }
  sendAll() { this.tellStaffs(); this.stock.items.sendAll(); this.free?.items.sendAll(); }
  /** Sends what a deal has changed, before the scripts that draw it. */
  tell() {
    this.tellStaffs();
    for (const c of [this.stock.items, this.free?.items, this.player.backpack, this.player.coinPouch]) c?.tell();
  }
  private tellStaffs() {
    const sold = STAFFS_SOLD[this.shop.container], line = sold && this.slots("stock").find((s) => s?.id === STAFF);
    if (line) this.player.vars.setBit(sold.varbit, Math.max(0, sold.of - line.amount));
  }
}
