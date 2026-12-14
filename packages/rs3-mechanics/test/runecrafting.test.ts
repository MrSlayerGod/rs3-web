import { test } from "node:test";
import assert from "node:assert/strict";
import { extraRuneChance, levelForMultiple, periodOf, runesFor, runesPerEssence, savvy } from "../src/runecrafting.ts";

test("the levels for more runes of one essence are the wiki's table (Runecrafting, revision 37311075)", () => {
  const table: [n: number, levels: number[]][] = [
    [1, [11, 22, 33, 44, 55, 66, 77, 88, 99, 110]], [2, [14, 28, 42, 56, 70, 84, 98]], [3, [19, 38, 57, 76, 95]], [4, [26, 52, 78, 104]], [5, [35, 70, 105]],
    [6, [46, 92]], [7, [59, 118]], [8, [74]], [9, [91]], [10, [110]], [11, [131]], [12, [154]],
  ];
  for (const [n, levels] of table) levels.forEach((level, i) => {
    assert.equal(levelForMultiple(periodOf(n), i + 2), level);
    assert.deepEqual([runesPerEssence(periodOf(n), level - 1), runesPerEssence(periodOf(n), level)], [i + 1, i + 2]);
  });
});

test("the chance of one more rises to almost 60% and falls back to nothing when it is certain", () => {
  assert.equal(extraRuneChance(11, 11), 0);
  assert.ok(Math.abs(extraRuneChance(91, 90) - (0.6 * 90) / 91) < 1e-12);
  assert.equal(extraRuneChance(11, 22), 0);
});

test("each essence rolls for itself", () => {
  const rolls = [0, 0.99, 0.2, 0.3], random = () => rolls.shift()!; // level 5 of 11: 0.2727
  assert.equal(runesFor(4, 11, 5, random), 4 + 2);
  assert.equal(runesFor(28, 11, 99, () => 0.999), 280);
  assert.equal(runesFor(28, 120, 110, () => 0, true), 28, "miasma runes have no such chance (wiki, the same page)");
});

test("the extra experience of the skill guide goes up at its levels, highest first", () => {
  assert.deepEqual([1, 24, 25, 34, 35, 59, 60, 69, 70, 94, 95, 104, 105, 110].map(savvy), [1, 1, 1.75, 1.75, 2.5, 2.5, 3, 3, 3.5, 3.5, 3.75, 3.75, 4, 4]);
});
