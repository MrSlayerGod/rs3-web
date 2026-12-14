/**
 * Pickpocketing, revision 952. DOCUMENTED: wiki "Thieving" revision 37237960, "Core mechanics". A chance in percent: 75 at
 * the level a target asks for and one more for each level above it, a head start for the first tries on one target, and
 * after those a quarter less for each further try, until the player is caught or turns to someone else.
 */
const AT_FIRST = 75, WEARINESS = 0.25;

export interface HeadStart { percent: number; tries: number }
export function headStart(level: number): HeadStart {
  if (level >= 100) return { percent: 25, tries: 25 };
  return { percent: level > 50 ? 25 : level > 30 ? 20 : 15, tries: 10 };
}

/**
 * Percent that try number `attempt`, from 1, works; more than 100 is certain. `bonus` is what a player has for it.
 * DERIVED: that the head start ends after its tries and that the first of the later ones already loses a quarter.
 */
export function pickpocketChance(level: number, needed: number, attempt: number, bonus = 0): number {
  const { percent, tries } = headStart(needed), late = Math.max(0, attempt - tries);
  return AT_FIRST + (level - needed) + (late ? -late * WEARINESS : percent) + bonus;
}

/** Life points that getting caught takes: a number and a share of the base life points. UNRESOLVED: the rounding, down here. */
export const caughtDamage = (damage: number, percent: number, baseLifePoints: number) => damage + Math.floor((baseLifePoints * percent) / 100);
