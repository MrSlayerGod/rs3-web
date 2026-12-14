import { blockingOf } from "../../rs3-collision/src/regionCollision.ts";
import { sideOffset, type PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import type { LocType } from "../../rs3-formats/src/locType.ts";
import { hasOption, type Ground, type LocChange } from "./ground.ts";

const STRAIGHT_WALL = 0;
/** Open and closed versions of a door are separate loc configs, numbered at most this far apart. */
const PAIR_REACH = 8;
const OPEN = /^open$/i, CLOSE = /^close$/i, LOCKED = /^(unlock|pick-lock|knock-at)$/i;

/** Which way a door leaf turns when it opens, in quarter turns clockwise. */
type Turn = 1 | -1;

/**
 * Doors and gates. An opening door moves to the tile across its wall and turns a quarter clockwise; of a double
 * door the other leaf turns the other way. Measured in live captures (docs/formats/locs.md "Doors").
 */
export class Doors {
  private readonly ground: Ground;
  /** what to put back when a moved leaf is used again */
  private readonly moved = new Map<PlacedLoc, LocChange>();

  /** closed leaves of doors that stand open for who walks through (passage.ts), and the tick they close */
  readonly ajar = new Map<PlacedLoc, { closes: number }>();
  /** the leaves that stand there meanwhile: some have the id of the closed one, and must not be opened once more */
  readonly open = new Set<PlacedLoc>();

  constructor(ground: Ground) { this.ground = ground; }

  /** The door of those that someone clicked who saw it closed a moment ago. */
  ajarAt(at: { id: number; x: number; y: number; level: number }) { return [...this.ajar.keys()].find((l) => l.id === at.id && l.x === at.x && l.y === at.y && l.level === at.level); }

  isDoor(loc: PlacedLoc) { return loc.type === STRAIGHT_WALL && hasOption(this.ground.config(loc.id), /^(open|close)$/i); }

  /** The change that opens or closes a door, both leaves of a double one; null when it is locked. */
  use(loc: PlacedLoc): LocChange | null {
    const back = this.moved.get(loc);
    if (back) {
      for (const leaf of back.removed) this.moved.delete(leaf);
      return back;
    }
    const config = this.ground.config(loc.id);
    const leaves = hasOption(config, OPEN) ? this.closedLeaves(loc) : this.openLeaves(loc);
    if (leaves.some(({ leaf }) => this.isLocked(leaf))) return null;
    const change = { removed: leaves.map((l) => l.leaf), added: leaves.map(({ leaf, turn }) => (hasOption(config, OPEN) ? this.opened(leaf, turn) : this.closed(leaf, turn))) };
    for (const leaf of change.added) this.moved.set(leaf, { removed: change.added, added: change.removed });
    return change;
  }

  /** The leaves of a closed door as they stand when open, for doors that open only for a moment. */
  opening(loc: PlacedLoc, openIds: Readonly<Record<number, number>>): { closed: PlacedLoc; open: PlacedLoc }[] {
    return this.closedLeaves(loc).map(({ leaf, turn }) => {
      const [dx, dy] = sideOffset(leaf.rotation);
      return { closed: leaf, open: { ...leaf, id: openIds[leaf.id], x: leaf.x + dx, y: leaf.y + dy, rotation: (leaf.rotation + turn) & 3 } };
    });
  }

  /** This leaf and, in a double door, the one beside it. The leaf at the clockwise end of the wall turns clockwise. */
  private closedLeaves(loc: PlacedLoc): { leaf: PlacedLoc; turn: Turn }[] {
    const [dx, dy] = sideOffset(loc.rotation + 1);
    const ahead = this.leafAt(loc, dx, dy, loc.rotation, OPEN), behind = this.leafAt(loc, -dx, -dy, loc.rotation, OPEN);
    if (ahead) return [{ leaf: loc, turn: -1 }, { leaf: ahead, turn: 1 }];
    if (behind) return [{ leaf: loc, turn: 1 }, { leaf: behind, turn: -1 }];
    return [{ leaf: loc, turn: 1 }];
  }

  /** The same for a door the map has standing open: the leaves of a double one face each other. */
  private openLeaves(loc: PlacedLoc): { leaf: PlacedLoc; turn: Turn }[] {
    for (const turn of [1, -1] as const) {
      const wall = loc.rotation - turn, [dx, dy] = sideOffset(wall + 1);
      const other = this.leafAt(loc, -turn * dx, -turn * dy, (wall - turn) & 3, CLOSE);
      if (other) return [{ leaf: loc, turn }, { leaf: other, turn: -turn as Turn }];
    }
    return [{ leaf: loc, turn: 1 }];
  }

  private leafAt(loc: PlacedLoc, dx: number, dy: number, rotation: number, option: RegExp) {
    return this.ground.map.near(loc.x + dx, loc.y + dy, loc.plane, 0).find((l) => l.type === STRAIGHT_WALL && l.rotation === rotation && hasOption(this.ground.config(l.id), option));
  }

  private opened(leaf: PlacedLoc, turn: Turn): PlacedLoc {
    const [dx, dy] = sideOffset(leaf.rotation);
    return this.place(leaf, CLOSE, leaf.x + dx, leaf.y + dy, leaf.rotation + turn);
  }

  private closed(leaf: PlacedLoc, turn: Turn): PlacedLoc {
    const [dx, dy] = sideOffset(leaf.rotation - turn);
    return this.place(leaf, OPEN, leaf.x - dx, leaf.y - dy, leaf.rotation - turn);
  }

  private place(leaf: PlacedLoc, option: RegExp, x: number, y: number, rotation: number): PlacedLoc {
    const id = this.partner(leaf.id, option);
    return { ...leaf, id, x, y, rotation: rotation & 3, ...blockingOf(this.ground.config(id)!) };
  }

  /** The config with the same name and models that offers the option. Some doors have none and keep their own. */
  private partner(id: number, option: RegExp): number {
    const config = this.ground.config(id)!;
    for (let d = 1; d <= PAIR_REACH; d++) for (const other of [id + d, id - d]) {
      const c = this.ground.config(other);
      if (c && c.name === config.name && modelsOf(c) === modelsOf(config) && hasOption(c, option)) return other;
    }
    return id;
  }

  private isLocked(leaf: PlacedLoc) {
    const config = this.ground.config(leaf.id);
    return /locked/i.test(config?.name ?? "") || hasOption(config, LOCKED);
  }
}

const modelsOf = (c: LocType) => JSON.stringify(c.models ?? c.modelsAlt ?? []);
