import type { PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import type { LocChange } from "./ground.ts";

const key = (l: PlacedLoc) => `${l.id},${l.x},${l.y},${l.level},${l.type},${l.rotation}`;

/** How the world now differs from the map files, for players who come in later. */
export class LocChanges {
  private readonly removed = new Map<string, PlacedLoc>();
  private readonly added = new Map<string, PlacedLoc>();

  apply(change: LocChange) {
    for (const l of change.removed) if (!this.added.delete(key(l))) this.removed.set(key(l), l);
    for (const l of change.added) if (!this.removed.delete(key(l))) this.added.set(key(l), l);
  }

  get all(): LocChange { return { removed: [...this.removed.values()], added: [...this.added.values()] }; }
}
