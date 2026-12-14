import type { GameData } from "./gameData.ts";
import { recipeOf, type Recipe } from "./recipes.ts";

/**
 * What the game's window for making things can show. The cache has it all: an enum of products per category, and per
 * menu one with its categories, followed by one with their names (cache 20261212, DOCUMENTED).
 */
export interface Menu { /** the enum with the categories, or null for a menu that is just one */ root: number | null; categories: readonly number[]; /** the enum with their names where that is not the next one */ names?: number }

/** A menu by the number of its enum of categories, or of its only category. */
export function menuOf(data: GameData, id: number): Menu {
  const names = data.list(id + 1), entries = [...data.list(id) ?? []], isRoot = entries.length > 0 && entries.every(([key]) => typeof names?.get(key) === "string");
  return isRoot ? { root: id, categories: entries.map(([, category]) => Number(category)) } : { root: null, categories: [id] };
}
export const namesOf = ({ root, names }: Menu) => names ?? (root === null ? -1 : root + 1);

/** The products of a category in the order of the window, which counts them from 0. */
export const productsOf = (data: GameData, category: number) => [...data.list(category) ?? []].sort(([a], [b]) => a - b).map(([, item]) => Number(item));

/** A product and where it is in the window. */
export interface Found { menu: Menu; category: number; recipe: Recipe }

/** Finds products by what they are made of, over a number of menus. */
export class MakeIndex {
  private readonly uses = new Map<number, Found[]>();

  constructor(data: GameData, menus: readonly Menu[]) {
    for (const menu of menus) for (const category of menu.categories) for (const product of new Set(productsOf(data, category))) {
      const recipe = recipeOf(data, product);
      if (!recipe) continue;
      const found = { menu, category, recipe };
      for (const item of new Set([...recipe.tools.flat(), ...recipe.materials.flat().map((m) => m.item)])) this.uses.set(item, [...this.uses.get(item) ?? [], found]);
    }
  }
  /** Everything that takes all of these items, as a material or a tool. */
  with(...items: number[]): Found[] {
    const [first, ...others] = items.map((item) => this.uses.get(item) ?? []);
    return (first ?? []).filter((found) => others.every((list) => list.includes(found)));
  }
  /** Everything that uses an item up. */
  from(item: number): Found[] { return this.with(item).filter(({ recipe }) => recipe.materials.flat().some((m) => m.item === item)); }
}
