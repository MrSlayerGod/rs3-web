import type { Player } from "./player.ts";

/** Where things go besides the backpack: an ore box, a wood box, the metal bank. Content adds one with `game.storage`. */
export interface Storage {
  /** whether what comes in goes here before the backpack, or only when that is full */
  fills: "first" | "when full";
  /** how many more of an item fit for this player; 0 for what does not belong here, or when they don't have it with them */
  room(player: Player, item: number): number;
  add(player: Player, item: number, amount: number): void;
  /** how many are there to make things from; 0 when it is only for keeping */
  count(player: Player, item: number): number;
  remove(player: Player, item: number, amount: number): void;
  /** only what asks for it by the item that stands for this store may take from it; `first`: before the backpack. Without it everything may, after the backpack. */
  standIn?: { item: number; first: boolean };
}

/** How many more of an item the player has room for. */
export const room = (player: Player, item: number) => player.backpack.space(item) + player.world.content.storages.reduce((sum, s) => sum + s.room(player, item), 0);

/** Puts an item away: in what fills first, then the backpack, then the rest. Gives how many fitted. */
export function store(player: Player, item: number, amount = 1): number {
  const { storages } = player.world.content;
  let left = amount;
  const into = (kind: Storage["fills"]) => {
    for (const storage of storages) {
      const fits = storage.fills === kind ? Math.min(left, storage.room(player, item)) : 0;
      if (fits > 0) { storage.add(player, item, fits); left -= fits; }
    }
  };
  into("first");
  left -= player.backpack.add(item, left);
  into("when full");
  return amount - left;
}

const opened = ({ world }: Player, stored: readonly number[] = []) => world.content.storages.filter(({ standIn }) => !standIn || stored.includes(standIn.item));
/** How many of an item the player has to make things from; `stored`: the stores that count only for what asks for them. */
export const held = (player: Player, item: number, stored?: readonly number[]) => player.backpack.count(item) + opened(player, stored).reduce((sum, s) => sum + s.count(player, item), 0);

export interface Amount { item: number; amount: number; stored?: readonly number[] }
const added = (wanted: readonly Amount[]) => [...wanted.reduce((total, w) => total.set(w.item, { ...w, amount: (total.get(w.item)?.amount ?? 0) + w.amount }), new Map<number, Amount>()).values()];
/** Whether the player has all of it at once. */
export const hasAll = (player: Player, wanted: readonly Amount[]) => added(wanted).every(({ item, amount, stored }) => held(player, item, stored) >= amount);
/** How many of it would come out of the backpack, after the stores that are used before it. */
export const fromBackpack = (player: Player, { item, amount, stored }: Amount) =>
  Math.min(player.backpack.count(item), amount - Math.min(amount, opened(player, stored).filter((s) => s.standIn?.first).reduce((sum, s) => sum + s.count(player, item), 0)));

/**
 * Takes several items, or none when one of them is short. Gives the slot of the backpack the first one leaves empty, so
 * that what is made of it can take its place; undefined when there is none.
 */
export function takeAll(player: Player, wanted: readonly Amount[]): { emptied: number | undefined } | null {
  const { backpack } = player;
  if (!hasAll(player, wanted)) return null;
  let emptied: number | undefined;
  for (const { item, amount, stored } of added(wanted)) {
    let left = amount;
    const from = (first: boolean) => {
      for (const storage of opened(player, stored)) {
        const taken = (storage.standIn?.first ?? false) === first ? Math.min(left, storage.count(player, item)) : 0;
        if (taken > 0) { storage.remove(player, item, taken); left -= taken; }
      }
    };
    from(true);
    const here = Math.min(left, backpack.count(item)), slot = backpack.slots.findIndex((s) => s?.id === item);
    if (here) backpack.remove(item, here);
    if (here && emptied === undefined && !backpack.slots[slot]) emptied = slot;
    left -= here;
    from(false);
  }
  return { emptied };
}
