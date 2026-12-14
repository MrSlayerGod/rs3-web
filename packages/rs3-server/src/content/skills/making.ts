import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content } from "../../content.ts";
import type { GameData } from "../../gameData.ts";
import { MakeIndex, menuOf, productsOf, type Found } from "../../makeMenu.ts";
import { chooseToMake, showProgress, STOP_BUTTONS } from "../../makeWindow.ts";
import type { Player } from "../../player.ts";
import { batches, produce, refusal, type Making, type Outcome } from "../../production.ts";
import { recipeOf, type Recipe } from "../../recipes.ts";
import { stillAt } from "../../repeat.ts";
import { animationOf, leftOf, withExperience, workOf } from "../../workplace.ts";

/** Menus and categories of the window for what is made in the hands (cache 20261212, its titles). */
const Hands = { wood: 6939, strings: 6941, feathers: 6943, tips: 6945, chisel: 6981, leather: 8403, cloth: 8405, potions: 6838, grinding: 6832, glass: 6977, amulets: 6986, clay: 7012, urnRunes: 7008, mixing: 6784, dairy: 6803, seedlings: 6821 };
/** What divine energy is woven into; not looked in when energy is used on something, as the wiki has it start from the energy. */
const ENERGY = 7812;
/**
 * Where an option of an item leads. The words are the cache's, and so is which products use the item; that the game
 * looks in these menus, in this order, is DERIVED from that.
 */
const OPTIONS: Readonly<Record<string, readonly number[]>> = {
  Craft: [Hands.wood, Hands.chisel, Hands.leather, Hands.cloth, Hands.glass, Hands.strings, Hands.tips], Fletch: [Hands.strings, Hands.wood], Bundle: [Hands.wood], "Fletch into shards": [Hands.wood],
  String: [Hands.strings, Hands.amulets], Feather: [Hands.feathers, Hands.tips], "'Flight'": [Hands.feathers], Tip: [Hands.tips], Charge: [Hands.tips], Focus: [Hands.tips],
  Clean: [Hands.potions], Mix: [Hands.potions], Make: [Hands.potions], Crush: [Hands.potions, Hands.grinding], Grind: [Hands.grinding], Powder: [Hands.grinding], Slice: [Hands.grinding], Mould: [Hands.clay], Weave: [ENERGY],
};
const NOTHING = "Nothing interesting happens.", NOT_YET = "You can't make that here yet.";

/** A spool of thread lasts five pieces of work, or four of hard leather (wiki "Thread" revision 37240013, DOCUMENTED); counted in twentieths. */
const THREAD = 1734, SPOOL = 20, HARD_LEATHER = 8407;
const COINS = 995;
const stitch = (category: number) => SPOOL / (category === HARD_LEATHER ? 4 : 5);
/** The kinds of place that need no place. */
const ANYWHERE = [undefined, "Backpack"];

/** Somewhere to work: its menus, what the wiki calls it, and whether the player still can. The others are as in `Making`. */
export interface Place extends Pick<Making, "first" | "animation" | "sound"> { menus: readonly number[]; names: readonly string[]; there(): boolean; outcome?(recipe: Recipe): Outcome | undefined }
export const placeAt = (player: Player, loc: PlacedLoc, menus: readonly number[], ...names: string[]): Place => ({ menus, names, there: () => stillAt(player, loc) });

const indexes = new WeakMap<GameData, Map<string, MakeIndex>>();
/** The products of these menus; worked out once. */
export function indexOf(data: GameData, menus: readonly number[]): MakeIndex {
  const known = indexes.get(data) ?? new Map<string, MakeIndex>(), key = menus.join();
  indexes.set(data, known);
  const index = known.get(key) ?? new MakeIndex(data, menus.map((id) => menuOf(data, id)));
  known.set(key, index);
  return index;
}

