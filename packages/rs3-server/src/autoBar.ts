import type { CombatClass } from "../../rs3-formats/src/itemStats.ts";
import { BOOK_LISTS } from "./combat/abilities.ts";
import { AIM, styleOf } from "./combat/loadout.ts";
import type { Player } from "./player.ts";

/** Player varps: the game fills the action bar itself; the list (a config enum) it fills it from; and a count of the changes, at which the bar draws itself again. */
const IS_ON = 13846, LIST = 13848, CHANGES = 13849;
/** The config enums with the lists of each style, from a beginner's to an expert's: ranges of numbers, the last included. */
const LISTS: Record<CombatClass, [number, number][]> = {
  melee: [[17623, 17668]],
  magic: [[17525, 17527], [17583, 17588], [17614, 17620]],
  ranged: [[17696, 17706]],
  necromancy: [[17675, 17693]],
};
/** Params of an ability: the level it needs, and that it needs a weapon in each hand or a two-handed one. */
const LEVEL = 2807, TWO_WEAPONS = 2811, TWO_HANDED = 2812;

/** Fills the action bar with what suits the weapon and the level: the furthest list whose abilities can all be used. */
export function fitBar(player: Player) {
  const { vars, skills, world: { data } } = player;
  if (vars.get(IS_ON) !== 1) return;
  const weapon = styleOf(player), level = skills.base(AIM[weapon.style]);
  const canUse = (ability: number | string) => {
    const needs = data.struct(Number(ability));
    return !needs || (Number(needs[LEVEL] ?? 1) <= level && !needs[TWO_WEAPONS] && (!needs[TWO_HANDED] || weapon.twoHanded));
  };
  const numbers = LISTS[weapon.style].flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i));
  const list = numbers.reverse().find((id) => { const abilities = data.list(id); return abilities && [...abilities.values()].every(canUse); });
  if (list !== undefined && list !== vars.get(LIST)) vars.setAll({ [LIST]: list, [CHANGES]: vars.get(CHANGES) + 1 });
}

/** Varbits without which the bar is the player's own after all: the combat mode must be Revolution, and two others 0. DOCUMENTED: client script 1931. */
const MODE = 21685, REVOLUTION = 1, OTHERS = [27168, 38842];
/** Varps of the slots of the player's own bar, with the book of an ability from bit 17 and its number in it from bit 4. CAPTURE_VERIFIED: 1 and 100, a basic attack, at T0; 6 for all ten of a mage's bar (L0). */
const OWN_SLOTS = [739, 740, 741, 742, 743, 744, 745, 746, 747, 748, 749, 750, 4415, 4416];
/** The numbers of the books there, which are not those of the abilities' own param. DOCUMENTED: client script 5889. */
const BAR_BOOKS: Record<number, number | undefined> = { 1: BOOK_LISTS.melee, 3: BOOK_LISTS.defence, 4: BOOK_LISTS.constitution, 5: BOOK_LISTS.ranged, 6: BOOK_LISTS.magic, 17: BOOK_LISTS.necromancy };

/** The abilities on the bar, by config struct, from the first slot; undefined for an empty one. Players can't change their own bar yet. */
export function abilitiesOnBar({ vars, world: { data } }: Player): (number | undefined)[] {
  if (vars.get(IS_ON) === 1 && vars.bit(MODE) === REVOLUTION && OTHERS.every((varbit) => vars.bit(varbit) === 0)) return [...data.list(vars.get(LIST))?.values() ?? []].map(Number);
  return OWN_SLOTS.map((varp) => {
    const slot = vars.get(varp), book = BAR_BOOKS[slot >> 17 & 0x7f], ability = book && data.list(book)?.get(slot >> 4 & 0x1fff);
    return ability === undefined ? undefined : Number(ability);
  });
}
