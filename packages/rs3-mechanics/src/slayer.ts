import type { Random } from "./maths.ts";

/** Picks one by weight; undefined of none. */
export function weighted<T extends { weight: number }>(things: readonly T[], random: Random): T | undefined {
  let roll = random() * things.reduce((sum, { weight }) => sum + weight, 0);
  return things.find(({ weight }) => (roll -= weight) < 0);
}

/**
 * Slayer points for the task that makes so many finished in a row, revision 952. DOCUMENTED (wiki "Slayer points" revision
 * 37329812): none for the first four, five times as many for each tenth and fifteen times for each fiftieth; half of it,
 * rounded down, before Smoking Kills, but not less than 1 from a master who gives 1.
 */
export function slayerPoints(each: number, streak: number, smokingKills: boolean): number {
  if (streak < 5) return 0;
  const points = each * (streak % 50 === 0 ? 15 : streak % 10 === 0 ? 5 : 1);
  return smokingKills ? points : Math.max(Math.min(each, 1), Math.floor(points / 2));
}