/** What each player made, the latest first; the window comes back to it (wiki "Make-X" revision 37341408: 9 February 2015, 26 October 2020). */
const made = new WeakMap<Player, number[]>();
/** Logs begin with incense sticks only for who made those last (same page: 8 December 2026). */
const INCENSE = 3531;
/** The product to begin with: the last one, else the one of the highest level they can make (same page: 13 July 2020), else the first. */
function first(player: Player, found: readonly Found[]): Found | undefined {
  const can = found.filter(({ recipe }) => !refusal(player, recipe) && batches(player, recipe) > 0), level = ({ recipe }: Found) => Math.max(0, ...recipe.needs.map((n) => n.level));
  for (const entry of made.get(player) ?? []) { const again = can.find(({ recipe }) => recipe.entry === entry); if (again) return again; }
  return can.filter((f) => f.category !== INCENSE).reduce<Found | undefined>((best, f) => (best && level(best) >= level(f) ? best : f), undefined) ?? found[0];
}

/** Opens the window at one of these products, and makes what is chosen there. */
export async function makeOneOf(player: Player, found: readonly Found[], place?: Place) {
  const at = first(player, found);
  if (!at) { player.message(NOTHING); return; }
  const chosen = await chooseToMake(player, { menu: at.menu, category: at.category, product: at.recipe.entry });
  if (chosen) await make(player, recipeOf(player.world.data, chosen.product)!, chosen, place);
}
/** Opens a place's window where it was left, or at the first thing the player can make there. */
export function makeAt(player: Player, place: Place, item?: number) {
  const { data } = player.world, index = indexOf(data, place.menus);
  if (item !== undefined) return makeOneOf(player, index.from(item), place);
  const all = place.menus.map((id) => menuOf(data, id)).flatMap((menu) => menu.categories.flatMap((category) => productsOf(data, category).flatMap((id) => { const recipe = recipeOf(data, id); return recipe ? [{ menu, category, recipe }] : []; })));
  return makeOneOf(player, all, place);
}

/** Makes a product of the window a number of times, with the window that counts. */
export async function make(player: Player, recipe: Recipe, { category, times }: { category: number; times: number }, place?: Place): Promise<number> {
  const work = workOf(recipe);
  if (!work) { player.message(NOT_YET); return 0; }
  if (!ANYWHERE.includes(work.at) && !place?.names.includes(work.at!)) { player.message(`You can only make that at: ${work.at!.toLowerCase()}.`); return 0; }
  made.set(player, [recipe.entry, ...(made.get(player) ?? []).filter((entry) => entry !== recipe.entry)]);
  const total = Math.min(times, batches(player, recipe)), sews = recipe.tools.some((any) => any.includes(THREAD)), progress = showProgress(player, recipe.item, total, category, work.ticks);
  let points = 0;
  return player.tidyAfter(() => produce(player, {
    recipe: withExperience(recipe), times: total, every: Math.max(1, work.ticks), animation: place?.animation ?? animationOf(recipe, category), there: place?.there, first: place?.first, sound: place?.sound, outcome: () => place?.outcome?.(recipe), leaves: (taken) => leftOf(work, taken),
    then(goes, gained) {
      points += gained;
      progress.update(total - goes, Math.round(points * 10));
      if (sews) useThread(player, category);
    },
  }), () => progress.close());
}

/** UNRESOLVED: where the game counts how much of a spool is left. Here it is the player's, so it stays when they leave or drop the thread. */
function useThread(player: Player, category: number) {
  const used = (player.counters.get("thread") ?? 0) + stitch(category), empty = used >= SPOOL;
  if (empty) player.backpack.remove(THREAD);
  player.counters.set("thread", empty ? 0 : used);
}

/** Everything that is made by using an item, or one on another: of any family whose recipe the cache has. */
export function making(game: Content) {
  for (const [option, menus] of Object.entries(OPTIONS)) game.onItem("any", option, async (player, { id }) => {
    const { data } = player.world, at = menus.map((menu) => indexOf(data, [menu]).from(id)).find((found) => found.length);
    await makeOneOf(player, at ?? []);
  });
  game.onItemOnItem("any", "any", (player, item, on) => makeOneOf(player, indexOf(player.world.data, Object.values(Hands)).with(item.id, on.id)));
  // what costs coins may come out of the money pouch (cache: tanning has coins among its materials); nothing made goes into it
  game.storage({ fills: "when full", room: () => 0, add() {}, count: ({ coinPouch }, item) => (item === COINS ? coinPouch.count(COINS) : 0), remove: ({ coinPouch }, item, amount) => { coinPouch.remove(item, amount); } });
  for (const button of STOP_BUTTONS) game.onButton(button, (player) => player.interrupt());
}
