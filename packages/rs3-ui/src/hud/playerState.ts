import { RS3_SKILLS } from "../../../rs3-formats/src/itemStats.ts";
import { levelOf, xpForLevel } from "../../../rs3-mechanics/src/xp.ts";
import type { ServerPacket } from "../../../rs3-protocol/src/index.ts";
import { Changes } from "./changes.ts";

type Packet<T extends ServerPacket["type"]> = Extract<ServerPacket, { type: T }>;
export interface HeldItem { id: number; amount: number; vars: readonly number[] }
export interface Stat { /** as it is now, with boosts */ level: number; xp: number }

/** The level without boosts that so many points of experience are worth in a skill. */
export const levelAt = (skill: number, xp: number) => levelOf(RS3_SKILLS[skill], xp * 10);

/** Set in the number of a container that is of the player one trades with. Scripts hear of both by the plain number [C: script 150, 695]. */
export const OTHER = 1 << 16;
const CONSTITUTION = 3;

/** What the server told about the player's items and skills. */
export class PlayerState {
  readonly itemChanges = new Changes();
  readonly statChanges = new Changes();
  private readonly containers = new Map<number, Map<number, HeldItem>>();
  private readonly stats = new Map<number, Stat>();

  items({ container: id, other, reset, slots }: Packet<"items">) {
    const container = other ? id | OTHER : id;
    let held = this.containers.get(container);
    if (!held || reset) this.containers.set(container, (held = new Map()));
    for (const { slot, item, amount, vars } of slots) if (item < 0) held.delete(slot); else held.set(slot, { id: item, amount, vars });
    this.itemChanges.mark(id);
  }
  item(container: number, slot: number): HeldItem | undefined { return this.containers.get(container)?.get(slot); }
  itemsIn(container: number): HeldItem[] { return [...this.containers.get(container)?.values() ?? []]; }

  learn({ stats }: Packet<"stats">) { for (const { skill, level, xp } of stats) { this.stats.set(skill, { level, xp }); this.statChanges.mark(skill); } }
  /** A player starts with every skill at 1 and Constitution at 10. */
  stat(skill: number): Stat { return this.stats.get(skill) ?? (skill === CONSTITUTION ? { level: 10, xp: xpForLevel(10) } : { level: 1, xp: 0 }); }
}
