import { definitions } from "./definitions.ts";
import type { Left } from "./production.ts";
import type { Recipe } from "./recipes.ts";
import type { Amount } from "./storage.ts";

/** What the cache does not say about making a thing: how long it takes, where, and what is left over. A record may be for several `items`. */
interface Work { item: number; ticks: number; at?: string; leaves?: Left[] }
const WORK = new Map((["mechanics/production", "wiki/production"] as const).flatMap((file) => definitions<Work & { items?: number[] }>(file)).flatMap((work) => (work.items ?? [work.item]).map((item) => [item, work] as const)));
const LOOKS = definitions<{ item?: number; category?: number; animation: number }>("mechanics/making-animations");
const byItem = new Map(LOOKS.filter((l) => l.item !== undefined).map((l) => [l.item, l.animation])), byCategory = new Map(LOOKS.filter((l) => l.category !== undefined).map((l) => [l.category, l.animation]));

/** Experience of a go where the cache's can't be read as usual; without `xp` nobody knows it. */
const EXPERIENCE = new Map(definitions<{ item?: number; items?: number[]; xp?: number }>("wiki/production-experience").flatMap(({ item, items, xp }) => (items ?? [item!]).map((id) => [id, xp] as const)));

/** Undefined when nobody has written down how long it takes or what it is worth: then it can't be made here yet. */
export const workOf = ({ entry }: Recipe): Work | undefined => (EXPERIENCE.has(entry) && EXPERIENCE.get(entry) === undefined ? undefined : WORK.get(entry));
/** The recipe with the experience that the game gives for it. */
export function withExperience(recipe: Recipe): Recipe {
  const points = EXPERIENCE.get(recipe.entry);
  return points === undefined ? recipe : { ...recipe, xp: recipe.xp.map((x) => ({ ...x, points })) };
}
/** What the player is seen doing: the animation that shows the product or a material, else that of the category. */
export const animationOf = ({ item, materials }: Recipe, category: number) => [item, ...materials.flat().map((m) => m.item)].map((id) => byItem.get(id)).find((a) => a !== undefined) ?? byCategory.get(category);

/** The empty vessel of a full one, for work that does not say what it leaves. */
const EMPTY = new Map(definitions<{ full: number; empty: number }>("mechanics/containers").map(({ full, empty }) => [full, empty]));

/** What is left of the materials of one go. */
export const leftOf = ({ leaves }: Work, taken: readonly Amount[]): readonly Left[] =>
  leaves?.filter(({ of }) => of === undefined || taken.some((t) => t.item === of)) ?? taken.flatMap(({ item, amount }) => (EMPTY.has(item) ? [{ item: EMPTY.get(item)!, amount, of: item }] : []));
