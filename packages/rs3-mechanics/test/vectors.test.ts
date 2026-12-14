// Every vector of the specification the owner supplied. They check the maths, not that the live game works like this.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { cascade, COARSE, HIGH_RESOLUTION, interpolate, winningFrom } from "../src/chance.ts";
import * as combat from "../src/combat.ts";
import * as life from "../src/life.ts";
import * as mining from "../src/mining.ts";
import { levelForMultiple, periodOf } from "../src/runecrafting.ts";
import * as smithing from "../src/smithing.ts";
import { choppingEndpoints } from "../src/woodcutting.ts";
import { xpForLevel } from "../src/xp.ts";

type Numbers = Record<string, number>;
const { vectors } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../../docs/mechanics/spec/RS3_Mechanics_Test_Vectors.json"), "utf8")) as { vectors: { id: string; mechanic: string; inputs: Numbers; expected: Numbers }[] };
const list = (value: unknown) => value as number[];

const MECHANICS: Record<string, (i: Numbers) => Numbers> = {
  standard_xp_threshold: (i) => ({ xp: xpForLevel(i.level) }),
  skilling_interpolation: (i) => ({ raw: interpolate(i.level, { low: i.low, high: i.high }) }),
  high_resolution_chance_profile: (i) => {
    const thresholdClamped = winningFrom(HIGH_RESOLUTION, i.raw, i.lateMultiplier), denominator = HIGH_RESOLUTION.outcomes;
    return { thresholdClamped, denominator, probability: thresholdClamped / denominator };
  },
  cascading_rewards: (i) => {
    const profile = { coarse: COARSE, high_resolution: HIGH_RESOLUTION }[String(i.profile)]!;
    const { each: [anchovy, shrimp], none } = cascade(list(i.conditionalRaw).map((raw) => winningFrom(profile, raw) / profile.outcomes));
    return { anchovy, shrimp, nothing: none };
  },
  mining_swing_before_cap: (i) => ({ damage: mining.swingDamage({ ...i, critical: i.criticalBonus, stamina: i.staminaMultiplier } as unknown as mining.Swing) }),
  mining_stamina: (i) => { const max = mining.maxStamina(i.mining, i.agility); return { max, swingsToEmpty: mining.swingsToEmpty(max) }; },
  mining_progress: (i) => { const { ores, won } = mining.dig(i.priorProgress, i.damage, i.durability); return { ores, remainingProgress: won }; },
  mining_xp: (i) => ({ unroundedXP: mining.swingXp(i.damageForXP, i.xpMultiplier) }),
  woodcutting_endpoints: (i) => { const at = choppingEndpoints(i.baseChop, i.hatchetPower, i.ratio); return { ...at, coarseRawAt75: interpolate(75, at) }; },
  smithing_heat: (i) => {
    const most = smithing.baseMaxHeat(i.smithing, i.firemaking), [ticks] = smithing.HEATING_TICKS;
    // the specification leaves out what does not divide evenly; client script 2546 adds it
    return { baseMaxHeat: most, maxHeat: smithing.maxHeat(i.smithing, i.firemaking, i.materialBonus), baseHeatPerTick: smithing.heatPerTick(most, ticks) - (most % ticks) };
  },
  smithing_strike_unmodified: (i) => {
    const heat = i.currentHeat ?? i.heatPercentUnbonused, most = i.baseMaxHeat ?? 100;
    return { progress: smithing.blowWork(heat, most, i.baseProgress), heatUnitsConsumed: smithing.HEAT_PER_BLOW };
  },
  smithing_xp_baseline: (i) => ({ cumulativeXP: smithing.xpByWork(i.barCount * i.xpPerBar, i.newProgress, i.requiredProgress) }),
  ability_damage: ({ damageSkillLevel: level, effectiveTierAllHands: tier, styleBonus: bonus }) => {
    // as the server does it, for a weapon of melee; its floor of tier 5 is left out, which the specification does not have
    const { mainHand, offHand, twoHanded } = combat.weaponDamage, weapon = combat.underStrength(combat.PER_TIER * tier, level, tier), main = mainHand(level, weapon, bonus), off = offHand(level, weapon, bonus);
    return { mainHand: main, offHand: off, dualWield: main + off, twoHand: twoHanded(level, weapon, bonus) };
  },
  accuracy: (i) => { const skillAccuracy = combat.ratingOfLevel(i.effectiveAttackLevel), weaponAccuracy = combat.ratingOfWeapon(i.weaponAccuracyTier); return { skillAccuracy, weaponAccuracy, total: skillAccuracy + weaponAccuracy }; },
  damage_potential: (i) => { const hitChancePercent = combat.hitChance(i.affinity, i.accuracy, i.armour, i.additivePercent); return { hitChancePercent, normalHitBeforeOtherEffects: combat.scaledHit(i.rawHit, hitChancePercent) }; },
  combat_critical_bonus: (i) => { const bonus = combat.criticalBonus(i.level); return { critBonusFraction: bonus / 100, hit: i.critical ? combat.criticalHit(i.normalHit, bonus) : i.normalHit }; },
  combat_level: (i) => ({ combatLevel: combat.combatLevel(i as unknown as combat.CombatLevels) }),
  base_life_points: (i) => { const baseMaxLP = life.baseLifePoints(i.constitution); return { baseMaxLP, naturalRegenPer10Ticks: life.regeneration(baseMaxLP) }; },
  prayer_drain_single: (i) => { const tenthsPerTick = life.prayerDrain(60 / i.baseIntervalSeconds, i.prayerBonus), modifiedIntervalSeconds = (10 * 0.6) / tenthsPerTick; return { modifiedIntervalSeconds, pointsPerSecond: 1 / modifiedIntervalSeconds }; },
  rune_multiplicity_threshold: (i) => ({ requiredLevel: levelForMultiple(periodOf(i.n), i.k) }),
  combat_xp_rate_baseline: (i) => { const { skills, constitution } = combat.combatXp(i.eligibleDamageDealt); return { combatPool: skills, constitutionPool: constitution }; },
};

/**
 * What the recordings contradict, with what they show instead. The specification rounds the level's part of the ability damage
 * down; 102, 106, 112 and 223 were seen, where that gives 1 less for the last three (recorded.test.ts). It keeps the fraction of
 * a chance, the game cuts it to whole percent and then to whole thousandths (six monsters, same file).
 */
const RECORDED: Record<string, Numbers> = {
  "ability-damage-99-92-0": { mainHand: 1148, offHand: 574, dualWield: 1722, twoHand: 1721 },
  "ability-damage-120-92-50": { mainHand: 1244, offHand: 622, dualWield: 1866, twoHand: 1865 },
  "potential-1": { hitChancePercent: 0 },
};

test("there are vectors", () => assert.equal(vectors.length, 68));
for (const { id, mechanic, inputs, expected } of vectors) test(`vector ${id}`, () => {
  assert.ok(MECHANICS[mechanic], `nothing implements ${mechanic}`);
  const got = MECHANICS[mechanic](inputs);
  for (const [what, value] of Object.entries({ ...expected, ...RECORDED[id] })) assert.ok(Math.abs(got[what] - value) <= 1e-8, `${what}: ${got[what]}, not ${value}`);
});
