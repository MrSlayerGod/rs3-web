import { distance, type Actor } from "./actor.ts";
import { visibleTo, type GroundItem } from "./groundItems.ts";
import type { Npc } from "./npc.ts";
import type { Npcs } from "./npcs.ts";
import type { Player } from "./player.ts";

/** Players are told about what is within this many tiles. */
export const VIEW_DISTANCE = 32;
const WALKING = 1, RUNNING = 2;
/**
 * NPCs who are told of on every plane, not only on the player's own: the guards on the walls of Fort Forinthry, and three who show themselves in Al Kharid. [C] of all recordings only these came
 * from above, in each that had them in view, while the duke never did in ten beside his castle; their configs don't say why. UNRESOLVED: who else does, where nobody recorded.
 */
const SEEN_FROM_BELOW = new Set([30115, 30116, 15919, 15921, 24621]);

export interface Around { online: readonly Player[]; npcs: Pick<Npcs, "around">; groundItems: readonly GroundItem[] }

/** What one player has been told is around, kept up to date once a tick after everyone moved. */
export class View {
  private readonly player: Player;
  private players = new Set<Player>();
  private npcs = new Set<Npc>();
  private items = new Set<GroundItem>();

  constructor(player: Player) { this.player = player; }

  get shown(): readonly Npc[] { return [...this.npcs]; }
  sees(actor: Actor) { return this.players.has(actor as Player) || this.npcs.has(actor as Npc); }

  update(around: Around) {
    this.updatePlayers(around.online);
    this.updateNpcs(around.npcs);
    this.updateItems(around.groundItems);
  }

  /** Tells about a new NPC at once, so what it does next is seen too. */
  meet(npc: Npc) {
    if (this.npcs.has(npc) || !this.canSee(npc)) return;
    this.npcs.add(npc);
    this.sendNpcs([], [npc], []);
  }

  private updatePlayers(online: readonly Player[]) {
    const { player } = this, before = this.players;
    const now = this.players = new Set(online.filter((p) => p !== player && !p.alone && !player.alone && inView(player, p)));
    const left = [...before].filter((p) => !now.has(p)), came = [...now].filter((p) => !before.has(p)), put = [...now].filter((p) => before.has(p) && p.moved);
    if (left.length || came.length || put.length) {
      player.send({ type: "players_near", removed: left.map((p) => p.index), added: [...came, ...put].map(({ index, x, y, plane, angle }) => ({ index, x, y, plane, angle })) });
    }
    for (const p of came) {
      player.send(p.lookPacket);
      if (p.stance !== -1) player.send({ type: "stance", who: p.who, stance: p.stance });
      if (p.facing) this.sendFacing(p);
      for (const packet of p.recent) player.send(packet);
    }
    const moved = [player, ...now].filter((p) => p.steps.length && !came.includes(p) && !put.includes(p));
    if (moved.length) player.send({ type: "players", moved: moved.map(({ index, steps }) => ({ index, steps })) });
  }

  private updateNpcs(npcs: Around["npcs"]) {
    const before = this.npcs, now = this.npcs = new Set([...npcs.around(this.player, VIEW_DISTANCE)].filter((n) => this.canSee(n)));
    const left = [...before].filter((n) => !now.has(n)), came = [...now].filter((n) => !before.has(n)), put = [...now].filter((n) => before.has(n) && n.moved);
    const moved = [...now].filter((n) => n.steps.length && !came.includes(n) && !put.includes(n));
    if (left.length || came.length || put.length || moved.length) this.sendNpcs(left, came, moved, put);
  }

  private canSee(npc: Npc) { return inView(this.player, SEEN_FROM_BELOW.has(npc.spawn.id) ? { x: npc.x, y: npc.y, plane: this.player.plane } : npc) && npc.isFor(this.player); }

  private sendNpcs(left: Npc[], came: Npc[], moved: Npc[], put: Npc[] = []) {
    const { player } = this;
    player.send({
      type: "npcs", removed: left.map((n) => n.who.index),
      added: [...came, ...put].map((n) => ({ index: n.who.index, id: n.spawn.id, x: n.x, y: n.y, plane: n.plane, angle: n.angle })),
      moved: moved.map((n) => ({ index: n.who.index, pace: n.steps.length > 1 ? RUNNING : WALKING, steps: n.steps })),
    });
    for (const n of came) {
      if (n.type !== n.spawn.id) player.send({ type: "npc_type", index: n.who.index, id: n.type });
      if (n.stance !== -1) player.send({ type: "stance", who: n.who, stance: n.stance });
      if (n.disabled) player.send({ type: "npc_ops", index: n.who.index, disabled: n.disabled });
      if (n.calledName) player.send({ type: "npc_name", index: n.who.index, name: n.calledName });
      if (n.facing) this.sendFacing(n);
      for (const packet of n.recent) player.send(packet);
    }
  }

  private updateItems(items: readonly GroundItem[]) {
    const { player } = this, before = this.items;
    const now = this.items = new Set(items.filter((i) => visibleTo(i, player) && inView(player, i)));
    const removed = [...before].filter((i) => !now.has(i)).map(({ id, x, y, plane }) => ({ id, x, y, plane }));
    const added = [...now].filter((i) => !before.has(i)).map(({ id, amount, x, y, plane }) => ({ id, amount, x, y, plane }));
    if (removed.length || added.length) player.send({ type: "ground_items", reset: false, removed, added });
  }

  private sendFacing(a: Actor) { this.player.send({ type: "face", who: a.who, to: a.facing ? [a.facing.who] : [] }); }
}

const inView = (player: Player, at: { x: number; y: number; plane: number }) => distance(player, at) <= VIEW_DISTANCE;
