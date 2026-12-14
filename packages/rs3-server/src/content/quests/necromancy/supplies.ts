import type { Player } from "../../../player.ts";
import { tell } from "./run.ts";
import { NO_ROOM } from "./words.ts";

const GIVEN = { id: 9704, volume: 150 };
export type Things = readonly { item: number; amount: number }[];

/** What somebody still needs to have with them. */
export const lacking = ({ backpack }: Player, things: Things): Things => things.flatMap(({ item, amount }) => (backpack.has(item, amount) ? [] : [{ item, amount: amount - backpack.count(item) }]));

/**
 * Gives things that are needed now, all or nothing, with the game's box. CAPTURE_VERIFIED for who has none of them. [I]: that it is never more than is missing,
 * comes out of their bank first, as there is none in the copy, and that who has no room gets it when they ask again: false for those.
 */
export async function hand(player: Player, things: Things, text: string): Promise<boolean> {
  const { backpack, bank } = player, missing = lacking(player, things);
  if (!missing.length) return true;
  const slots = backpack.with(missing.flatMap(({ item, amount }) => (backpack.stacks(item) ? [{ id: item, amount }] : Array.from({ length: amount }, () => ({ id: item, amount: 1 })))));
  if (!slots) { await tell(player, NO_ROOM); return false; }
  for (const { item, amount } of missing) bank.remove(item, Math.min(amount, bank.count(item)));
  backpack.become(slots);
  player.sound(GIVEN.id, GIVEN);
  for (const { item } of missing) await player.objectBox(item, text);
  return true;
}
/** The same for a thing of one's own, which they may be wearing. */
export const handOnce = async (player: Player, item: number, text: string) => player.worn.has(item) || hand(player, [{ item, amount: 1 }], text);
