import { DIRECTIONS } from "../../rs3-protocol/src/index.ts";
import type { WalkMap } from "../../rs3-collision/src/walkMap.ts";
import type { Tile } from "./actor.ts";
import { apart, distance } from "./actor.ts";
import { findRoute } from "../../rs3-collision/src/route.ts";
import { inFight } from "./combat/clock.ts";
import { canHit, LEASH } from "./combat/monsters.ts";
import { Npc, type Fighting, type NpcHost, type Spawn } from "./npc.ts";
import type { Player } from "./player.ts";

/** One in this many ticks a standing NPC walks somewhere. */
const WANDER_CHANCE = 8;
/** Walking from a tile to one next to it, for an NPC that crawls. */
const CRAWL_TICKS = 2;
/** NPCs do something only with a player this near: further than anyone sees (VIEW_DISTANCE), so that nobody sees them start. */
const AWAKE = 48;
/** Who follows a player runs, and is brought along when it lost them by this much. */
const RUN_STEPS = 2, LOST = 16;
/** No NPC covers more tiles than this each way. */
export const BIGGEST = 16;
/** The most NPCs there can be: their index is a 16-bit number. */
const MAX_NPCS = 0xffff;

/** What NPCs need to know of the world around them. */
interface Around { online: readonly Player[]; map: WalkMap; meet(npc: Npc): void; stays(npc: Npc): boolean; random(): number }

/** All NPCs of the world: where they are and how they walk about. */
export class Npcs {
  private readonly byIndex = new Map<number, Npc>();
  private readonly bySquare = new Map<number, Set<Npc>>();
  private readonly host: Around & NpcHost;
  private next = 1;
  /** Who does anything this tick: those near a player, and those in a fight wherever it took them. */
  awake: ReadonlySet<Npc> = new Set();

  constructor(host: Around & Omit<NpcHost, "place">) { this.host = Object.assign(Object.create(host) as typeof host, { place: (npc: Npc) => this.place(npc) }); }

  get all(): readonly Npc[] { return [...this.byIndex.values()]; }
  get(index: number) { return this.byIndex.get(index); }
  /** Those on the map squares that have a tile at most `reach` away: everyone that near, and some further off. */
  *around({ x, y }: { x: number; y: number }, reach: number): Generator<Npc> {
    for (let sx = (x - reach) >> 6; sx <= (x + reach) >> 6; sx++) for (let sy = (y - reach) >> 6; sy <= (y + reach) >> 6; sy++) yield* this.bySquare.get(squareOf(sx, sy)) ?? [];
  }
  /** The nearest NPC of a type that is there for a player, e.g. to point an arrow at. */
  nearest(type: number, player: Player): Npc | undefined { return this.all.filter((n) => n.type === type && n.isFor(player)).sort((a, b) => distance(a, player) - distance(b, player))[0]; }

  /** Puts an NPC in the world, for one player only if given. */
  spawn(spawn: Spawn, owner: Player | null = null): Npc {
    if (this.byIndex.size >= MAX_NPCS) throw new Error("too many NPCs");
    while (this.byIndex.has(this.next)) this.next = (this.next % MAX_NPCS) + 1;
    const npc = new Npc(this.host, this.next, spawn, owner);
    this.next = (this.next % MAX_NPCS) + 1; // an index rests before it is used again
    this.byIndex.set(npc.who.index, npc);
    this.place(npc);
    this.host.meet(npc);
    return npc;
  }
  remove(npc: Npc) { this.byIndex.delete(npc.who.index); this.bySquare.get(npc.square)?.delete(npc); npc.hiddenUntil = Infinity; }
  /** Keeps up with who is on which map square. */
  private place(npc: Npc) {
    const square = squareOf(npc.x >> 6, npc.y >> 6);
    if (npc.square === square) return;
    this.bySquare.get(npc.square)?.delete(npc);
    npc.square = square;
    if (!this.bySquare.has(square)) this.bySquare.set(square, new Set());
    this.bySquare.get(square)!.add(npc);
  }

  /** Takes an NPC away for some ticks; then it is back where it belongs, as new. */
  hide(npc: Npc, ticks: number) { npc.hiddenUntil = this.host.now + ticks; }

  /** Before anything else of a tick: who is awake in it. One that fell asleep in a fight would keep its enemy from teleporting. */
  wake() {
    const { now, online } = this.host, awake = new Set([...this.awake].filter((npc) => npc.enemy && npc.hiddenUntil !== Infinity));
    for (const p of online) for (const npc of this.around(p, AWAKE)) awake.add(npc);
    for (const npc of awake) { if (!this.awake.has(npc)) npc.wakeUp(now); npc.awakeAt = now; }
    this.awake = awake;
  }

  tick() {
    for (const npc of this.awake) {
      if (npc.hidden) { if (this.host.now >= npc.hiddenUntil) this.comeBack(npc); continue; }
      if (npc.dying) continue;
      if (npc.follows && !npc.busy) { this.follow(npc, npc.follows); continue; }
      // who hunts strikes from its post: its prey may have stepped off since it was picked, and is not followed (F144)
      if (npc.enemy) npc.goal = this.host.stays(npc) ? null : this.chase(npc, npc.enemy);
      else if (!npc.busy && npc.wanders && !inFight(npc, this.host.now)) this.wander(npc, npc.spawn.wander!); // D56 to D62: who gave up waits
      if (npc.goal && (npc.enemy || !npc.busy) && (!npc.crawls || this.host.now % CRAWL_TICKS === 0)) this.step(npc, npc.goal);
    }
  }

