/** Life and prayer points (spec 9), revision 952. DOCUMENTED: wiki "Constitution" revision 37341897. */

/** CAPTURE_VERIFIED at level 10: 1000, T0. Equipment and effects add to it. */
export const baseLifePoints = (constitution: number) => 100 * constitution;
/** What comes back outside a fight, every so many ticks. */
export const REGENERATION_TICKS = 10;
export const regeneration = (mostLifePoints: number) => Math.floor(mostLifePoints / 1000);

/** In points. CAPTURE_VERIFIED at level 1: 10, kept in tenths (T838). */
export const basePrayerPoints = (prayer: number) => 10 * prayer;

/** DOCUMENTED: boosted and drained levels move one towards normal each minute a player is in the game (wiki "Temporary skill boost" revision 37336862). */
export const LEVEL_RECOVERY_TICKS = 100;
/** DOCUMENTED: tenths of a point that all active prayers take in a tick: `perMinute` is their rates together, no less than 10 a minute whatever is worn (wiki "Prayer points" revision 37201678). */
export const prayerDrain = (perMinute: number, prayerBonus: number) => (perMinute > 0 ? Math.max(10, (perMinute * Math.max(0, 100 - prayerBonus)) / 100) / 10 : 0);
