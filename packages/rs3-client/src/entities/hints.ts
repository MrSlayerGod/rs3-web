import type { ServerPacket } from "../../../rs3-protocol/src/index.ts";
import type { ActorState } from "../../../rs3-render/src/world/actorLayer.ts";
import { headingOf } from "../movement.ts";
import type { Being, Who } from "./being.ts";

type HintPacket = Extract<ServerPacket, { type: "hint" }>;
type TrailPacket = Extract<ServerPacket, { type: "trail" }>;
interface Place { x: number; y: number; plane: number }

/** An arrow of the game's own pointing at something, as the world and the minimap show it. */
export interface Hint extends Place { slot: number; /** picture number in its sprite */ sprite: number; /** tiles above the ground, or above the head of an NPC */ height: number; npc?: Being }

/** Heights of hints in the packets: so many to a tile. */
const HINT_HEIGHT = 32;

/** The arrow around the player lies on the ground behind where its model looks: one tile long and wide, in the model's units. */
const AHEAD = [0, 0.5, 1], ASIDE = [-0.5, 0, 0.5];
/** The arrow does not go further down than this, in tiles, over the ground beside it. */
const STEP = 0.5;
/**
 * Lays the arrow on the ground around someone, pointing along (dx, dy): it slopes with the ground and lies as high as
 * the ground needs for none of it to be buried. The result is as ActorState wants it.
 */
export function arrowOnGround({ x, y, plane }: Place, dx: number, dy: number, ground: (x: number, y: number, plane: number) => number): number[] {
  const length = Math.hypot(dx, dy), east = dx / length, north = dy / length;
  const here = ground(x, y, plane);
  const at = (ahead: number, aside: number) => {
    const height = ground(x + east * ahead + north * aside, y + north * ahead - east * aside, plane);
    return height < here - STEP ? here : height; // beside a bridge, or over the edge of a cliff
  };
  const slope = at(1, 0) - at(0, 0), tilt = at(0.5, 0.5) - at(0.5, -0.5);
  const base = Math.max(...AHEAD.flatMap((ahead) => ASIDE.map((aside) => at(ahead, aside) - ahead * slope - aside * tilt)));
  return [north, tilt, east, 0, 0, 1, 0, 0, -east, -slope, north, 0, x, base, -y, 1];
}

/** Every tile on the way from point to point, each once. */
export function tilesAlong(points: { x: number; y: number }[]): { x: number; y: number }[] {
  const tiles = points.slice(0, 1).map(({ x, y }) => ({ x, y }));
  for (const to of points.slice(1)) for (let at = tiles.at(-1)!; at.x !== to.x || at.y !== to.y; at = tiles.at(-1)!) tiles.push({ x: at.x + Math.sign(to.x - at.x), y: at.y + Math.sign(to.y - at.y) });
  return tiles;
}

/** The arrows and paths that show the player where to go. */
export class Hints {
  private readonly hints = new Map<number, HintPacket>();
  private readonly trails = new Map<number, ActorState[]>();

  receive(packet: HintPacket | TrailPacket) {
    const { slot } = packet;
    if (packet.type === "hint") { if (packet.npc.length || packet.tile.length) this.hints.set(slot, packet); else this.hints.delete(slot); return; }
    this.trails.delete(slot);
    if (packet.model < 0) return;
    const tiles = tilesAlong(packet.points);
    this.trails.set(slot, tiles.map(({ x, y }, i) => {
      const next = tiles[i + 1], before = tiles[i - 1], orientation = next ? headingOf(next.x - x, next.y - y) : before ? headingOf(x - before.x, y - before.y) : 0;
      return { key: `trail ${slot} ${i}`, model: `model:${packet.model}`, x: x + 0.5, y: y + 0.5, plane: packet.plane, orientation };
    }));
  }

  /** Where the arrows point now; one to an NPC that is not around has no place. */
  places(find: (who: Who) => Being | undefined): Hint[] {
    return [...this.hints.values()].flatMap((hint): Hint[] => {
      const npc = hint.npc.length ? find({ npc: true, index: hint.npc[0] }) : undefined, [tile] = hint.tile;
      const place = npc ?? (tile && { x: tile.x + 0.5, y: tile.y + 0.5, plane: tile.plane });
      return place ? [{ slot: hint.slot, x: place.x, y: place.y, plane: place.plane, sprite: hint.sprite, height: hint.height / HINT_HEIGHT, npc }] : [];
    });
  }

  /** The paths, and for each arrow the one on the ground that turns around the player towards it. */
  draw(me: Place, hints: Hint[], ground: (x: number, y: number, plane: number) => number): ActorState[] {
    const arrows = hints.flatMap((hint): ActorState[] => {
      const { graphic } = this.hints.get(hint.slot)!, dx = hint.x - me.x, dy = hint.y - me.y;
      return graphic >= 0 && (dx || dy) ? [{ key: `hint ${hint.slot}`, model: `model:${graphic}`, x: me.x, y: me.y, plane: me.plane, matrix: arrowOnGround(me, dx, dy, ground) }] : [];
    });
    return [...arrows, ...[...this.trails.values()].flat()];
  }
}
