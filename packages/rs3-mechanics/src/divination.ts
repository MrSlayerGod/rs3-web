import { between, type Random } from "./maths.ts";

/**
 * Harvesting memories, revision 952. DOCUMENTED: spec 10.4. The chances that a harvest works, and of an enriched memory
 * before the points below, are UNRESOLVED here.
 */
const ENERGY: readonly (readonly [level: number, least: number, most: number])[] = [[75, 3, 3], [45, 2, 3], [1, 1, 3]];
/** Energy of one harvest. UNRESOLVED: each number as likely, which the range does not say. */
export function energyFor(level: number, random: Random): number {
  const [, least, most] = ENERGY.find(([from]) => level >= from)!;
  return between(least, most, random);
}

/** Points in percent that the level adds to the chance of an enriched memory since April 2026; only the highest counts. */
const ENRICHING: readonly (readonly [level: number, points: number])[] = [[99, 10], [79, 7], [59, 4], [39, 2]];
export const enrichedPoints = (level: number) => ENRICHING.find(([from]) => level >= from)?.[1] ?? 0;

/** Enriched memories for a chance in percent: one for each whole hundred, and another by what is over. */
export const enrichedMemories = (percent: number, random: Random) => Math.floor(percent / 100) + Number(random() * 100 < percent % 100);