  /** One tile behind, where they came from; around corners as they went themselves. */
  private follow(npc: Npc, player: Player) {
    const { behind } = player;
    if (distance(npc, player) > LOST) { npc.moveTo(behind); return; }
    if (distance(npc, player) <= 1) return;
    for (const direction of findRoute(this.host.map, npc.x, npc.y, npc.plane, behind.x, behind.y).slice(0, RUN_STEPS)) npc.step(direction);
  }

  /** MEASURED: on the same tile each time, and it looks south however it stood there first (14 of 14). */
  private comeBack(npc: Npc) {
    npc.hiddenUntil = npc.angle = 0;
    npc.moveTo(npc.spawn);
    npc.facing = npc.enemy = npc.goal = npc.flight = npc.cursed = npc.baulked = null;
    npc.fought = -Infinity;
    npc.disabled = npc.blows = 0;
    npc.forget();
    npc.lifePoints = npc.stats.lifePoints ?? 1;
  }

  /** A walking NPC may change its mind too, as in the recording. */
  private wander(npc: Npc, range: number) {
    const { random } = this.host;
    if (random() * WANDER_CHANCE >= 1) return;
    const anywhere = () => Math.floor(random() * (2 * range + 1)) - range;
    npc.goal = { x: npc.spawn.x + anywhere(), y: npc.spawn.y + anywhere(), plane: npc.plane };
  }

  /** To who it fights. From who struck it from beyond its leash, it walks straight away, still looking at them, until they are back (F274 to F280). */
  private chase(npc: Npc, enemy: Fighting): Tile | null {
    const { plane } = npc;
    if (apart(npc.home, enemy) <= LEASH) npc.flight = null;
    if (!npc.flight) return canHit(this.host.map, npc, enemy) ? null : { x: enemy.x, y: enemy.y, plane };
    const { from, over } = npc.flight, between = distance(from, over);
    if (!between) return null;
    const far = 1 + (distance(over, npc) + 1) / between, to = { x: Math.round(from.x + (over.x - from.x) * far), y: Math.round(from.y + (over.y - from.y) * far), plane };
    return distance(npc.spawn, to) <= LEASH ? to : null;
  }

  /** Straight at the goal: a diagonal step first, and past things in the way along one side, also past who it fights. Who gets no nearer gives up; in a fight that is also at the end of its leash (D56). */
  private step(npc: Npc, { x, y }: Tile) {
    const dx = Math.sign(x - npc.x), dy = Math.sign(y - npc.y);
    const direction = [[dx, dy], [dx, 0], [0, dy]].map(([sx, sy]) => DIRECTIONS.findIndex(([ax, ay]) => ax === sx && ay === sy)).find((d) => d >= 0 && !(npc.enemy && covers(npc, d, npc.enemy)) && !this.strays(npc, d) && this.canStep(npc, d));
    if (direction === undefined) { npc.goal = null; return; }
    npc.step(direction);
  }

  private strays(npc: Npc, direction: number) {
    const [dx, dy] = DIRECTIONS[direction], there = distance(npc.spawn, { x: npc.x + dx, y: npc.y + dy, plane: npc.plane });
    return inFight(npc, this.host.now) && there > LEASH && there > distance(npc.spawn, npc);
  }

  /** A big NPC needs the way free for each tile it covers. NPCs don't walk through each other; two that began on one spot walk apart. */
  canStep(npc: Npc, direction: number) {
    const [dx, dy] = DIRECTIONS[direction];
    if (npc.config?.flies && !this.host.map.canStand(npc.x + dx, npc.y + dy, npc.plane)) return true;
    if (npc.config?.swims) return [[dx, dy], [dx, 0], [0, dy]].every(([x, y]) => (!x && !y) || this.host.map.canSwim(npc.x + x, npc.y + y));
    for (let x = npc.x; x < npc.x + npc.size; x++) for (let y = npc.y; y < npc.y + npc.size; y++) if (!this.host.map.canStep(x, y, npc.plane, direction)) return false;
    const overlaps = (o: Npc, x: number, y: number) => o.x < x + npc.size && o.x + o.size > x && o.y < y + npc.size && o.y + o.size > y;
    for (const o of this.around(npc, BIGGEST)) if (o !== npc && !o.hidden && !o.owner && o.plane === npc.plane && overlaps(o, npc.x + dx, npc.y + dy) && !overlaps(o, npc.x, npc.y)) return false;
    return true;
  }
}

const squareOf = (sx: number, sy: number) => (sx << 9) | sy;

/** Whether an NPC that takes a step would stand on someone. */
const covers = (npc: Npc, direction: number, { x, y }: Tile) => { const [dx, dy] = DIRECTIONS[direction]; return x >= npc.x + dx && x < npc.x + dx + npc.size && y >= npc.y + dy && y < npc.y + dy + npc.size; };
