import type { Endpoints } from "./chance.ts";

/**
 * Woodcutting (spec 5), revision 952. DOCUMENTED: wiki "Woodcutting" and Module:SkillUtils, as noted in the OpenRS research.
 * Use these endpoints with the profile FINE_ENDPOINTS.
 */

/** DOCUMENTED: a try every 4 ticks for every tree. */
export const CHOP_TICKS = 4;
/** Power of a bronze hatchet; item param 485 has each one's. */
const BRONZE = 100;

/** `chop` and `ratio` belong to the tree, `power` to the hatchet. */
export function choppingEndpoints(chop: number, power: number, ratio: number): Endpoints {
  const low = chop + ((chop / 2) * (power - BRONZE)) / 100;
  return { low, high: low * ratio };
}
/** DOCUMENTED: after a log, the tree falls in `fell` of 256 cases. */
export const FELL_OUTCOMES = 256;
