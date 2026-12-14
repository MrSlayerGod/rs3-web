import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { Actor, FULL_TURN, type Area, type Tile } from "./actor.ts";
import type { NpcConfig } from "./gameData.ts";
import type { NpcStats } from "./npcStats.ts";
import type { Player } from "./player.ts";

/** An NPC gets a life point back every so many ticks, also in a fight. MEASURED: both guards at F56, F156 and F256. */
export const REGENERATION_TICKS = 100;

/** Who can fight. */
export type Fighting = Player | Npc;

/** Where an NPC lives. Comes from a data file, or from a script for one that comes and goes. */
export interface Spawn extends Tile {
  id: number;
  /** where it looks, in 1/16384 turns: 0 south, 4096 west */
  angle?: number;
  /** walks around this many tiles from its spawn */
  wander?: number;
  /** who sees it, asked all the time; everyone without it */
  when?(player: Player): boolean;
}

export interface NpcHost {
  showNpc(npc: Npc, packet: ServerPacket, to?: (player: Actor) => boolean): void;
  config(id: number): NpcConfig | undefined;
  stats(id: number): NpcStats;
  readonly now: number;
  /** it is on another tile now */
  place(npc: Npc): void;
}

export class Npc extends Actor {
  readonly who: { npc: true; index: number };
  readonly spawn: Readonly<Spawn>;
  /** only this player sees it */
  readonly owner: Player | null;
  /** what it is now: its own type, unless a script made it another */
  type: number;
  /** options players can't pick, a bit for each; another name than its own, or "" */
  disabled = 0;
  calledName = "";
  /** of one whose life points nobody knows just something, so that it is there */
  lifePoints: number;
  /** where it walks to */
  goal: Tile | null = null;
  /** who talk to it or pick its pocket; it stands still meanwhile */
  private readonly company = new Set<Player>();
  /** dead or away: nobody sees it until the tick it comes back */
  hiddenUntil = 0;
  override enemy: Fighting | null = null;
  /** who it walks away from since they struck it from too far away, and where the two stood when that began: it goes straight on along the line through both */
  flight: { from: Tile; over: Tile } | null = null;
  /** where the player was settled (aggression.ts) for whom it went in vain: there it leaves them alone, unless it can strike at once */
  baulked: Player["settled"] | null = null;
  /** the player its curse is on: it casts that once in a fight */
  cursed: Player | null = null;
  /** how often it struck in this fight */
  blows = 0;
  /** who it walks behind, wherever they go */
  follows: Player | null = null;
  /** when it next looks for prey, if it hunts */
  huntsAt = 0;
  /** the map square it is on, as `Npcs` numbers them, and the last tick in which it did anything */
  square = -1;
  awakeAt = 0;
  private readonly host: NpcHost;

  constructor(host: NpcHost, index: number, spawn: Spawn, owner: Player | null) {
    super();
    this.host = host; this.spawn = spawn; this.owner = owner;
    this.who = { npc: true, index };
    this.type = spawn.id;
    Object.assign(this, { x: spawn.x, y: spawn.y, plane: spawn.plane, angle: (spawn.angle ?? 0) % FULL_TURN, size: this.config?.size ?? 1 });
    this.lifePoints = this.stats.lifePoints ?? 1;
  }

  override moveTo(to: Tile) { super.moveTo(to); this.host.place(this); }
  override step(direction: number) { super.step(direction); this.host.place(this); }

  /** Nobody was near for a while: its life points came back all the same. */
  wakeUp(now: number) {
    const most = this.stats.lifePoints ?? 0, passed = (tick: number) => Math.floor(tick / REGENERATION_TICKS);
    if (!this.hidden && !this.dying && this.lifePoints < most) this.lifePoints = Math.min(most, this.lifePoints + passed(now - 1) - passed(this.awakeAt));
  }

  protected get now() { return this.host.now; }
  get config() { return this.host.config(this.type); }
  get stats() { return this.host.stats(this.type); }
  /** takes two ticks for each step */
  get crawls() { return this.config?.crawls ?? false; }
  /** what it covers when it is at its spawn */
  get home(): Area { const { x, y, plane } = this.spawn; return { x, y, plane, size: this.size }; }
  get name() { return this.calledName || (this.config?.name ?? ""); }
  get hidden() { return this.hiddenUntil > 0; }
  get wanders() { return !!this.spawn.wander && !!this.config?.wanders; }
  /** Whether it is there for this player, however far away. Nobody vanishes in the middle of a talk, also when that changed what its `when` asks. */
  isFor(player: Player) { return !this.hidden && (!this.owner || this.owner === player) && !player.hiddenNpcs.has(this.type) && (this.company.has(player) || (this.spawn.when?.(player) ?? true)); }

  /** has fallen and is not away yet */
  get dying() { return this.lifePoints <= 0; }
  get busy() { return this.dying || this.company.size > 0; }
  /** Stands still for somebody; goes its own way once there is nobody any more. */
  stayFor(player: Player) { this.company.add(player); }
  /** Looks at who talks to it, and stands still. */
  listenTo(player: Player) {
    this.stayFor(player);
    this.face(player);
  }
  leaveAlone(player: Player) {
    this.company.delete(player);
    if (this.facing === player && this.enemy !== player) this.face([...this.company].at(-1) ?? null);
  }

  /** Turns it into another type, for everyone. */
  become(type: number) {
    this.type = type;
    this.size = this.config?.size ?? 1;
    this.show({ type: "npc_type", index: this.who.index, id: type === this.spawn.id ? -1 : type });
  }

  /** Takes options away: a bit for each, 0 gives all back. */
  disable(options: number) {
    this.disabled = options;
    this.show({ type: "npc_ops", index: this.who.index, disabled: options });
  }
  /** Calls it something else; "" gives it its own name back. */
  rename(name: string) {
    this.calledName = name;
    this.show({ type: "npc_name", index: this.who.index, name });
  }

  protected show(packet: ServerPacket, to?: (player: Actor) => boolean) { this.host.showNpc(this, packet, to); }
}
