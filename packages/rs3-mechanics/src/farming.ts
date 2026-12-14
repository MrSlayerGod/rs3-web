/**
 * When plants grow, revision 952. DOCUMENTED (spec 10.3; wiki "Farming" revision 37325555, "Growth cycles"): each kind has
 * windows of five minutes that come back every so many minutes, counted from a midnight UTC, and a plant goes on one stage
 * at the first growth tick of its player inside one. A growth tick comes every 500 ticks; the first 500 after entering.
 */
export const GROWTH_TICKS = 500;
const MINUTE = 60_000, WINDOW = 5 * MINUTE, DAY = 24 * 60 * MINUTE;

/** Whether this many ticks after a player entered they have a growth tick. */
export const isGrowthTick = (ticks: number) => ticks > 0 && ticks % GROWTH_TICKS === 0;

/**
 * Whether plants with a cycle of so many minutes can grow at a time (ms since 1970, UTC). The longest cycles only come
 * back to midnight after 2 or 4 days. UNRESOLVED: on which midnights those begin; the days since 1970 are counted here.
 */
export function growsAt(cycle: number, time: number): boolean {
  const days = cycle <= 160 ? 1 : cycle / 160;
  return (time % (days * DAY)) % (cycle * MINUTE) < WINDOW;
}

/** A word of a farming_keys_* enum in cache 20261212. DERIVED: bit fields verified against every loc morph chain. */
export interface GrowthWord { minutes: number; flags: number; diseaseStep: number; growthStep: number; disease: number }
export function growthWord(word: number): GrowthWord {
  return { minutes: 5 << (word >>> 29), flags: (word >>> 23) & 63, diseaseStep: (word >>> 15) & 255, growthStep: (word >>> 7) & 255, disease: word & 127 };
}
export const cropStep = (state: number, step: number) => (state + step) & 255;
/** Flag 32 stops even words with nonzero step fields. Diseased crops therefore never die (wiki Farming 37325555). */
export function growCrop(state: number, word: GrowthWord, random: () => number, protectedCrop = false): number {
  if ((word.flags & 32) || !word.growthStep) return state;
  // UNRESOLVED: < versus <= at the disease threshold. Use <; never import the 950 server's constant disease rule.
  return cropStep(state, !protectedCrop && word.disease > 0 && Math.floor(random() * 128) < word.disease ? word.diseaseStep : word.growthStep);
}
/** First personal five-minute tick at/after `next` inside this crop's window. Same phase across offline catch-up. */
export function nextCropTick(next: number, minutes: number): number {
  const period = minutes * MINUTE;
  const start = Math.floor(next / period) * period;
  return next < start + WINDOW ? next : next + Math.ceil((start + period - next) / WINDOW) * WINDOW;
}
/** DOCUMENTED wiki Module:Farming harvest chart 37060458: floors are separate and the 0..255 roll is inclusive. */
export function savesHarvestLife(low: number, high: number, level: number, random: () => number): boolean {
  const capped = Math.max(1, Math.min(99, level));
  const threshold = Math.floor(low * (99 - capped) / 98) + Math.floor(high * (capped - 1) / 98);
  return Math.floor(random() * 256) <= threshold;
}
