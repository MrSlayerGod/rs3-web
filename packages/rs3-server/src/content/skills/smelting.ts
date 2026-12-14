import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content } from "../../content.ts";
import { showProgress } from "../../makeWindow.ts";
import type { Player } from "../../player.ts";
import { produce } from "../../production.ts";
import { recipeOf } from "../../recipes.ts";
import { stillAt } from "../../repeat.ts";
import { chooseMetalwork, smeltedList, type Choosing, type Step } from "./metalWindow.ts";
import { metalOfBar, smeltingTicks } from "./smithingMetals.ts";
import { playOne } from "./sounds.ts";
import { stationsOf } from "./stations.ts";
import { workOf } from "../../workplace.ts";

/** CAPTURE_VERIFIED: T578, T582, T586. The third sound by its name (ms2018_smelt_complete, revision 949). */
const INTO_FURNACE = 32626, START = 36284, DONE = [37140, 37145, 37148];
/** The cache's lists of bars; what else comes out of a furnace is cast, which takes a time of its own. */
const BARS = [7083, 2412];
/** DOCUMENTED: wiki "Smithing" revision 37332242. */
const EXTRA_PERCENT = 10;

/** What content with its own rules, e.g. a lesson, changes and wants to know. */
export interface SmeltingEvents { rows?: Choosing; did?(step: Step): void; /** after each go */ smelted?(made: number): void }

/** The window of a furnace, and then the work. */
export async function smelt(player: Player, furnace: PlacedLoc, { rows, did, smelted }: SmeltingEvents = {}) {
  const { data, random } = player.world, chosen = await chooseMetalwork(player, furnace, true, rows, did), recipe = chosen && recipeOf(data, chosen.product);
  if (!recipe) return;
  const list = smeltedList(data, recipe.entry), metal = metalOfBar(recipe.item), other = workOf(recipe)?.ticks;
  const ticks = list !== undefined && BARS.includes(list) ? () => smeltingTicks(player, metal) : other;
  if (list === undefined || ticks === undefined) { player.message("You can't make that here yet."); return; }
  player.sound(START, { volume: 150 });
  const { amount } = chosen, progress = showProgress(player, recipe.item, amount, list, typeof ticks === "number" ? ticks : ticks());
  let tenths = 0;
  await player.tidyAfter(() => produce(player, {
    recipe, times: amount, every: ticks, animation: INTO_FURNACE, there: () => stillAt(player, furnace),
    then(made, points) {
      playOne(player, DONE);
      tenths += Math.floor(points * 10 + 1e-6);
      progress.update(amount - made, tenths);
      if (metal && player.skills.level("smithing") >= metal.extraBar && random() * 100 < EXTRA_PERCENT) {
        player.metalBank.add(recipe.item, recipe.amount);
        player.message(`<col=00FF00>You manage to make ${recipe.amount} extra ${recipe.amount > 1 ? "bars! They've" : "bar! It has"} been sent to your metal bank.`);
      }
      smelted?.(made);
    },
  }), () => progress.close());
}

export function smelting(game: Content) {
  for (const option of ["Smelt", "Open smithing interface"]) game.onLoc(stationsOf("furnace"), option, (player, furnace) => smelt(player, furnace));
}
