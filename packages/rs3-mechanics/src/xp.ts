import type { RS3_SKILLS } from "../../rs3-formats/src/itemStats.ts";
import { clamp } from "./maths.ts";

export type Skill = (typeof RS3_SKILLS)[number];

/**
 * Experience and levels, revision 952 (cache 20261212). Experience is kept in whole TENTHS of a point.
 *
 * CAPTURE_VERIFIED: each award is rounded down to a tenth before it is added. The recorded mining swings of 13, 8, 44, 4
 * and 7 damage (T480 to T496, 0.264 xp per damage) show 3, 5, 17, 18 and 19 xp; unrounded or rounded to the nearest
 * tenth the last would be 20. test/recorded.test.ts has all of them.
 */

/** DOCUMENTED: 200 million points; what comes after is lost. Wiki "Experience" revision 37333552, which also has the tenths. */
export const MAX_XP = 2_000_000_000;

/** DOCUMENTED: the highest level that counts, config enum 10865. Skills left out have 99, the enum's default. */
const CAPS: Partial<Record<Skill, number>> = {
  attack: 120, strength: 120, ranged: 120, magic: 120, necromancy: 120, herblore: 120, thieving: 120, slayer: 120, farming: 120,
  construction: 120, dungeoneering: 120, invention: 120, archaeology: 120,
  woodcutting: 110, fletching: 110, firemaking: 110, crafting: 110, smithing: 110, mining: 110, runecrafting: 110, hunter: 110,
};
export const levelCap = (skill: Skill) => CAPS[skill] ?? 99;
/** DOCUMENTED: the highest level that is only shown, config enum 10868. */
export const virtualCap = (skill: Skill) => (skill === "invention" ? 150 : 120);

/** DOCUMENTED: points each level of an ordinary skill starts at; index 0 is level 1 (spec 1.1, config enum 716). */
const STANDARD = (() => {
  const table = [0];
  for (let level = 1, sum = 0; level < 120; level++) {
    sum += Math.floor(level + 300 * 2 ** (level / 7));
    table.push(Math.floor(sum / 4));
  }
  return table;
})();

/** DOCUMENTED: the same for Invention, the only elite skill: config enum 10699. No formula is known for it. */
const ELITE = [
  0, 830, 1861, 2902, 3980, 5126, 6380, 7787, 9400, 11275, 13605, 16372, 19656, 23546, 28134,
  33520, 39809, 47109, 55535, 65209, 77190, 90811, 106221, 123573, 143025, 164742, 188893, 215651, 245196, 277713,
  316311, 358547, 404634, 454796, 509259, 568254, 632019, 700797, 774834, 854383, 946227, 1044569, 1149696, 1261903, 1381488,
  1508756, 1644015, 1787581, 1939773, 2100917, 2283490, 2476369, 2679917, 2894505, 3120508, 3358307, 3608290, 3870846, 4146374, 4435275,
  4758122, 5096111, 5449685, 5819299, 6205407, 6608473, 7028964, 7467354, 7924122, 8399751, 8925664, 9472665, 10041285, 10632061, 11245538,
  11882262, 12542789, 13227679, 13937496, 14672812, 15478994, 16313404, 17176661, 18069395, 18992239, 19945833, 20930821, 21947856, 22997593, 24080695,
  25259906, 26475754, 27728955, 29020233, 30350318, 31719944, 33129852, 34580790, 36073511, 37608773, 39270442, 40978509, 42733789, 44537107, 46389292,
  48291180, 50243611, 52247435, 54303504, 56412678, 58575824, 60793812, 63067521, 65397835, 67785643, 70231841, 72737330, 75303019, 77929820, 80618654,
  83370445, 86186124, 89066630, 92012904, 95025896, 98106559, 101255855, 104474750, 107764216, 111125230, 114558777, 118065845, 121647430, 125304532, 129038159,
  132849323, 136739041, 140708338, 144758242, 148889790, 153104021, 157401983, 161784728, 166253312, 170808801, 175452262, 180184770, 185007406, 189921255, 194927409,
];

const tableOf = (skill: Skill) => (skill === "invention" ? ELITE : STANDARD);
/** Whole points at which a level starts. */
export function xpForLevel(level: number, skill: Skill = "attack") {
  const xp = tableOf(skill)[level - 1];
  if (xp === undefined) throw new Error(`${skill} has no level ${level}`);
  return xp;
}

function levelUpTo(most: number, skill: Skill, xp: number) {
  const table = tableOf(skill);
  let level = 1;
  while (level < most && xp >= table[level] * 10) level++;
  return level;
}
/** The level someone has with this much experience, in tenths. */
export const levelOf = (skill: Skill, xp: number) => levelUpTo(levelCap(skill), skill, xp);
/** The level that is shown to who wants to see levels past the cap. It unlocks nothing. */
export const virtualLevelOf = (skill: Skill, xp: number) => levelUpTo(virtualCap(skill), skill, xp);

/** Experience, in tenths, after an award of so many tenths. */
export const addXp = (xp: number, award: number) => clamp(xp + award, xp, Math.max(xp, MAX_XP));
