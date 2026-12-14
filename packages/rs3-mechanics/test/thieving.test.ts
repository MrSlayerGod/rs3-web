import { test } from "node:test";
import assert from "node:assert/strict";
import { caughtDamage, headStart, pickpocketChance } from "../src/thieving.ts";

test("a new target starts at 75% and gains one for each level, as the wiki's farmer at level 10 and 35", () => {
  const late = (level: number, needed: number) => pickpocketChance(level, needed, headStart(needed).tries); // the head start is on top
  assert.equal(late(10, 10) - headStart(10).percent, 75);
  assert.equal(late(35, 10) - headStart(10).percent, 100);
});

test("the head start goes by the level a target asks for", () => {
  assert.deepEqual([1, 30, 31, 50, 51, 99, 100, 119].map((level) => Object.values(headStart(level))), [[15, 10], [15, 10], [20, 10], [20, 10], [25, 10], [25, 10], [25, 25], [25, 25]]);
});

test("after the head start each try loses a quarter of a percent", () => {
  assert.deepEqual([1, 10, 11, 12, 51].map((attempt) => pickpocketChance(1, 1, attempt)), [90, 90, 74.75, 74.5, 64.75]);
  assert.equal(pickpocketChance(1, 1, 11, 15), 89.75);
});

test("getting caught costs a number and a share of the base life points", () => {
  assert.equal(caughtDamage(10, 3, 1000), 40);
  assert.equal(caughtDamage(500, 3, 9900), 797);
});
