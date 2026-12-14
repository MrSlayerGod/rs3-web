import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import type { Npc } from "../../npc.ts";
import type { World } from "../../world.ts";

/** The tiles a kind of spot goes to. */
const TILES = new Map(definitions<{ npc: number; tiles: [x: number, y: number][] }>("mechanics/fishing-places").map(({ npc, tiles }) => [npc, tiles]));
/**
 * Ticks a spot stays, on average. DOCUMENTED: 4 minutes and 12 seconds (wiki Fishing spot, revision 37321919: ten
 * movements). UNRESOLVED: how they are spread; here evenly up to twice that. The recordings have 5 moves in 1,383 ticks of
 * spots, which fits 118 to 850.
 */
const STAYS = 420;

/** Moves every spot at these places now and then (the rest of the world's stay, as nobody knows where they go), without walking (CAPTURE_VERIFIED T7, T38, T40, T1075 and T1142: it is put on its new tile), to one where no other spot is. */
export function movingSpots(game: Content) {
  game.onStart((world) => { for (const npc of world.npcs.all) if (TILES.get(npc.type)?.some(([x, y]) => npc.x === x && npc.y === y)) wait(world, npc); });
}
function wait(world: World, spot: Npc) {
  world.after(1 + Math.floor(world.random() * 2 * STAYS), () => { move(world, spot); wait(world, spot); });
}
export function move(world: World, spot: Npc) {
  const others = world.npcs.all.filter((n) => TILES.has(n.type)), free = TILES.get(spot.type)!.filter(([x, y]) => !others.some((o) => o.x === x && o.y === y && o.plane === spot.plane));
  const to = free[Math.floor(world.random() * free.length)];
  if (to) spot.moveTo({ x: to[0], y: to[1], plane: spot.plane });
}
