import type { CombatClass } from "../../../rs3-formats/src/itemStats.ts";
import type { Player } from "../player.ts";

/** Bars above someone's head, filled from 0 to 255. */
export const LIFE_BAR = 0, ADRENALINE_BAR = 7, FULL_BAR = 255;
export const barOf = (now: number, most: number) => Math.floor((now * FULL_BAR) / most);

/**
 * Hit marks as who fights sees them, the one of a critical hit after it; others see paler ones. CAPTURE_VERIFIED: melee
 * T688, ranged T729 and T732, magic T932. DERIVED: Necromancy, whose marks in the cache change with the same kind of setting.
 */
const MARKS: Record<CombatClass, { own: number; others: number }> = { melee: { own: 133, others: 150 }, ranged: { own: 136, others: 153 }, magic: { own: 139, others: 156 }, necromancy: { own: 477, others: 487 } };
const MISS = { own: 482, others: 492 };
export function markOf(style: CombatClass, critical: boolean, damage: number) {
  const { own, others } = MARKS[style];
  return damage ? { own: own + Number(critical), others: others + Number(critical) } : MISS;
}

/** Player varp with the adrenaline, 1000 at most. */
const ADRENALINE = 679;
export const FULL_ADRENALINE = 1000;
export const adrenalineOf = (player: Player) => player.vars.get(ADRENALINE);
/** `quietly` without a bar, as when it drains. */
export function changeAdrenaline(player: Player, by: number, quietly = false) {
  const adrenaline = Math.max(0, Math.min(FULL_ADRENALINE, adrenalineOf(player) + by));
  player.vars.set(ADRENALINE, adrenaline);
  player.bar(ADRENALINE_BAR, quietly ? null : barOf(adrenaline, FULL_ADRENALINE));
}
