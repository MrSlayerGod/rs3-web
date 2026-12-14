import { blockingOf } from "../../rs3-collision/src/regionCollision.ts";
import type { PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "./actor.ts";
import type { Ground, LocChange } from "./ground.ts";
import { LocChanges } from "./locChanges.ts";

const GROUND_OBJECT = 10;

interface LocHost { readonly now: number; sendAll(packet: ServerPacket): void; after(ticks: number, then: () => void): void }

/** The objects of the world, and how they differ from the map files. Everybody sees the same ones. */
export class Locs {
  private readonly ground: Ground;
  private readonly host: LocHost;
  private readonly changes = new LocChanges();
  /** the tick in which something goes that is only there for a while */
  private readonly ends = new WeakMap<PlacedLoc, number>();

  constructor(ground: Ground, host: LocHost) { this.ground = ground; this.host = host; }

  /** The loc with this id on a tile. */
  find(id: number, at: Tile): PlacedLoc | undefined { return this.ground.map.near(at.x, at.y, at.plane, 0).find((l) => l.id === id); }
  /** Whether a loc still stands where it was. */
  has(loc: PlacedLoc) { return this.ground.map.find(loc) === loc; }

  change(change: LocChange) {
    this.ground.map.change(change.removed, change.added);
    this.changes.apply(change);
    this.host.sendAll(packetOf(change, false));
  }

  /** Puts another loc in the place of one, or nothing with null; after `ticks`, when given, the old one is back. */
  replace(loc: PlacedLoc, id: number | null, ticks?: number): PlacedLoc | null {
    const added = id === null ? null : this.make({ ...loc, id });
    this.changeFor({ removed: [loc], added: added ? [added] : [] }, ticks);
    return added;
  }
  /** Puts a loc on a tile, e.g. a fire. `shape` 10 is an object on the ground, 0 a wall. */
  add(at: Tile & { id: number; shape?: number; rotation?: number }, ticks?: number): PlacedLoc {
    const loc = this.make({ id: at.id, x: at.x, y: at.y, plane: at.plane, level: at.plane, type: at.shape ?? GROUND_OBJECT, rotation: at.rotation ?? 0 });
    this.changeFor({ removed: [], added: [loc] }, ticks);
    return loc;
  }
  /** Lets something that is there for a while stay for at least so many ticks from now, e.g. because somebody has just begun to do something with it. */
  stay(loc: PlacedLoc, ticks: number) { this.ends.set(loc, Math.max(this.ends.get(loc) ?? 0, this.host.now + ticks)); }
  /** Undoes every change in a part of the world. */
  restore(where: (loc: PlacedLoc) => boolean) {
    const { removed, added } = this.changes.all, change = { removed: added.filter(where), added: removed.filter(where) };
    if (change.removed.length || change.added.length) this.change(change);
  }
  animate(loc: PlacedLoc, animation: number) { this.host.sendAll({ type: "animate_loc", x: loc.x, y: loc.y, plane: loc.plane, shape: loc.type, animation }); }

  /** For someone who comes in: everything that differs from the map files. */
  get packet(): ServerPacket { return packetOf(this.changes.all, true); }

  private changeFor(change: LocChange, ticks: number | undefined) {
    this.change(change);
    if (ticks === undefined) return;
    const end = () => {
      const left = Math.max(0, ...change.added.map((l) => (this.ends.get(l) ?? 0) - this.host.now));
      if (left) this.host.after(left, end);
      else if (change.added.every((l) => this.has(l)) && !change.removed.some((l) => this.has(l))) this.change({ removed: change.added, added: change.removed });
    };
    this.host.after(ticks, end);
  }

  private make(at: Pick<PlacedLoc, "id" | "x" | "y" | "plane" | "level" | "type" | "rotation">): PlacedLoc {
    const { id, x, y, plane, level, type, rotation } = at, config = this.ground.config(id);
    const blocking = config ? blockingOf(config) : { sizeX: 1, sizeY: 1, solid: false, impenetrable: false, clippedDecoration: false };
    return { id, x, y, plane, level, type, rotation, ...blocking };
  }
}

const packetOf = ({ removed, added }: LocChange, reset: boolean): ServerPacket => {
  const toPacket = (l: PlacedLoc) => ({ id: l.id, x: l.x, y: l.y, level: l.level, shape: l.type, rotation: l.rotation });
  return { type: "locs", reset, removed: removed.map(toPacket), added: added.map(toPacket) };
};
