import { DIRECTIONS } from "../../../../rs3-protocol/src/index.ts";
import type { Tile } from "../../actor.ts";
import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";

/** The arrow on the ground around the player that turns to where they are sent. */
export const ARROW = 92026;
const TRAIL = 49207;
/** Client variables for the arrow on the world map by slot: where it is, what it is called and how it looks. */
const MAP_ARROW: Record<number, { tile: number; label: number; style: number }> = { 1: { tile: 625, label: 2547, style: 626 }, 3: { tile: 629, label: 2549, style: 630 } };
const MAP_STYLE = 280;

/** Where each player is sent. */
const arrows = new WeakMap<Player, { slot: number; to: Tile }>();

/** Points at a tile with an arrow, a trail to it on the ground and a mark on the world map. */
export function pointAt(player: Player, slot: number, to: Tile, label: string) {
  arrows.set(player, { slot, to });
  player.hint(slot, to, { graphic: ARROW });
  showTrail(player);
  markMap(player, slot, (to.plane << 28) | (to.x << 14) | to.y, label, MAP_STYLE);
}

export function stopPointing(player: Player) {
  const { slot } = arrows.get(player) ?? {};
  if (slot === undefined) return;
  arrows.delete(player);
  player.hint(slot, null);
  player.trail(slot, null);
  markMap(player, slot, -1, "", -1);
}

export const pointedAt = (player: Player) => arrows.get(player)?.to;

/** The trail always begins at the player. */
export function followArrows(game: Content) { game.onWalk(showTrail); }

function showTrail(player: Player) {
  const arrow = arrows.get(player);
  if (arrow) player.trail(arrow.slot, { model: TRAIL, points: corners(player, player.world.route(player, arrow.to.x, arrow.to.y)) });
}

/** The tiles where a route starts, turns and ends. */
export function corners(from: { x: number; y: number }, route: readonly number[]) {
  const points = [{ x: from.x, y: from.y }];
  let { x, y } = from;
  route.forEach((direction, i) => {
    x += DIRECTIONS[direction][0];
    y += DIRECTIONS[direction][1];
    if (direction !== route[i + 1]) points.push({ x, y });
  });
  return points;
}

function markMap({ vars }: Player, slot: number, tile: number, label: string, style: number) {
  const ids = MAP_ARROW[slot];
  vars.setClient(ids.tile, tile);
  vars.setClient(ids.label, label);
  vars.setClient(ids.style, style);
}
