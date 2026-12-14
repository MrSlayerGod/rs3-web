import { MAP_SQUARES } from "../../rs3-formats/src/archive.ts";
import type { Tile } from "./actor.ts";
import type { Player } from "./player.ts";
import type { World } from "./world.ts";

/** Tiles from a place to its next copy, and how many there are: as far as the packets and the renderer count. */
const APART = MAP_SQUARES.x * 64, COPIES = 3;

/** A copy of the map that one player has to themselves, with what they do to it. Nobody and nothing is in it but what a script puts there. */
export class Instance {
  readonly owner: Player;
  /** where its player is once it is gone: also who leaves the game in it, and where the gravestone of who dies there stands */
  readonly exit: Readonly<Tile>;
  readonly copy: number;

  constructor(owner: Player, exit: Tile, copy: number) { this.owner = owner; this.exit = exit; this.copy = copy; }

  /** A tile of the map in this copy of it, with all that is said of it besides, and back. */
  at<T extends { x: number }>(tile: T): T { return { ...tile, x: tile.x + this.copy * APART }; }
  home<T extends { x: number }>(tile: T): T { return { ...tile, x: tile.x - this.copy * APART }; }
  has({ x }: { x: number }) { return Math.floor(x / APART) === this.copy; }
}

/**
 * Places that a player has to themselves, as in a quest. The map begins anew beyond its edge (MAP_SQUARES), for the server
 * and for the client, so a copy needs no packet of its own. It lasts until its player is brought anywhere else, dies or leaves.
 */
export class Instances {
  private readonly world: World;
  private readonly open = new Map<number, Instance>();

  constructor(world: World) { this.world = world; }

  /** Whether nobody can enter a copy now but who has one. */
  get full() { return this.open.size >= COPIES; }
  /** Brings a player into a copy; undefined when all are taken. Wait until `ready` before doing anything to its locs. */
  enter(player: Player, to: Tile, exit: Tile): Instance | undefined {
    const copy = Array.from({ length: COPIES }, (_, i) => i + 1).find((i) => !this.open.has(i)) ?? player.instance?.copy; // who goes from one to another needs no second
    if (!copy) return undefined;
    if (player.instance) this.close(player.instance);
    const instance = player.instance = new Instance(player, exit, copy);
    this.open.set(copy, instance);
    this.world.teleport(player, instance.at(to));
    return instance;
  }
  /** For who has gone somewhere else. */
  left(player: Player) { if (player.instance && !player.instance.has(player)) this.close(player.instance); }

  /** Everything is as on the map again. What its player left on the ground lies at the exit. */
  close(instance: Instance) {
    const { locs, npcs, groundItems } = this.world, { owner } = instance, inside = (tile: { x: number }) => instance.has(tile);
    if (this.open.get(instance.copy) !== instance) return;
    this.open.delete(instance.copy);
    owner.instance = null;
    for (const npc of npcs.all.filter(inside)) npcs.remove(npc);
    locs.restore(inside);
    for (const item of groundItems.all.filter(inside)) { groundItems.remove(item); groundItems.drop(item, instance.exit, owner); }
  }
}
