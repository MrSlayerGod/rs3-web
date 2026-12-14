import type { Player } from "../player.ts";

/** A spell a staff can cast by itself. `type` is its element, numbered as NPCs' weaknesses: air, water, earth, fire. */
export interface Spell { struct: number; number: number; name: string; tier: number; type: number; level: number; runes: { item: number; amount: number; staff: number }[] }

/** Varbit: the spell that is set, by its number in the book; 0 for none. */
export const SET_SPELL = 43;
/** The config enum with the spells and magic abilities, by number. Params of a spell. */
const MAGIC_BOOK = 6740, Param = { number: 2793, name: 2794, level: 2807, book: 2871, element: 2873, combat: 2874, tier: 2879, firstRune: 2898, lastRune: 2912 };
/** The param with how many runes of each element a spell takes, that rune, and the param of a staff that stands in for it. */
const RUNES = [{ param: 2898, item: 556, staff: 972 }, { param: 2900, item: 555, staff: 973 }, { param: 2899, item: 557, staff: 974 }, { param: 2901, item: 554, staff: 975 }];
const STANDARD_BOOK = 0;

/**
 * A combat spell of the standard book by its number. DOCUMENTED: its struct in the cache. Undefined for those that take
 * other runes or come from another book, which is content we don't have.
 */
export function spellNumbered(player: Player, number: number): Spell | undefined {
  const { data } = player.world, struct = Number(data.list(MAGIC_BOOK)?.get(number) ?? -1), params = data.struct(struct), param = (id: number) => Number(params?.[id] ?? 0);
  if (!number || param(Param.combat) !== 1 || param(Param.book) !== STANDARD_BOOK) return undefined;
  const known = RUNES.map((r) => r.param), others = Object.keys(params!).map(Number).some((id) => id >= Param.firstRune && id <= Param.lastRune && !known.includes(id));
  const runes = RUNES.flatMap(({ param: id, item, staff }) => (param(id) ? [{ item, amount: param(id), staff }] : []));
  if (others || !runes.length) return undefined;
  return { struct, number, name: String(params![Param.name]), tier: param(Param.tier), type: param(Param.element), level: param(Param.level), runes };
}
/** The spell a player's staff casts. */
export const spellOf = (player: Player) => spellNumbered(player, player.vars.bit(SET_SPELL));

/** The first rune a player lacks for a spell; what their staff gives is not needed. */
export function missingRune(player: Player, spell: Spell) { return toPay(player, spell).find((r) => !player.backpack.has(r.item, r.amount)); }
const toPay = ({ worn, world: { data } }: Player, spell: Spell) => spell.runes.filter(({ staff }) => !worn.items.some(({ id }) => Number(data.item(id)?.params[staff] ?? 0) > 0));

/**
 * 15 casts in 100 use up their runes. DOCUMENTED: wiki "Magic" revision 37202395. MEASURED: 8 of 93 (L262 to L625), which
 * happens in 5 of 100 such fights, and at one in five, as Jagex' notes of 2 March 2026 have it, in 2 of 1000.
 */
const USED_UP = 0.15;
export function takeRunes(player: Player, spell: Spell) {
  if (player.world.random() < USED_UP) for (const { item, amount } of toPay(player, spell)) player.backpack.remove(item, amount);
}
