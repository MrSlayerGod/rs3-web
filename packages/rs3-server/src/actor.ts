import { DIRECTIONS, type ServerPacket } from "../../rs3-protocol/src/index.ts";

export interface Tile { x: number; y: number; plane: number }

/** Tiles between two, diagonal steps counting as one; Infinity on different planes. */
export const distance = (a: Tile, b: Tile) => (a.plane === b.plane ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) : Infinity);

/** A tile, or the south-western one of who covers several each way. */
export type Area = Tile & { size?: number };
/** The tile of each of two that is nearest to the other. */
export function nearestTiles(a: Area, b: Area): [Tile, Tile] {
  const to = ({ x, y, plane, size = 1 }: Area, other: Tile) => ({ x: Math.min(Math.max(other.x, x), x + size - 1), y: Math.min(Math.max(other.y, y), y + size - 1), plane });
  const from = to(a, b), there = to(b, from);
  return [from, there];
}
/** Tiles between two of any size, from edge to edge: 1 side by side, 0 where they overlap. CAPTURE_VERIFIED: R13 T1879, 6 to the near side of a ghost troll of 2 x 2. */
export const apart = (a: Area, b: Area) => distance(...nearestTiles(a, b));

/** Angles are in 1/16384 turns: 0 is south, 4096 west, 8192 north, 12288 east. */
export const FULL_TURN = 16384;
/** How far around one hears blows. MEASURED: every sound of a fight between NPCs. */
const NOISE_RANGE = 15;
/** What began no more ticks ago is shown to who comes now: who works starts their animation again at least this often. */
const STILL_SEEN = 5;
const PLAIN = { slot: 0, height: 0, delay: 0, rotation: 0 };

/** Someone in the world: a player or an NPC. What is done here is seen by every player who sees them. */
export abstract class Actor implements Tile {
  abstract readonly who: { npc: boolean; index: number };
  x = 0; y = 0; plane = 0;
  /** tiles covered to the east and north of (x, y) */
  size = 1;
  /** where they look, unless `facing` someone */
  angle = 0;
  facing: Actor | null = null;
  abstract lifePoints: number;
  /** who they fight, and the first tick they can attack again */
  enemy: Actor | null = null;
  attacksAt = 0;
  /** the last tick in which they struck or were struck at (combat/clock.ts) */
  fought = -Infinity;
  /** the set of animations they stand and walk with instead of their own, or -1 */
  stance = -1;
  /** steps still to take, as indices into DIRECTIONS */
  route: number[] = [];
  /** steps taken this tick */
  steps: number[] = [];
  /** put somewhere else this tick, not by walking */
  moved = false;
  /** the animation, graphics and bars they were last seen with */
  private readonly seen = new Map<string, { packet: ServerPacket; at: number }>();

  /** ticks since the world started */
  protected abstract readonly now: number;
  /** Sends to all players who see this one, or to some of them. */
  protected abstract show(packet: ServerPacket, to?: (player: Actor) => boolean): void;

  moveTo({ x, y, plane }: Tile) {
    Object.assign(this, { x, y, plane, route: [], steps: [] });
    this.moved = true;
  }
  /** Goes one tile on, and looks that way. */
  step(direction: number) {
    const [dx, dy] = DIRECTIONS[direction];
    this.x += dx; this.y += dy;
    this.angle = angleOf(dx, dy);
    this.steps.push(direction);
  }

  /** What may still go on, for who sees them from now on. */
  get recent(): ServerPacket[] { return [...this.seen.values()].flatMap(({ packet, at }) => (this.now - at <= STILL_SEEN ? [packet] : [])); }
  forget() { this.seen.clear(); }
  private showFrom(what: string, packet: ServerPacket, goesOn: boolean) {
    if (goesOn) this.seen.set(what, { packet, at: this.now }); else this.seen.delete(what);
    this.show(packet);
  }

  animate(animation: number, delay = 0) { this.showFrom("animation", { type: "animate", who: this.who, animation, delay }, animation >= 0); }
  /** Stands and walks with another set of animations; -1 for their own. */
  takeStance(stance: number) {
    if (this.stance === stance) return;
    this.stance = stance;
    this.show({ type: "stance", who: this.who, stance });
  }
  /** Words above their head. */
  shout(text: string) { this.show({ type: "say", who: this.who, text }); }
  /** A spot animation on them. `height` above the ground, `rotation` in 1/8 turns; -1 takes away the one in a slot. */
  graphic(id: number, options: { slot?: number; height?: number; delay?: number; rotation?: number } = {}) { this.showFrom(`graphic ${options.slot ?? PLAIN.slot}`, { type: "graphic", who: this.who, id, ...PLAIN, ...options }, id >= 0); }
  /** A number on a splat. */
  hit(mark: number, amount: number, delay = 0) { this.show({ type: "hit", who: this.who, mark, amount, delay }); }
  /** A hit between two, whose numbers stand out for the two themselves. */
  hitBy(other: Actor, marks: { own: number; others: number }, amount: number) {
    this.show({ type: "hit", who: this.who, mark: marks.own, amount, delay: 0 }, (p) => p === this || p === other);
    this.show({ type: "hit", who: this.who, mark: marks.others, amount, delay: 0 }, (p) => p !== this && p !== other);
  }
  /** A sound of a fight between two, who hear it as near as can be; others hear where it comes from. MEASURED: F275. */
  cry(other: Actor, sound: { id: number; volume: number; rate: number }) {
    const from = { x: this.x, y: this.y, plane: this.plane, range: NOISE_RANGE };
    this.show({ type: "sound", loops: 1, delay: 0, ...sound, at: [] }, (p) => p === this || p === other);
    this.show({ type: "sound", loops: 1, delay: 0, ...sound, at: [from] }, (p) => p !== this && p !== other);
  }
  /** A sound of a spell, which everyone hears from where they are. */
  noise({ rate = 256, delay = 0, ...sound }: { id: number; range: number; rate?: number; delay?: number }) {
    this.show({ type: "sound", id: sound.id, volume: 255, loops: 1, delay, rate, at: [{ x: this.x, y: this.y, plane: this.plane, range: sound.range }] });
  }
  /** A bar above them, filled from 0 to 255; null takes it away. */
  bar(bar: number, fill: number | null) { this.showFrom(`bar ${bar}`, { type: "bar", who: this.who, bar, shown: fill !== null, from: fill ?? 0, to: fill ?? 0, delay: 0 }, fill !== null); }

  /** Keeps looking at someone; null stops that. */
  face(other: Actor | null) {
    if (this.facing === other) return;
    const last = other ?? this.facing;
    if (last) this.angle = this.angleTo(last);
    this.facing = other;
    this.show({ type: "face", who: this.who, to: other ? [other.who] : [] });
  }
  /** Turns once, to a tile, someone or an angle. */
  turnTo(to: { x: number; y: number; size?: number } | number) {
    this.face(null);
    this.angle = typeof to === "number" ? to : this.angleTo(to);
    this.show({ type: "face_angle", who: this.who, angle: this.angle });
  }

  private angleTo(to: { x: number; y: number; size?: number }) {
    const middle = (a: { x: number; y: number; size?: number }) => [a.x + (a.size ?? 1) / 2, a.y + (a.size ?? 1) / 2];
    const [x, y] = middle(this), [toX, toY] = middle(to);
    if (x === toX && y === toY) return this.angle;
    return angleOf(toX - x, toY - y);
  }
}

/** The angle that looks so far east and north. */
const angleOf = (east: number, north: number) => (Math.round((Math.atan2(-east, -north) / (2 * Math.PI)) * FULL_TURN) + FULL_TURN) % FULL_TURN;
