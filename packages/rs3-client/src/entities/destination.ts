import { WalkTargetKind, type ServerPacket, type WalkTarget } from "../../../rs3-protocol/src/index.ts";
import { TILE_UNITS } from "../../../rs3-formats/src/units.ts";
import type { ActorState } from "../../../rs3-render/src/world/actorLayer.ts";

type MapFlag = Extract<ServerPacket, { type: "map_flag" }>;
interface Size { width: number; depth: number }
/** The middle of something, in tiles, and how large it is, or what it looks like (a key for ActorLayer.info), if it is more than a tile. */
export interface Aimed { x: number; y: number; plane: number; spread?: Size; model?: string }
interface Host {
  /** where something is now; null when it is not there */
  placeOf(target: WalkTarget): Aimed | null;
  /** of a model as it rests, in tiles; undefined until it is loaded */
  sizeOf(model: string): Size | null | undefined;
  ground(x: number, y: number, plane: number): number;
}

/** The client multiplies the square by a colour for each kind of thing it is under: red, green, blue [C]. */
const TINTS: Record<number, string> = { [WalkTargetKind.Tile]: "240,224,133", [WalkTargetKind.Loc]: "19,232,220", [WalkTargetKind.Item]: "224,166,90", [WalkTargetKind.Npc]: "240,200,0", [WalkTargetKind.Player]: "240,224,133" };
const GROW_MS = 100, SHRINK_MS = 200, ABOVE_GROUND = 25 / TILE_UNITS; // [C]
/** A thing this much longer than wide has a square larger by so much [C]. */
const LONG = 1.5, FOR_LONG = 1.25;
/** The client looks at the ground under the corners of the marker's model, which is a tile however large it is drawn [C]. UNRESOLVED: that model stands out by 4 units; ours stays inside, because past the edge of a bridge the ground is the river bed. */
const CORNER = 0.49;
/** If the server's level is further than this above or below the square, it was another place [C]. UNRESOLVED: between which points the client measures that. */
const OTHER_LEVEL = 1049 / TILE_UNITS;

/** The square under something: a tile, or more for what is larger both ways [C]. */
export function squareSize(width: number, depth: number) {
  const longer = Math.max(width, depth), shorter = Math.min(width, depth);
  return Math.max(1, shorter) * (shorter > 0 && longer / shorter > LONG ? FOR_LONG : 1);
}

/** Lays the square, `scale` tiles wide, on the ground as one tilted plane, through the ground at three corners of a tile [C]. As ActorState wants it. */
export function flatOnGround({ x, y, plane }: Aimed, scale: number, ground: Host["ground"]): number[] {
  const southWest = ground(x - CORNER, y - CORNER, plane);
  const east = (ground(x + CORNER, y - CORNER, plane) - southWest) / (2 * CORNER), north = (ground(x - CORNER, y + CORNER, plane) - southWest) / (2 * CORNER);
  // the shortest turn from straight up (0, 1, 0) to the plane's own upwards (a, b, c)
  const length = Math.hypot(east, 1, north), a = -east / length, b = 1 / length, c = north / length, k = 1 / (1 + b);
  const turn = [b + c * c * k, -a, -a * c * k, 0, a, b, c, 0, -a * c * k, -c, b + a * a * k, 0].map((v) => v * scale);
  return [...turn, x, ground(x, y, plane) + ABOVE_GROUND, -y, 1];
}

interface Square { key: string; model: string; target: WalkTarget; at: Aimed; /** 0 to 1 */ grown: number; leaving: boolean }

/**
 * Where the player goes: the flag on the map, and the square on the ground ("walk marker"). Both show as soon as the player
 * clicks; the server's answer corrects them, and takes them away when the walk is over (`map_flag`).
 */
export class Destination {
  /** for the flag: the middle of a tile, or of what was clicked on until the server says where the walk ends [C] */
  flag: { x: number; y: number } | null = null;
  /** what is drawn as the square, as the game's scripts chose it; -1 for nothing */
  model = -1;
  private readonly host: Host;
  private square: Square | null = null;
  private readonly squares = new Set<Square>();
  private made = 0;

  constructor(host: Host) { this.host = host; }

  /** The player clicked on something to go to. */
  aim(target: WalkTarget) {
    const at = this.host.placeOf(target);
    if (!at) return; // it just went: the answer will tell
    this.flag = { x: at.x, y: at.y };
    this.show(target, at);
  }

  receive({ to: [goal] }: MapFlag) {
    this.flag = goal ? { x: goal.x + 0.5, y: goal.y + 0.5 } : null;
    if (!goal) { this.leave(); return; }
    const here: WalkTarget = { kind: WalkTargetKind.Tile, id: 0, x: goal.x, y: goal.y }, wanted = goal.target.kind === WalkTargetKind.Tile ? here : goal.target;
    if (this.square && same(this.square.target, wanted) && this.isOn(goal.plane, this.square.at)) return;
    this.show(here, { x: goal.x + 0.5, y: goal.y + 0.5, plane: goal.plane }); // it is another walk than the client thought
  }

  private isOn(plane: number, { x, y, plane: shown }: Aimed) { return Math.abs(this.host.ground(x, y, plane) - this.host.ground(x, y, shown)) <= OTHER_LEVEL; }
  private show(target: WalkTarget, at: Aimed) {
    this.leave();
    if (this.model < 0) return;
    this.square = { key: `destination ${this.made++}`, model: this.look(target.kind), target, at, grown: 0, leaving: false };
    this.squares.add(this.square);
  }
  private leave() { if (this.square) this.square.leaving = true; this.square = null; }
  private look(kind: number) { return `model:${this.model},${TINTS[kind]}`; }

  /** The square, and those before it that are still getting smaller. */
  draw(passedMs: number): ActorState[] {
    if (this.model >= 0) for (const kind of Object.values(WalkTargetKind)) this.host.sizeOf(this.look(kind)); // keeps them loaded, for the next click
    const drawn: ActorState[] = [];
    for (const square of this.squares) {
      const { target, leaving } = square;
      if (target.kind === WalkTargetKind.Npc || target.kind === WalkTargetKind.Player) square.at = this.host.placeOf(target) ?? square.at; // they walk
      square.grown = leaving ? square.grown - passedMs / SHRINK_MS : Math.min(1, square.grown + passedMs / GROW_MS);
      if (square.grown <= 0) { this.squares.delete(square); continue; }
      const { at } = square, size = at.spread ?? (at.model ? this.host.sizeOf(at.model) : null), tiles = size ? squareSize(size.width, size.depth) : 1;
      drawn.push({ key: square.key, model: square.model, x: at.x, y: at.y, plane: at.plane, matrix: flatOnGround(at, tiles * square.grown, this.host.ground) });
    }
    return drawn;
  }
}

const same = (a: WalkTarget, b: WalkTarget) => a.kind === b.kind && a.id === b.id && a.x === b.x && a.y === b.y;
