import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";
import { repeat, stillAt } from "../../repeat.ts";

export const BUCKET = 1925, BUCKET_OF_MILK = 1927;
/** Dairy cows are locs: the prized one and the ordinary ones. */
const COWS = [137437, 137442];
/** The cache's `milkit`; DOCUMENTED: 6 ticks for a bucket (wiki "Bucket of milk" revision 37342358). UNRESOLVED: whether the game goes on with the next bucket by itself, as here. */
const MILKING = 2305, TICKS = 6;

/** Milks until every bucket is full. The message is ours. */
export function milking(game: Content) {
  const milk = async (player: Player, cow: PlacedLoc) => {
    const { backpack } = player;
    if (!backpack.has(BUCKET)) { player.message("You need an empty bucket to milk a cow."); return; }
    await repeat(player, {
      every: TICKS, ahead: TICKS, animation: MILKING, ready: () => backpack.has(BUCKET) && stillAt(player, cow),
      act() { backpack.set(backpack.slots.findIndex((s) => s?.id === BUCKET), { id: BUCKET_OF_MILK, amount: 1 }); },
    });
  };
  game.onLoc(COWS, "Milk", milk);
  game.onItemOnLoc(BUCKET, COWS, (player, _, cow) => milk(player, cow));
}
