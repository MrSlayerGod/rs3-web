import type { CombatClass } from "../../rs3-formats/src/itemStats.ts";
import { prayerDrain } from "../../rs3-mechanics/src/life.ts";
import type { Modifier } from "../../rs3-mechanics/src/modifiers.ts";
import { AIM, POWER } from "./combat/loadout.ts";
import { prayerBonus, tellCombatStats } from "./combat/stats.ts";
import { definitions } from "./definitions.ts";
import type { Player } from "./player.ts";
import type { Skill } from "./skills.ts";

/** A record of data/rs3/wiki/prayers.json, which says what each field is. */
interface Prayer { prayer: number; name: string; varbit: number; style?: CombatClass; accuracy?: number; damage?: number; armour?: number; protects?: CombatClass; restores?: number; heals?: number }
const PRAYERS = new Map(definitions<Prayer>("wiki/prayers").map((p) => [p.prayer, p]));
/** What a prayer against a style takes off the damage of a monster (wiki "Protect from Melee" revision 36962382). */
export const PROTECTION = 0.5;

/** The config enum with the rows of the book. Params of a row: whether it holds a prayer in several strengths, and those; params of a prayer: level, what to say without it, tenths of its drain a minute. */
const BOOK = 6759, TIERED = 2961, TIERS = [2964, 2966, 2968], LEVEL = 2807, REFUSAL = 2808, DRAIN = 2945;
/** Varbit with the drain in tenths of a point a tick, for the game's windows; 9 bits. */
const SHOWN_DRAIN = 38915, MOST_SHOWN = 511;

const numberOf = (player: Player, prayer: number, param: number) => Number(player.world.data.struct(prayer)?.[param] ?? 0);
/** The prayers a player says now: of several strengths the best their level allows. */
export const prayersOf = (player: Player) => {
  const on = new Map<number, Prayer>(), level = player.skills.base("prayer");
  for (const p of PRAYERS.values()) if (player.world.data.struct(p.prayer) && player.vars.bit(p.varbit) && numberOf(player, p.prayer, LEVEL) <= level) on.set(p.varbit, p);
  return [...on.values()];
};

/** Turns the prayer in a row of the book on, or off. */
export function togglePrayer(player: Player, row: number) {
  const { data } = player.world, level = player.skills.base("prayer"), entry = Number(data.list(BOOK)?.get(row) ?? -1), struct = data.struct(entry);
  if (!struct) return;
  const choices = struct[TIERED] === 1 ? TIERS.map((param) => Number(struct[param] ?? -1)).filter((id) => data.struct(id)) : [entry];
  const best = [...choices].reverse().find((id) => numberOf(player, id, LEVEL) <= level) ?? choices[0], prayer = PRAYERS.get(best);
  if (prayer && player.vars.bit(prayer.varbit)) { turn(player, [prayer], 0); return; }
  const needed = numberOf(player, best, LEVEL);
  if (needed > level) { player.message(String(data.struct(best)?.[REFUSAL] || `You need a Prayer level of at least ${needed} to use this prayer.`)); return; }
  if (!prayer) { // what needs a quest or a reward says so itself; the others do what we have no content for
    const why = String(data.struct(best)?.[REFUSAL] ?? "");
    player.message(!why || /level of at least/.test(why) ? "Nothing interesting happens." : why);
    return;
  }
  if (player.prayerPoints <= 0) { player.message(OUT_OF_POINTS); return; }
  turn(player, prayersOf(player).filter((p) => excludes(p, prayer)), 0);
  turn(player, [prayer], 1);
}
const OUT_OF_POINTS = "You have run out of prayer points; you can recharge at an altar.";
export function stopPraying(player: Player) { turn(player, prayersOf(player), 0); }

function turn(player: Player, prayers: readonly Prayer[], on: 0 | 1) {
  if (!prayers.length) return;
  for (const { varbit } of prayers) player.vars.setBit(varbit, on);
  player.vars.setBit(SHOWN_DRAIN, Math.min(MOST_SHOWN, Math.floor(drainOf(player))));
  tellCombatStats(player);
}

/**
 * Prayers that can't be said together: two against styles, two for armour, and what helps different styles, or the same
 * one in the same way (wiki "Mystic Will" revision 36773352, "Charge" revision 36773355, "Protect from Melee" revision 36962382).
 */
const excludes = (a: Prayer, b: Prayer) => !!(a.protects && b.protects) || !!(a.armour && b.armour) || !!(a.style && b.style && (a.style !== b.style || (a.accuracy && b.accuracy) || (a.damage && b.damage)));

/** Tenths of a point a tick. DOCUMENTED: all prayers drain together (wiki "Prayer points" revision 37201678). */
const drainOf = (player: Player) => prayerDrain(prayersOf(player).reduce((sum, p) => sum + numberOf(player, p.prayer, DRAIN) * 10, 0), prayerBonus(player));
/** What a tick of prayer costs. Parts of a tenth are kept for the next one (UNRESOLVED: how the game rounds them). */
export function drainPrayer(player: Player) {
  const drain = drainOf(player);
  if (!drain) return;
  const owed = player.prayerOwed + drain, whole = Math.floor(owed + 1e-9);
  player.prayerOwed = owed - whole;
  player.prayerPoints -= whole;
  if (player.prayerPoints > 0) return;
  stopPraying(player);
  player.message(OUT_OF_POINTS);
}

/** What prayers do to accuracy, armour and damage; content puts it among everything else that does (`onModify`). */
export const prayerModifiers = (player: Player, skill: Skill | null): Modifier[] => prayersOf(player).flatMap((p): Modifier[] => [
  ...(p.accuracy && p.style && AIM[p.style] === skill ? [{ stage: "accuracy level", add: p.accuracy } as const] : []),
  ...(p.damage && p.style && POWER[p.style] === skill ? [{ stage: "damage", share: p.damage / 100 } as const] : []),
  ...(p.armour && skill === "defence" ? [{ stage: "armour level", add: p.armour } as const] : []),
]);
export const shielded = (player: Player, style: CombatClass) => prayersOf(player).some((p) => p.protects === style);
/** How many times as fast life points or drained levels come back. */
export const faster = (player: Player, what: "heals" | "restores") => prayersOf(player).reduce((most, p) => Math.max(most, p[what] ?? 1), 1);
