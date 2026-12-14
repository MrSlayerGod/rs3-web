import type { Random } from "./maths.ts";

/**
 * Runecrafting at altars, revision 952. DOCUMENTED (spec 10.2; wiki "Runecrafting" revision 37311075): a rune has a
 * `period`, n² + 10 for rune number n, and an essence gives one rune more each time the level passes a multiple of it.
 */
export const periodOf = (n: number) => n * n + 10;
/** The level from which every essence gives so many runes, 2 or more. */
export const levelForMultiple = (period: number, runes: number) => (runes - 1) * period;
/** Certain runes per essence at a level. The level to make the rune at all is apart from this. */
export const runesPerEssence = (period: number, level: number) => 1 + Math.floor(level / period);

/**
 * The chance of one rune more than that: it rises in a straight line to about 60% just before the next multiple (same page).
 * DERIVED: that the line starts at 0 and would reach 60% at the multiple itself.
 */
export const MOST_EXTRA = 0.6;
export const extraRuneChance = (period: number, level: number) => (MOST_EXTRA * (level % period)) / period;

/** Runes for a number of essence; `exactly` for the rune that never gives one more before its next level, miasma. UNRESOLVED: whether the game rolls for each essence, as here, or once for all. */
export function runesFor(essence: number, period: number, level: number, random: Random, exactly = false): number {
  const chance = exactly ? 0 : extraRuneChance(period, level);
  let runes = essence * runesPerEssence(period, level);
  for (let i = 0; i < essence; i++) if (random() < chance) runes++;
  return runes;
}

/** "Savvy runecrafting": experience at altars is multiplied from these levels on, but not for necrotic runes. DOCUMENTED: skill guide structs 52310 to 52315. */
const SAVVY: readonly (readonly [level: number, times: number])[] = [[105, 4], [95, 3.75], [70, 3.5], [60, 3], [35, 2.5], [25, 1.75]];
export const savvy = (level: number) => SAVVY.find(([from]) => level >= from)?.[1] ?? 1;
