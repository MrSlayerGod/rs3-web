import { xpByWork } from "../../../../rs3-mechanics/src/smithing.ts";
import type { GameData } from "../../gameData.ts";
import type { Player } from "../../player.ts";
import { recipeOf, type Recipe } from "../../recipes.ts";

/** The item that is begun at an anvil and stays in the backpack until it is done. */
export const UNFINISHED = 47068;
/** The cache's list of everything it can become; its number is kept on the item. DOCUMENTED: cache 20261212, enum 15095. */
const PRODUCTS = 15095;
/**
 * Flags beside the heat. CAPTURE_VERIFIED: T613 to T648: the second is there whenever it has heat, the third always.
 * UNRESOLVED: what they mean; by their names (heated_normally, below_high_heat, revision 949) they count for achievements.
 */
const WARM = 1 << 17, ALWAYS = 1 << 18;

/** `work` of what the recipe needs, heat, and the experience still in it, in tenths. */
export interface Project { slot: number; product: number; work: number; heat: number; xpLeft: number }

/** The experience for so much work, in tenths of which the last is still in the item: 281 left after 13 of 200 (T615). */
export const xpLeftAt = ({ xp: [first], work }: Recipe, done: number) => { const total = first ? first.points * 10 : 0; return Math.ceil(total - xpByWork(total, done, work) - 1e-6); };

/** CAPTURE_VERIFIED: T613 to T648: the item's variables, as client script 5828 reads them for the tooltip. */
export function itemOf(data: GameData, { product, work, heat, xpLeft }: Omit<Project, "slot">) {
  const index = [...data.list(PRODUCTS) ?? []].find(([, item]) => Number(item) === product)?.[0];
  if (index === undefined) throw new Error(`item ${product} can't be an unfinished one`);
  return { id: UNFINISHED, amount: 1, vars: [0, (work << 16) | index, xpLeft, ALWAYS | (heat ? WARM : 0) | heat] };
}
export const isProduct = (data: GameData, item: number) => [...data.list(PRODUCTS) ?? []].some(([, id]) => Number(id) === item);

/** The unfinished items of a player. DOCUMENTED (wiki "Unfinished smithing item" revision 37257367): the first in the backpack is the one that is worked. */
export function projectsOf({ backpack, world: { data } }: Player): Project[] {
  return backpack.slots.flatMap((item, slot) => {
    const [, what, xpLeft, state] = item?.id === UNFINISHED ? item.vars ?? [] : [], product = what === undefined ? undefined : data.list(PRODUCTS)?.get(what & 0xffff);
    return product === undefined ? [] : [{ slot, product: Number(product), work: what! >>> 16, heat: state! & 0xffff, xpLeft: xpLeft! }];
  });
}
export const recipeFor = ({ world: { data } }: Player, { product }: Project) => recipeOf(data, product)!;
export function keep({ backpack, world: { data } }: Player, project: Project) { backpack.set(project.slot, itemOf(data, project)); }
