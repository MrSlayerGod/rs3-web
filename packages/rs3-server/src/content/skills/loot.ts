import { between, type Random } from "../../../../rs3-mechanics/src/maths.ts";
import type { Player } from "../../player.ts";
import { FULL } from "../../repeat.ts";
import { room, store, type Amount } from "../../storage.ts";

interface Loot { item: number; least: number; most: number; weight?: number; of?: number }
/** What can be found in a pocket, a stall or a geode: `weight` out of `of`. */
export interface LootTable { always?: Loot[]; table?: Loot[] }

/** What one gets this time: what is always there, and one thing of the table at most. */
export function rollLoot({ always = [], table = [] }: LootTable, random: Random): Amount[] {
  let roll = random();
  const found = table.find(({ weight, of }) => (roll -= weight! / of!) < 0);
  return [...always, ...(found ? [found] : [])].map(({ item, least, most }) => ({ item, amount: between(least, most, random) }));
}

/** Puts it all away, or nothing when there is no room for it. */
export function take(player: Player, loot: readonly Amount[]) {
  const { backpack } = player, slots = loot.reduce((sum, { item, amount }) => sum + (backpack.stacks(item) ? Number(!backpack.has(item)) : amount), 0);
  if (slots > backpack.free || loot.some(({ item, amount }) => room(player, item) < amount)) { player.message(FULL); return false; }
  for (const { item, amount } of loot) store(player, item, amount);
  return true;
}
