// What the recording of the live game shows (docs/mechanics/README.md), worked out with the formulas. Numbers only.
import assert from "node:assert/strict";
import test from "node:test";
import { combatXp, hitChance, levelOfRating, ratingOfLevel, rollHit, weaponDamage } from "../src/combat.ts";
import { tenths } from "../src/maths.ts";
import { averagePickaxe, criticalBonus, dig, swingDamage, swingXp } from "../src/mining.ts";
import * as smithing from "../src/smithing.ts";
import { addXp } from "../src/xp.ts";

const BRONZE = { least: 3, most: 7, penetration: 0 }, DURABILITY = 40, XP_FACTOR = 0.66;
const swing = (roll: number, o: { critical?: number; rockertunity?: number } = {}) => swingDamage({ mining: 1, strength: 1, roll, penetration: 0, hardness: 0, ...o });

test("T480 to T538: each swing's experience is rounded down to a tenth before it is added", () => {
  // the pickaxe's part of each swing is what the rock's bar showed; 4 or 5 both fit the last one
  const first = [swing(7, { critical: criticalBonus(1) }), swing(7), swing(5, { critical: 5, rockertunity: 4 }), swing(3), swing(6), swing(6), swing(6)];
  const second = [7, 7, 4, 4, 5, 6].map((roll) => swing(roll)), rest = [swing(averagePickaxe(BRONZE), { rockertunity: 4 }), swing(6), swing(6), swing(3)];
  assert.deepEqual(first, [13, 8, 44, 4, 7, 7, 7]);
  const shown: number[] = [];
  let xp = 0;
  for (const damage of [...first, ...second, ...rest]) { xp = addXp(xp, tenths(swingXp(damage, XP_FACTOR))); shown.push(Math.floor(xp / 10)); }
  assert.deepEqual(shown, [3, 5, 17, 18, 19, 21, 23, 25, 27, 29, 30, 31, 33, 39, 41, 43, 44]);
});

test("T488, T504: a swing counts for one ore at most, and what is over stays", () => {
  let won = 0, ores = 0;
  for (const damage of [13, 8, 44]) { const d = dig(won, damage, DURABILITY); won = d.won; ores += d.ores; }
  assert.deepEqual({ won, ores }, { won: 21, ores: 1 });
  assert.deepEqual([4, 7, 7, 7].reduce((d, damage) => dig(d.won, damage, DURABILITY), { ores: 0, won }), { ores: 1, won: 6 });
});

test("T615 to T648: a dagger takes the blows it took", () => {
  const most = smithing.baseMaxHeat(1, 1);
  assert.equal(most, 306);
  assert.deepEqual([smithing.blowWork(10, most), smithing.blowWork(0, most), smithing.blowWork(most, most)], [13, 10, 20]);
});

test("T700, T738, T932: experience of a fight, shared by the skills in use", () => {
  const each = (life: number, skills: number) => tenths(combatXp(life).skills / skills);
  assert.deepEqual([each(250, 3), each(250, 2), tenths(combatXp(250).constitution), each(50, 2), tenths(combatXp(50).constitution)], [41, 62, 41, 12, 8]);
});

// N, K, S and L: the recordings of docs/mechanics/combat.md
test("ability damage: the level's part to the nearest, two hands half as much again of each part", () => {
  const { mainHand, offHand, twoHanded } = weaponDamage, NOVICE = 96;
  assert.deepEqual([2, 3, 5].map((level) => mainHand(level, NOVICE, 0)), [102, 106, 112], "N1869, N1912, N2174: Necromancy");
  assert.equal(mainHand(81, 0, 0), 223, "S0: a staff without a spell, with Strength");
  assert.equal(twoHanded(3, 48, 0), 87, "N0: a staff with a spell at Magic 3");
  assert.equal(twoHanded(99, 48, 239), 827, "L0: the same at Magic 99, with 239 from what else is worn");
  assert.equal(offHand(1, 48, 0), 25, "never recorded");
});

test("the chance to hit is cut twice, and a monster's Defence is the level its armour param is worth", () => {
  // accuracy, armour param, level by it, affinity: what variable 7158 said
  const seen: [string, number, number, number, number, number][] = [
    ["K192, an archer, magic", 194, 140, 4, 50, 490], ["K302, a mage, its weakness", 204, 150, 5, 90, 873], ["K435, a fighter, its weakness", 194, 150, 5, 90, 828],
    ["K534, a necromancer, magic", 194, 160, 6, 50, 430], ["K610, a skeleton, magic", 194, 120, 2, 70, 805], ["L262, a mage with numbers of its own, magic", 1322, 2178, 85, 55, 236],
  ];
  for (const [at, accuracy, param, level, affinity, thousandths] of seen) {
    assert.equal(levelOfRating(param), level, at);
    assert.equal(Math.round(10 * hitChance(affinity, accuracy, param + ratingOfLevel(level))), thousandths, at);
  }
  for (let level = 1; level <= 120; level++) assert.equal(levelOfRating(Math.round(2.5 * (level ** 3 / 1250 + 4 * level + 40))), level);
  assert.equal(levelOfRating(0), 0);
});

test("the damage is cut by the chance before the roll", () => {
  const ends = (chance: number, damage: number, least: number, most: number) => [0, 0.999999].map((r) => rollHit({ damage, chance, least, most, critical: null }, () => r));
  assert.deepEqual(ends(43, 76, 90, 110), [28, 35], "K537, K549, K552, K573, K579: 28, where 43% of 76 in full would give 29");
  assert.deepEqual(ends(100, 76, 90, 110), [68, 83]);
  assert.deepEqual(ends(100, 102, 90, 110), [91, 112], "N1879 to N1909: 92 to 109");
});
