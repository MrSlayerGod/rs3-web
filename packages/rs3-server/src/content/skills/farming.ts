import { patches } from "./patches.ts";
import { GROWTH_TICKS } from "../../../../rs3-mechanics/src/farming.ts";
import type { Container } from "../../container.ts";
import type { Content, HeldItem } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import { earn } from "../../effects.ts";
import type { Player } from "../../player.ts";
import { refusal } from "../../production.ts";
import { recipeOf } from "../../recipes.ts";

/** Watering cans from empty to eight doses; 5332 is a second one without water that the cache has. */
const CANS = [5331, 5333, 5334, 5335, 5336, 5337, 5338, 5339, 5340];
const POTS = definitions<{ seedling: number; watered: number; sapling: number }>("mechanics/saplings");
const SAPLINGS = new Map(POTS.map(({ watered, sapling }) => [watered, sapling]));

/** Trees in plant pots. The patch module shares the personal five-minute growth rhythm. */
export function farming(game: Content) {
  patches(game);
  for (const { seedling, watered } of POTS) {
    game.onItem(seedling, "Water", (player, pot) => water(player, pot, watered));
    for (const can of CANS.slice(1)) game.onItemOnItem(can, seedling, (player, a, b) => water(player, a.id === seedling ? a : b, watered));
  }
  // DOCUMENTED: wiki Farming 37325555 and Seedling 37120496: seedlings grow offline; login/logout resets the personal tick.
  game.onEnter((player) => {
    const due = player.counters.get("farming seedlings due");
    if (due !== undefined && due <= Date.now()) { for (const container of [player.backpack, player.bank]) grow(container); player.counters.delete("farming seedlings due"); }
    const { world } = player, later = () => world.after(GROWTH_TICKS, () => {
      if (!world.online.includes(player)) return;
      for (const container of [player.backpack, player.bank]) grow(container);
      player.counters.delete("farming seedlings due");
      later();
    });
    later();
  });
  game.onLeave(player => { if ([player.backpack, player.bank].some(c => c.items.some(i => SAPLINGS.has(i.id)))) player.counters.set("farming seedlings due", Date.now() + 300_000); });
}

/** One dose for each pot. UNRESOLVED: how long it takes, what it looks like and what the game says; here it is done at once. */
function water(player: Player, pot: HeldItem, watered: number) {
  const { backpack, world } = player, dose = CANS.findIndex((can, i) => i > 0 && backpack.has(can)), recipe = recipeOf(world.data, watered)!;
  const problem = refusal(player, recipe) ?? (dose < 0 ? "You need a watering can with water in it to do that." : undefined);
  if (problem) { player.message(problem); return; }
  backpack.set(backpack.slots.findIndex((s) => s?.id === CANS[dose]), { id: CANS[dose - 1], amount: 1 });
  backpack.set(pot.slot, { id: watered, amount: 1 });
  player.counters.set("farming seedlings due", player.counters.get("farming next growth") ?? Date.now() + 300_000);
  for (const { skill, points } of recipe.xp) earn(player, skill, points);
}

/** Seedlings with water become saplings where they are; in the bank they join those of their kind. */
function grow(container: Container) {
  container.slots.forEach((pot, slot) => {
    const sapling = pot && SAPLINGS.get(pot.id);
    if (!sapling) return;
    container.set(slot, null);
    if (container.stacks(sapling) && container.has(sapling)) container.add(sapling, pot.amount); else container.set(slot, { id: sapling, amount: pot.amount });
  });
}
