import { baseMaxHeat, BASE_WORK, HEATING_TICKS, heatPerTick, maxHeat } from "../../../../rs3-mechanics/src/smithing.ts";
import { definitions } from "../../definitions.ts";
import type { GameData } from "../../gameData.ts";
import type { Player } from "../../player.ts";
import { recipeOf, type Recipe } from "../../recipes.ts";

/** The Smithing levels from which a metal is easier to work (data/rs3/mechanics/smithing-metals.json). */
export interface Metal { name: string; bar: number; smeltFaster: number[]; heatFaster: number[]; hotter: number[]; startsHot: number; harder: number; extraBar: number }
const METALS = definitions<Metal>("mechanics/smithing-metals"), byBar = new Map(METALS.map((m) => [m.bar, m]));
export const metalOfBar = (bar: number): Metal | undefined => byBar.get(bar);

/** Item param of an upgrade: the item it is an upgrade of. */
const BASE = 7806;
export const baseOf = (data: GameData, item: number) => Number(data.item(item)?.params[BASE] ?? item);
/** The metal an item is made of: that of its bars, or of the item it improves. Undefined for what has no levels of its own, e.g. masterwork. */
export function metalOf(data: GameData, recipe: Recipe): Metal | undefined {
  const bar = recipe.materials.flat().map((m) => m.item).find((item) => byBar.has(item));
  if (bar !== undefined) return byBar.get(bar);
  const base = baseOf(data, recipe.entry), of = base === recipe.entry ? undefined : recipeOf(data, base);
  return of && metalOf(data, of);
}

const reached = (level: number, levels: readonly number[]) => levels.filter((l) => level >= l).length;
/** DOCUMENTED (client script 2546): boosted levels count, and all of this changes as soon as they do. */
export function heatOf({ skills }: Player, metal: Metal | undefined) {
  const smithing = skills.level("smithing"), firemaking = skills.level("firemaking"), base = baseMaxHeat(smithing, firemaking);
  const most = maxHeat(smithing, firemaking, metal ? 50 * reached(smithing, metal.hotter) : 0);
  return { base, most, perTick: heatPerTick(most, HEATING_TICKS[metal ? reached(smithing, metal.heatFaster) : 0]) };
}
/** What a blow does before heat counts. */
export const baseWork = ({ skills }: Player, metal: Metal | undefined) => BASE_WORK + Number(metal !== undefined && skills.level("smithing") >= metal.harder);
export const startsHot = ({ skills }: Player, metal: Metal | undefined) => metal !== undefined && skills.level("smithing") >= metal.startsHot;

/**
 * Ticks for a bar. CAPTURE_VERIFIED: 4 for bronze at level 1 (T578, T582, T586). DERIVED: 3 and 2 from the 25% and 50% that the
 * skill guide of this revision promises; the wiki ("Smithing" revision 37332242) still has 5, 4 and 3.
 */
export const smeltingTicks = ({ skills }: Player, metal: Metal | undefined) => 4 - (metal ? reached(skills.level("smithing"), metal.smeltFaster) : 0);
