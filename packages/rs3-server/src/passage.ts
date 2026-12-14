import { sideOffset, type PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import { DIRECTIONS } from "../../rs3-protocol/src/index.ts";
import type { Player } from "./player.ts";
import type { World } from "./world.ts";

/** Stands in the place of a door while it is open, so nobody walks through who did not ask for it. */
const INVISIBLE_WALL = 83;
const OPEN_TICKS = 2;
const DOOR = { open: 3937, close: 3930, closeDelay: 50 };

/**
 * Walks through a door that opens for this player and closes behind them, as on the tutorial island. `openIds` gives
 * the open loc for each closed one; a gate has two leaves. Who comes while it is open goes through too, and it waits for them.
 */
export async function walkThrough(player: Player, door: PlacedLoc, openIds: Readonly<Record<number, number>>, { sounds = [DOOR.open], opened = () => {} }: { sounds?: number[]; /** called as they go through */ opened?(): void } = {}) {
  if (player.world.doors.open.has(door)) return;
  const { world } = player, [dx, dy] = sideOffset(door.rotation);
  const { locs, doors: { ajar } } = world, isAt = (x: number, y: number) => player.x === x && player.y === y;
  const outside = isAt(door.x + dx, door.y + dy);
  if (!outside && !isAt(door.x, door.y)) await player.walkTo(door.x, door.y);
  if ((!outside && !isAt(door.x, door.y)) || !(locs.has(door) || ajar.has(door))) return; // it changed while they walked
  await player.uninterrupted(async () => {
    if (!ajar.has(door)) {
      open(world, door, openIds);
      for (const sound of sounds) player.sound(sound);
    }
    ajar.get(door)!.closes = world.now + OPEN_TICKS;
    opened();
    player.sound(DOOR.close, { delay: DOOR.closeDelay });
    const [stepX, stepY] = outside ? [-dx, -dy] : [dx, dy];
    player.route = [DIRECTIONS.findIndex(([x, y]) => x === stepX && y === stepY)];
    player.passing = true;
    try { await player.until(() => player.route.length === 0); } finally { player.passing = false; }
  });
}

/** Opens a door until nobody goes through any more; `wall` stands in its place meanwhile, null for nothing. */
function open(world: World, door: PlacedLoc, openIds: Readonly<Record<number, number>>, ticks = OPEN_TICKS, wall: number | null = INVISIBLE_WALL) {
  const { locs, doors } = world, leaves = doors.opening(door, openIds), state = { closes: 0 };
  const placed = leaves.flatMap(({ closed, open }) => {
    doors.ajar.set(closed, state);
    const instead = locs.replace(closed, wall), leaf = locs.add({ ...open, shape: open.type });
    doors.open.add(leaf);
    return [...instead ? [instead] : [], leaf];
  });
  const close = () => {
    if (world.now < state.closes) { world.after(state.closes - world.now, close); return; }
    for (const { closed } of leaves) doors.ajar.delete(closed);
    for (const loc of placed) doors.open.delete(loc);
    locs.change({ removed: placed, added: leaves.map(({ closed }) => closed) });
  };
  world.after(ticks, close);
  return state;
}

/** A door that stands open for everybody and closes by itself after some ticks; who clicked on it when it had just opened holds it open for as long again. The open leaf does nothing, also one that says "Open". */
export function openForAWhile(player: Player, door: PlacedLoc, openIds: Readonly<Record<number, number>>, ticks: number) {
  const { world } = player, { ajar } = world.doors, state = ajar.get(door);
  if (state) { state.closes = world.now + ticks; return; }
  if (!world.locs.has(door) || world.doors.open.has(door)) return;
  open(world, door, openIds, ticks, null);
  player.sound(DOOR.open);
}
