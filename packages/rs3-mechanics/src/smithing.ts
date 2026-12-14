/**
 * Smithing on an anvil (spec 6), revision 952. DOCUMENTED: client script 2546 (cache
 * 20261212) for heat, and wiki "Smithing" revision 37332242, which agrees on the most heat, the bands and the work.
 * CAPTURE_VERIFIED at level 1: 306 most heat, 51 each tick in the forge, 10 per blow; 13 work at 10 heat (T615), 10 at none
 * (T617), 20 above 66% (T632 on); the band is the one before the blow takes its heat.
 */
export const BLOW_TICKS = 2, HEAT_PER_BLOW = 10, BASE_WORK = 10;

/** Most heat without what the metal adds. The bands count from this, not from what it adds. */
export const baseMaxHeat = (smithing: number, firemaking: number) => 300 + 3 * smithing + 3 * firemaking;
export const maxHeat = (smithing: number, firemaking: number, metalBonus = 0) => baseMaxHeat(smithing, firemaking) + metalBonus;
/** Ticks a forge takes from cold to full heat: without a milestone of the metal, with its first and with its second. */
export const HEATING_TICKS = [6, 4, 2] as const;
/** Heat from a tick in the forge, as script 2546 has it: what does not divide evenly is added whole, so that it does not take a tick more. */
export const heatPerTick = (most: number, ticks: number) => Math.floor(most / ticks) + (most % ticks);

/**
 * What heat does to a blow, in tenths. The bands begin above one and two thirds, the third rounded down (script 2546; the
 * wiki writes 33% and 66%). UNRESOLVED: whether heat right on an edge counts for the higher band; no recorded blow was there.
 */
export function heatFactor(heat: number, baseMost: number) {
  const third = Math.floor(baseMost / 3);
  return heat > 2 * third ? 20 : heat > third ? 16 : heat > 0 ? 13 : 10;
}
/** How far a blow gets. `share`: 0.5 for who lacks the item's level. UNRESOLVED: how a base that is not 10 rounds; down here, once, after the heat. */
export const blowWork = (heat: number, baseMost: number, base = BASE_WORK, share = 1) => Math.floor((base * heatFactor(heat, baseMost) * share) / 10);
export const heatAfterBlow = (heat: number) => Math.max(0, heat - HEAT_PER_BLOW);

/** CAPTURE_VERIFIED: T615 to T648: 300 tenths over 200 work left 281, 266, 236, 206 ..., and the last blow gave what was left. DERIVED: the experience that has been given by the time so much work is done, in the unit of `total`. */
export const xpByWork = (total: number, work: number, needed: number) => (total * Math.min(work, needed)) / needed;
