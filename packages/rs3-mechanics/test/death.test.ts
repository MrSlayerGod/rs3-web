import { test } from "node:test";
import assert from "node:assert/strict";
import { lostAtDeath, reclaimFee } from "../src/death.ts";

test("the three dearest stacks stay, and what nobody loses", () => {
  const stack = (price: number, amount = 1, always = false) => ({ price, amount, always }), all = [stack(10), stack(1, 5000), stack(300), stack(300), stack(1e9, 1, true), stack(299)];
  assert.deepEqual(lostAtDeath(all), [all[0], all[5]]);
  assert.deepEqual(lostAtDeath(all.slice(0, 3)), []);
});

test("Death asks a thousandth, or a hundredth for what has waited, and no less than 100", () => {
  assert.deepEqual([reclaimFee(0), reclaimFee(100_999), reclaimFee(1_234_567), reclaimFee(1_234_567, true), reclaimFee(5000, true)], [100, 100, 1234, 12_345, 100]);
});
