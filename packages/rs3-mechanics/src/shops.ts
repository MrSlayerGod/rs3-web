/**
 * What shops ask and pay, revision 952. [C] The client works the prices out by itself, so these are its scripts 2720
 * (buying) and 6077 (selling), step by step and cut off where they are, and 6074 for how many at once.
 * test/shopPrices.test.ts of rs3-server runs the scripts beside them.
 */

/** An item as it is without a note: the lists of exceptions and the params know no notes. */
export interface Goods { id: number; price: number; params: Readonly<Record<number, number | string>> }
export interface Till { container: number; /** 0 coins, 2 TokKul, 4 beans, 5 zemomarks, 6 chimes; the others have no prices of their own */ currency: number }
/** `listed` is a number in a list of the cache, `bit` a varbit of the player. */
export interface Asked { listed(list: number, key: number): number | undefined; bit(varbit: number): number }

const MOST = 0x7fffffff;
/** The price of what a shop shows but does not sell. */
export const NOT_FOR_SALE = MOST;
/** Most of a kind that one sale takes. */
export const MOST_SOLD = 500;

const TOKKUL = 2, BEANS = 4, ZEMOMARKS = 5, CHIMES = 6;
const BUY = 733, BUY_TOKKUL = 731, BUY_BEANS = 3295, SELL = 1441, SELL_TOKKUL = 732; // lists of exceptions
const DUTY_FREE = 41, DUTY_FREE_PRICES = 11498;
const MAZCAB = 786, MAZCAB_PRICES = 10219, MAZCAB_DISCOUNT = 28740;
const HEATHERVEIN_GROCER = 1016, HEATHERVEIN_FISH = 1017;
const CAPE = 258, TRIMMED_CAPE = 259, MASTER_CAPE = 4244, CAPE_PRICE = 99_000, MASTER_CAPE_PRICE = 120_000;
/** Smithed things cost ten times their value. */
const SMITHED = 7801;
const GE_CATEGORY = 2195, UNPAID_CATEGORY = 35;
/** Percent of an item's value that a shop pays. */
const PART = 30, CHIMES_PART = 11422, CHIMES_UPGRADE = 33145, CHIMES_MORE_PART = 11746, CHIMES_MORE = 11747;

const part = (value: number, percent: number) => Math.trunc((value * percent) / 100);
const param = (item: Goods, id: number) => Number(item.params[id] ?? 0);

/** What one costs. Who sells free samples doesn't ask. Can be more than anyone can pay, and then `mostToBuy` is 0. */
export function buyPrice(item: Goods, { container, currency }: Till, { listed, bit }: Asked): number {
  const exception = (list: number) => listed(list, item.id) ?? 0;
  const own = currency === TOKKUL ? exception(BUY_TOKKUL) : currency === BEANS ? exception(BUY_BEANS) : 0;
  if (own > 0) return own;
  if (container !== DUTY_FREE && exception(BUY) > 0) return exception(BUY);
  if (param(item, CAPE) === 1 || param(item, TRIMMED_CAPE) === 1) return param(item, MASTER_CAPE) === 1 ? MASTER_CAPE_PRICE : CAPE_PRICE;
  if (container === MAZCAB) { const full = exception(MAZCAB_PRICES); return full - part(full, bit(MAZCAB_DISCOUNT)) || NOT_FOR_SALE; }
  if (container === DUTY_FREE) return listed(DUTY_FREE_PRICES, item.id) ?? NOT_FOR_SALE;
  let price = item.price;
  if (currency === TOKKUL) price = part(price, 150);
  if (param(item, SMITHED) > 0) price *= 10;
  if (container === HEATHERVEIN_GROCER) price = part(price, 250);
  if (container === HEATHERVEIN_FISH) price = part(price, 200);
  return Math.max(1, price);
}

/** What the shop pays for one. Whether it wants it at all is another question. */
export function sellPrice(item: Goods, { container, currency }: Till, { listed, bit }: Asked): number {
  const tokkul = currency === TOKKUL ? listed(SELL_TOKKUL, item.id) ?? -1 : -1, exception = listed(SELL, item.id) ?? 0;
  if (tokkul !== -1) return tokkul;
  if (exception > 0) return exception;
  let percent = PART, more = 0;
  if (currency === CHIMES) {
    percent = (listed(CHIMES_PART, bit(CHIMES_UPGRADE)) ?? 0) + Math.max(0, listed(CHIMES_MORE_PART, container) ?? 0);
    more = Math.max(0, listed(CHIMES_MORE, container) ?? 0);
  }
  if (currency === ZEMOMARKS && param(item, GE_CATEGORY) === UNPAID_CATEGORY) percent = 0;
  if (container === HEATHERVEIN_GROCER) percent = 70;
  if (container === HEATHERVEIN_FISH) percent = 60;
  return Math.max(1, part(item.price, percent) + more);
}

/** How many a total of at most 2147483647 allows; what is free (0) has no such limit. */
const payable = (price: number) => (price > 0 ? Math.trunc(MOST / price) : MOST);
/** How many can be bought at once; `space`: how many the backpack has room for. The client's script lets one of what is not for sale through. */
export const mostToBuy = (stock: number, space: number, price: number) => (price === NOT_FOR_SALE ? 0 : Math.min(stock, space, payable(price)));
/** How many can be sold at once; `held`: how many of exactly this item are in the backpack. */
export const mostToSell = (held: number, price: number) => Math.min(MOST_SOLD, held, payable(price));

/**
 * What is there after some minutes: a hundredth of the normal amount, at least 1, nearer to it each minute, from below and
 * from above. DOCUMENTED: wiki "General stores" revision 37310024. UNRESOLVED for shops of other kinds.
 */
export function restocked(amount: number, normal: number, minutes: number): number {
  const change = Math.max(1, Math.trunc(normal / 100)) * Math.max(0, minutes);
  return amount < normal ? Math.min(normal, amount + change) : Math.max(normal, amount - change);
}
