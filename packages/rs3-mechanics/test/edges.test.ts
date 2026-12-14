import assert from "node:assert/strict";
import test from "node:test";
import { cascade, COARSE, FINE_ENDPOINTS, firstWin, HIGH_RESOLUTION, interpolate, probability, succeeds, winningFrom } from "../src/chance.ts";
import { criticalBonus as combatCritical, damageOfTier, hitChance, scaledHit, underStrength, weaponDamage } from "../src/combat.ts";
import { prayerDrain } from "../src/life.ts";
import { between, tenths } from "../src/maths.ts";
import { criticalBonus, criticalPercent, dig, maxStamina, staminaFactor, swingDamage } from "../src/mining.ts";
import { modify, type Modifier } from "../src/modifiers.ts";
import { periodOf, runesPerEssence } from "../src/runecrafting.ts";
import { blowWork, heatAfterBlow, HEATING_TICKS, heatPerTick, xpByWork } from "../src/smithing.ts";
import { choppingEndpoints } from "../src/woodcutting.ts";
import { addXp, levelCap, levelOf, MAX_XP, virtualLevelOf, xpForLevel } from "../src/xp.ts";

const ALWAYS = { low: 256, high: 256 }, NEVER = { low: -10, high: 0 }, highest = () => 1 - Number.EPSILON, lowest = () => 0;

test("a level starts at its first point of experience, and stops at the skill's cap", () => {
  for (const skill of ["attack", "mining", "cooking", "invention"] as const) {
    for (let level = 2; level <= levelCap(skill); level++) {
      assert.equal(levelOf(skill, xpForLevel(level, skill) * 10), level);
      assert.equal(levelOf(skill, xpForLevel(level, skill) * 10 - 1), level - 1);
    }
    assert.equal(levelOf(skill, MAX_XP), levelCap(skill));
  }
  assert.deepEqual([levelCap("cooking"), levelCap("mining"), levelCap("necromancy"), levelCap("defence")], [99, 110, 120, 99]);
  assert.deepEqual([virtualLevelOf("cooking", MAX_XP), virtualLevelOf("invention", MAX_XP)], [120, 150]);
  assert.throws(() => xpForLevel(121));
  assert.equal(xpForLevel(150, "invention"), 194_927_409);
});

test("experience stops at 200 million", () => {
  assert.equal(addXp(MAX_XP - 5, 50), MAX_XP);
  assert.equal(addXp(MAX_XP, 1), MAX_XP);
  assert.equal(tenths(0.7), 7);
  assert.equal(tenths(1.056), 10);
});

test("a certain chance always works and an impossible one never does", () => {
  for (const profile of [COARSE, HIGH_RESOLUTION, FINE_ENDPOINTS]) {
    assert.equal(succeeds(profile, 1, ALWAYS, 1, highest), true, "certain");
    assert.equal(succeeds(profile, 1, { low: -10, high: -10 }, 1, lowest), false, "impossible");
  }
  assert.equal(probability(HIGH_RESOLUTION, 50, NEVER), 0);
  assert.equal(probability(HIGH_RESOLUTION, 1, ALWAYS, 5), 1);
  // the roll that is the same as the threshold loses, the one below it wins
  const threshold = winningFrom(HIGH_RESOLUTION, 100), just = (roll: number) => () => (roll + 0.5) / HIGH_RESOLUTION.outcomes;
  assert.deepEqual([threshold - 1, threshold].map((roll) => succeeds(HIGH_RESOLUTION, 1, { low: 100, high: 100 }, 1, just(roll))), [true, false]);
});

test("the line between the endpoints goes on past 99, and rounds down below zero too", () => {
  assert.equal(interpolate(99, { low: 24, high: 128 }), 128);
  assert.equal(interpolate(120, { low: 0, high: 98 }), 119);
  assert.equal(interpolate(2, { low: 0, high: -1 }), -1);
  assert.equal(interpolate(50, choppingEndpoints(6, 700, 3.125)), 24 + Math.floor((51 * 49) / 98));
});

test("rewards are tried in order", () => {
  const { each, none } = cascade([0.5, 0.5, 1]);
  assert.deepEqual([each, none], [[0.5, 0.25, 0.25], 0]);
  assert.equal(firstWin(["a", "b", "c"], (x) => x !== "a"), "b");
  assert.equal(firstWin(["a"], () => false), undefined);
});

