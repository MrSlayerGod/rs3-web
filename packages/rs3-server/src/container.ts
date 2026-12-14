import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import type { GameData } from "./gameData.ts";

/** `vars`: the item's own variables, by number, e.g. how hot an unfinished one is. */
export interface Item { id: number; amount: number; vars?: number[] }

export const MAX_AMOUNT = 0x7fffffff;
const ALWAYS = 1, NEVER = 2;

/**
 * A row of slots with items: the backpack, what is worn, the bank. Changed slots are sent to the player
 * after everything else of the tick, as in the live game: its scripts draw what depends on both when the items come.
 */
export class Container {
  readonly id: number;
  readonly slots: (Item | null)[];
  private readonly data: GameData;
  private readonly send: (packet: ServerPacket) => void;
  private readonly stackAll: boolean;
  private readonly changed = new Set<number>();

  /** `stackAll`: equal items share a slot even if they don't in the backpack, as in the bank. */
  constructor(id: number, size: number, data: GameData, send: (packet: ServerPacket) => void, stackAll = false) {
    this.id = id; this.data = data; this.send = send; this.stackAll = stackAll;
    this.slots = new Array(size).fill(null);
  }

  get free() { return this.slots.filter((s) => !s).length; }
  get items() { return this.slots.filter((s) => s !== null); }
  count(id: number) { return this.slots.reduce((sum, s) => sum + (s?.id === id ? s.amount : 0), 0); }
  has(id: number, amount = 1) { return this.count(id) >= amount; }
  stacks(id: number) {
    const kind = this.data.item(id)?.stackability;
    return kind === ALWAYS || (this.stackAll && kind !== NEVER);
  }

  /** The slot that more of an item goes to, or -1. One with variables of its own stays by itself. */
  private static stackIn(slots: readonly (Item | null)[], id: number) { return slots.findIndex((s) => s?.id === id && !s.vars); }

  /** How many more of an item fit. */
  space(id: number) {
    if (!this.stacks(id)) return this.free;
    const stack = this.slots[Container.stackIn(this.slots, id)];
    return stack ? MAX_AMOUNT - stack.amount : this.free ? MAX_AMOUNT : 0;
  }

  /** Puts items in and returns how many fitted. */
  add(id: number, amount = 1): number {
    const fits = Math.min(amount, this.space(id));
    if (fits <= 0) return 0;
    if (this.stacks(id)) {
      const at = Container.stackIn(this.slots, id);
      if (at >= 0) this.set(at, { id, amount: this.slots[at]!.amount + fits });
      else this.set(this.slots.indexOf(null), { id, amount: fits });
      return fits;
    }
    const empty = this.slots.flatMap((s, i) => (s ? [] : [i])).slice(0, fits);
    this.change(empty.map((slot) => [slot, { id, amount: 1 }]));
    return fits;
  }

  /** Takes items out, from one slot or wherever they are. Takes nothing and returns false when there are too few. */
  remove(id: number, amount = 1, slot?: number): boolean {
    if (slot !== undefined ? this.slots[slot]?.id !== id || this.slots[slot].amount < amount : !this.has(id, amount)) return false;
    const changes: [number, Item | null][] = [];
    for (const at of slot !== undefined ? [slot] : this.slots.keys()) {
      const item = this.slots[at];
      if (item?.id !== id || !amount) continue;
      const taken = Math.min(amount, item.amount);
      amount -= taken;
      changes.push([at, item.amount > taken ? { id, amount: item.amount - taken } : null]);
    }
    this.change(changes);
    return true;
  }

  /** The slots as they would be with all of these in them too, or null when there is no room for that. Changes nothing. */
  with(items: readonly Item[]): (Item | null)[] | null {
    const slots = [...this.slots];
    for (const item of items) {
      const same = !item.vars && this.stacks(item.id) ? Container.stackIn(slots, item.id) : -1, amount = item.amount + (slots[same]?.amount ?? 0);
      const at = same >= 0 ? same : slots.indexOf(null);
      if (at < 0 || amount > MAX_AMOUNT) return null;
      slots[at] = { ...item, amount };
    }
    return slots;
  }
  /** Has these in its slots from now on. */
  become(slots: readonly (Item | null)[]) { this.change(slots.flatMap((item, slot): [number, Item | null][] => (item === this.slots[slot] ? [] : [[slot, item]]))); }

  set(slot: number, item: Item | null) { this.change([[slot, item]]); }
  swap(a: number, b: number) { this.change([[a, this.slots[b]], [b, this.slots[a]]]); }
  clear() { this.slots.fill(null); this.sendAll(); }

  sendAll() { this.changed.clear(); this.send(this.packet(true, [...this.slots.keys()].filter((i) => this.slots[i]))); }

  get saved(): (Item | null)[] { return this.slots; }
  restore(saved: (Item | null)[]) { this.slots.forEach((_, i) => { this.slots[i] = saved[i] ?? null; }); }

  /** Sends what changed now and not after the tick, for a window whose scripts, sent next, read what is in here. */
  tell() {
    if (this.changed.size) this.send(this.packet(false, [...this.changed]));
    this.changed.clear();
  }

  private change(changes: [slot: number, item: Item | null][]) {
    if (!this.changed.size) setImmediate(() => this.tell());
    for (const [slot, item] of changes) { this.slots[slot] = item; this.changed.add(slot); }
  }
  private packet(reset: boolean, slots: number[]): ServerPacket {
    return { type: "items", container: this.id, other: false, reset, slots: slots.map((slot) => ({ slot, item: this.slots[slot]?.id ?? -1, amount: this.slots[slot]?.amount ?? 0, vars: this.slots[slot]?.vars ?? [] })) };
  }
}
