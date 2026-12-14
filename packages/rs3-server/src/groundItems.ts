import type { Tile } from "./actor.ts";
import type { Item } from "./container.ts";
import type { GameData } from "./gameData.ts";
import type { Player } from "./player.ts";

/** Ticks until an item someone dropped is there for everyone, and until it is gone. */
const PRIVATE_TICKS = 100, TOTAL_TICKS = 300;

export interface GroundItem extends Item, Tile {
  /** account of the only player who sees it, until `publicAt` */
  owner: string | null;
  publicAt: number;
  goneAt: number;
  /** where it belongs, if it is there again once it was taken */
  spawn?: ItemSpawn;
}
/** An item with a place of its own: back `every` so many ticks after it is taken, for all whom `when` accepts. */
export interface ItemSpawn extends Tile { item: number; amount?: number; every: number; when?(player: Player): boolean }

/** Accounts are the same in capitals and small letters. */
const accountOf = (player: Player) => player.account.toLowerCase();
export const visibleTo = (item: GroundItem, player: Player) => (!item.owner || item.owner === accountOf(player)) && (item.spawn?.when?.(player) ?? true);

/** Items lying on the ground. */
export class GroundItems {
  private items: GroundItem[] = [];
  private taken: { spawn: ItemSpawn; at: number }[] = [];
  private readonly data: GameData;
  private readonly now: () => number;

  constructor(data: GameData, now: () => number) { this.data = data; this.now = now; }

  get all(): readonly GroundItem[] { return this.items; }
  find(id: number, at: Tile, player: Player) { return this.items.find((i) => i.id === id && i.x === at.x && i.y === at.y && i.plane === at.plane && visibleTo(i, player)); }

  /** Puts an item down, for one player first or for everyone at once. Stackable ones join what the owner has there. */
  drop(item: Item, { x, y, plane }: Tile, player: Player | null = null, ticks = TOTAL_TICKS) {
    const owner = player && accountOf(player), now = this.now(), stacks = this.data.item(item.id)?.stackability === 1;
    const there = stacks ? this.items.find((i) => i.id === item.id && i.x === x && i.y === y && i.plane === plane && i.owner === owner && !i.spawn) : undefined;
    if (there) this.remove(there);
    const put = (amount: number) => this.items.push({ id: item.id, amount, x, y, plane, owner, publicAt: now + Math.min(PRIVATE_TICKS, ticks), goneAt: now + ticks });
    if (stacks) put(item.amount + (there?.amount ?? 0));
    else for (let i = 0; i < item.amount; i++) put(1);
  }

  place(spawn: ItemSpawn) { const { item, amount = 1, x, y, plane } = spawn; this.items.push({ id: item, amount, x, y, plane, owner: null, publicAt: 0, goneAt: Infinity, spawn }); }

  remove(item: GroundItem) {
    this.items = this.items.filter((i) => i !== item);
    if (item.spawn) this.taken.push({ spawn: item.spawn, at: this.now() + item.spawn.every });
  }

  tick() {
    const now = this.now();
    this.items = this.items.filter((i) => now < i.goneAt);
    for (const { spawn } of this.taken.filter(({ at }) => now >= at)) this.place(spawn);
    this.taken = this.taken.filter(({ at }) => now < at);
    for (const i of this.items) if (i.owner && now >= i.publicAt) i.owner = null;
  }
}