test("modifiers of a stage add up or multiply, in their order, and round where they say", () => {
  const all: Modifier[] = [{ stage: "xp", times: 2, order: 1 }, { stage: "xp", share: 0.1 }, { stage: "xp", share: 0.1 }, { stage: "chance", times: 9 }, { stage: "most life points", share: 0.055, round: "down" }];
  assert.ok(Math.abs(modify(100, "xp", all) - 240) < 1e-9);
  assert.equal(modify(1010, "most life points", all), 1065);
  assert.equal(modify(7, "endpoints", all), 7);
});

test("stamina and critical swings change at their levels", () => {
  assert.deepEqual([maxStamina(14, 99), maxStamina(15, 1), maxStamina(110, 99)], [0, 31, 209]);
  assert.deepEqual([staminaFactor(0, 0), staminaFactor(31, 31), staminaFactor(1, 31), staminaFactor(0, 31)], [1, 1, 0.9, 0.2]);
  assert.deepEqual([1, 2, 3, 104, 105].map(criticalBonus), [5, 5, 10, 100, 105]);
  assert.deepEqual([58, 59, 84, 85].map(criticalPercent), [10, 15, 15, 20]);
  assert.equal(swingDamage({ mining: 50, strength: 9, roll: 10, penetration: 90, hardness: 20 }), 60, "more penetration than needed adds nothing");
  assert.deepEqual(dig(39, 0.9, 40), { ores: 0, won: 39.9 });
  assert.deepEqual(dig(5, -3, 40), { ores: 0, won: 5 });
});

test("a blow's work falls just at the edges of the heat bands", () => {
  assert.deepEqual([67, 66, 34, 33, 1, 0].map((heat) => blowWork(heat, 100)), [20, 16, 16, 13, 13, 10]);
  assert.deepEqual([204, 205, 102, 103].map((heat) => blowWork(heat, 306)), [16, 20, 13, 16], "thirds of 306, not 66% of it, which is 201.96");
  assert.deepEqual([100, 200, 300].map((heat) => blowWork(heat, 300, 11)), [14, 17, 22], "11 to begin with");
  assert.deepEqual([0, 10, 300].map((heat) => blowWork(heat, 300, 10, 0.5)), [5, 6, 10], "half for who lacks the level");
  assert.equal(heatAfterBlow(4), 0);
  assert.equal(xpByWork(300, 250, 200), 300);
});

test("a forge heats in 6, 4 or 2 ticks, also when that does not divide evenly", () => {
  assert.deepEqual(HEATING_TICKS.map((ticks) => heatPerTick(306, ticks)), [51, 78, 153]);
  for (const ticks of HEATING_TICKS) for (let most = 306; most < 1100; most++) assert.equal(Math.ceil(most / heatPerTick(most, ticks)), ticks);
});

test("damage of a weapon does not lose a point to fractions, in one hand or two, at any tier and bonus", () => {
  for (let tier = 5; tier <= 120; tier++) for (let tenth = 0; tenth < 400; tenth++) {
    const weapon = underStrength(damageOfTier(tier), 120, tier), bonus = tenth / 10, level = weaponDamage.mainHand(120, 0, 0), both = weaponDamage.twoHanded(120, 0, 0);
    assert.equal(weaponDamage.mainHand(120, weapon, bonus) - level, Math.floor((96 * tier + tenth) / 10));
    assert.equal(weaponDamage.twoHanded(120, weapon, bonus) - both, Math.floor((288 * tier + 3 * tenth) / 20));
  }
});

test("hits", () => {
  assert.deepEqual([hitChance(60, 5000, 1000), hitChance(60, 1, 1000, -5), hitChance(60, 10, 0)], [100, 0, 100]);
  assert.deepEqual([scaledHit(1000, 0.99), scaledHit(1000, 1)], [0, 10]);
  assert.deepEqual([1, 19, 20, 89, 90, 120].map(combatCritical), [10, 10, 15, 45, 50, 50]);
});

test("prayer and runes", () => {
  assert.deepEqual([prayerDrain(150, 0), prayerDrain(150, 100), prayerDrain(150, 99.9), prayerDrain(0, 0)], [15, 1, 1, 0]);
  assert.deepEqual([10, 11, 99].map((level) => runesPerEssence(periodOf(1), level)), [1, 2, 10]);
  assert.deepEqual([between(3, 7, lowest), between(3, 7, highest)], [3, 7]);
});
