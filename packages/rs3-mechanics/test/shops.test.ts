import { test } from "node:test";
import assert from "node:assert/strict";
import { buyPrice, mostToBuy, mostToSell, NOT_FOR_SALE, restocked, sellPrice, type Asked, type Goods } from "../src/shops.ts";

// a few lines of the cache's lists 733, 731, 3295, 1441, 732, 10219, 11498, 11422, 11746 and 11747
const LISTS: Record<number, { values: Record<number, number>; otherwise: number }> = {
  733: { values: { 12183: 25, 8417: 1000 }, otherwise: -1 }, 731: { values: { 556: 26 }, otherwise: -1 }, 3295: { values: { 5312: 1 }, otherwise: -1 },
  1441: { values: { 12183: 25, 1381: 20 }, otherwise: -1 }, 732: { values: { 560: 18 }, otherwise: -1 },
  10219: { values: { 35199: 5000 }, otherwise: 0 }, 11498: { values: { 1733: 1 }, otherwise: NOT_FOR_SALE },
  11422: { values: { 0: 10, 1: 11, 2: 12 }, otherwise: 12 }, 11746: { values: { 811: 1 }, otherwise: 0 }, 11747: { values: { 812: 4 }, otherwise: 0 },
};
const asked = (bits: Record<number, number> = {}): Asked => ({ listed: (list, key) => LISTS[list].values[key] ?? LISTS[list].otherwise, bit: (id) => bits[id] ?? 0 });
const goods = (id: number, price: number, params: Goods["params"] = {}): Goods => ({ id, price, params });
const buy = (item: Goods, container = 1, currency = 0, bits = {}) => buyPrice(item, { container, currency }, asked(bits));
const sell = (item: Goods, container = 1, currency = 0, bits = {}) => sellPrice(item, { container, currency }, asked(bits));

test("an adamant hatchet costs 3,340 and brings 100, as recorded", () => {
  const hatchet = goods(1357, 334, { 7801: 1 });
  assert.deepEqual([buy(hatchet), sell(hatchet)], [3340, 100]);
  assert.deepEqual([buy(goods(1, 0)), sell(goods(1, 3))], [1, 1]);
});

test("exceptions come before the value, in the order of the client's script", () => {
  const cape = { 258: 1 };
  assert.deepEqual([buy(goods(12183, 7, cape)), buy(goods(12183, 7), 41)], [25, NOT_FOR_SALE]); // the common list, which the duty free shop does not have
  assert.deepEqual([buy(goods(556, 4), 327, 2), buy(goods(556, 4), 5), buy(goods(561, 5), 327, 2)], [26, 4, 7]);
  assert.deepEqual([buy(goods(5312, 9), 1, 4), buy(goods(5312, 9))], [1, 9]);
  assert.deepEqual([buy(goods(9747, 5, cape)), buy(goods(9748, 5, { 259: 1 }), 41), buy(goods(9, 5, { 258: 1, 4244: 1 }))], [99_000, 99_000, 120_000]);
  assert.deepEqual([buy(goods(1733, 50), 41), buy(goods(1734, 50), 41)], [1, NOT_FOR_SALE]);
  assert.deepEqual([buy(goods(35199, 1), 786), buy(goods(35199, 1), 786, 0, { 28740: 3 }), buy(goods(1, 1), 786)], [5000, 4850, NOT_FOR_SALE]);
  assert.deepEqual([buy(goods(1, 5), 1016), buy(goods(1, 5), 1017), buy(goods(1, 5, { 7801: 2 }), 1016)], [12, 10, 125]);
});

test("what a shop pays", () => {
  assert.deepEqual([sell(goods(12183, 1)), sell(goods(1381, 7000)), sell(goods(560, 180), 327, 2), sell(goods(560, 180)), sell(goods(561, 100), 327, 2)], [25, 20, 18, 54, 30]);
  const ore = goods(1, 1000);
  assert.deepEqual([sell(ore, 800, 6), sell(ore, 811, 6), sell(ore, 812, 6), sell(ore, 811, 6, { 33145: 2 })], [100, 110, 104, 130]);
  assert.deepEqual([sell(goods(1, 1000, { 2195: 35 }), 749, 5), sell(goods(1, 1000, { 2195: 35 })), sell(ore, 1016), sell(ore, 1017)], [1, 300, 700, 600]);
});

test("no more at once than there are, fit and can be paid", () => {
  assert.deepEqual([mostToBuy(30, 28, 3340), mostToBuy(10, 28, 3340), mostToBuy(5000, NOT_FOR_SALE, 1_000_000), mostToBuy(2, 28, 0), mostToBuy(5, 28, NOT_FOR_SALE), mostToBuy(0, 28, 1), mostToBuy(5, 28, 3_332_500_000)], [28, 10, 2147, 2, 0, 0, 0]);
  assert.deepEqual([mostToSell(3, 100), mostToSell(9000, 100), mostToSell(9000, 100_000_000)], [3, 500, 21]);
});

test("stock goes back to normal by a hundredth a minute, at least one", () => {
  assert.deepEqual([restocked(0, 10, 1), restocked(0, 10, 99), restocked(100, 1000, 3), restocked(995, 1000, 1), restocked(0, 199, 1)], [1, 10, 130, 1000, 1]);
  assert.deepEqual([restocked(14, 10, 1), restocked(14, 10, 60), restocked(2000, 1000, 2), restocked(3, 0, 2), restocked(3, 0, 5)], [13, 10, 1980, 1, 0]);
  assert.deepEqual([restocked(4, 10, 0), restocked(4, 10, -7), restocked(14, 10, -7), restocked(10, 10, 5)], [4, 4, 14, 10]);
});
