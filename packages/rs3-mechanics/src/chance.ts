import { clamp, down, floorDiv, type Random } from "./maths.ts";

/**
 * Whether trying something works, by level (spec 2). A chance has two endpoints: what it is worth at level 1 and at 99.
 * How they become a probability differs per skill and time, so that is data: a profile.
 *
 * DOCUMENTED: wiki "Skilling success chance" revision 37009675; levels above 99 go on along the same line.
 */
export interface Endpoints { low: number; high: number }

export interface ChanceProfile {
  /** the endpoints are multiplied by this, and rounded down, before anything else */
  endpointScale: number;
  /** what comes out between them is multiplied by this, together with the late modifiers */
  resultScale: number;
  /** the roll is one of this many whole numbers, from 0 */
  outcomes: number;
  /** the roll wins when it is below the threshold, or also when it is the same */
  wins: "below" | "up to";
  /** round down once, over the difference of the endpoints, or the share of each endpoint by itself */
  rounds: "difference" | "each endpoint";
}

/** DOCUMENTED, older: a roll of 0 to 255. Kept for comparison and for activities that are shown to use it still, such as felling a tree. */
export const COARSE: ChanceProfile = { endpointScale: 1, resultScale: 1, outcomes: 256, wins: "below", rounds: "difference" };
/** DOCUMENTED: the common one since 2018. UNRESOLVED: "below" or "up to"; the two differ by 1 in 2,550,001. */
export const HIGH_RESOLUTION: ChanceProfile = { endpointScale: 1, resultScale: 10_000, outcomes: 2_550_001, wins: "below", rounds: "difference" };
/** DOCUMENTED: woodcutting since December 2024, as the wiki's Module:SkillUtils computes its tables: (roll + 1) / 2,560,000. */
export const FINE_ENDPOINTS: ChanceProfile = { endpointScale: 10_000, resultScale: 1, outcomes: 2_560_000, wins: "up to", rounds: "each endpoint" };

/** The value between the endpoints at a level. */
export function interpolate(level: number, { low, high }: Endpoints, rounds: ChanceProfile["rounds"] = "difference") {
  return rounds === "difference" ? low + floorDiv((high - low) * (level - 1), 98) : floorDiv(low * (99 - level), 98) + floorDiv(high * (level - 1), 98);
}

/** How many of the profile's outcomes win. `late` multiplies the chance after the endpoints were joined. */
export function winning(profile: ChanceProfile, level: number, { low, high }: Endpoints, late = 1) {
  const scaled = { low: down(low * profile.endpointScale), high: down(high * profile.endpointScale) };
  const raw = interpolate(level, scaled, profile.rounds);
  return winningFrom(profile, raw, late);
}
/** The same, from the value between the endpoints. */
export function winningFrom(profile: ChanceProfile, raw: number, late = 1) {
  const threshold = down(profile.resultScale * raw * late);
  return clamp(threshold + (profile.wins === "up to" ? 1 : 0), 0, profile.outcomes);
}
export const probability = (profile: ChanceProfile, level: number, endpoints: Endpoints, late = 1) => winning(profile, level, endpoints, late) / profile.outcomes;
export const succeeds = (profile: ChanceProfile, level: number, endpoints: Endpoints, late = 1, random: Random = Math.random) =>
  Math.floor(random() * profile.outcomes) < winning(profile, level, endpoints, late);

/** DERIVED: what rolls that are made in order, up to the first that wins, give in the end: the chance of each, and of none. */
export function cascade(chances: readonly number[]) {
  let none = 1;
  const each = chances.map((chance) => { const here = none * chance; none *= 1 - chance; return here; });
  return { each, none };
}
/** The first that wins, in order; undefined when none does. Who can't have something must not be in the list. */
export const firstWin = <T>(things: readonly T[], wins: (thing: T) => boolean) => things.find(wins);
