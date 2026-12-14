import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Tile } from "../../actor.ts";
import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import { earn } from "../../effects.ts";
import { visibleTo, type GroundItem } from "../../groundItems.ts";
import type { Player } from "../../player.ts";
import { nameOf } from "../../skills.ts";
import { hasTool } from "../../toolbelt.ts";
import type { World } from "../../world.ts";
import { bonfires } from "./bonfires.ts";

/** `xp` for lighting them; `burns` ticks, unless nobody knows; the loc of their fire; and adding them to one: the points, the ticks for each, and the minutes that life points are raised. */
export interface Logs { name: string; log: number; level: number; xp: number; burns?: number; fire: number; adding: number; every?: number; minutes: number }
export const LOGS = new Map(definitions<Logs>("wiki/fires").map((logs) => [logs.log, logs]));
/** The fires that players make. */
export const FIRES = [...new Set([...LOGS.values()].map((l) => l.fire))];

const TINDERBOX = 590, ASHES = 592;
/** CAPTURE_VERIFIED T265 and T266: the animation, and the sound when it burns. */
const LIGHTING = 25600, BURNS = { sound: 9759, volume: 130 };
/** Ticks from laying the logs down to the fire (T265 to T266). DOCUMENTED: it can't fail since 2 December 2026 (wiki Update:December 2nd Mega-Patch Notes, revision 37325537). */
const CATCHES = 1;
/** Shapes of locs: what decorates the ground (22) or hangs on a wall (4 to 8) leaves room for a fire. */
const inTheWay = ({ type }: PlacedLoc) => type < 4 || (type > 8 && type < 22);

/** What a place changes of how a fire burns. */
export interface Burning { fire?: number; ticks?: number; ashes?: boolean }

/**
 * Lights logs on the player's tile, from the backpack or where they lie. CAPTURE_VERIFIED T264 to T266: the logs go to the
 * ground and the player steps aside at once; a tick later it burns, and they look at it.
 */
export async function light(player: Player, { name, log, level, xp, burns, fire }: Logs, from: { slot: number } | GroundItem, differs: Burning = {}): Promise<boolean> {
  const { world, backpack, skills } = player, at: Tile = { x: player.x, y: player.y, plane: player.plane }, ticks = differs.ticks ?? burns;
  if (!hasTool(player, TINDERBOX)) { player.message("You need a tinderbox to light a fire."); return false; } // UNRESOLVED: its words
  if (skills.level("firemaking") < level) { player.message(`You need a ${nameOf("firemaking")} level of ${level} to do that.`); return false; }
  if (ticks === undefined) { player.message("Nothing interesting happens."); console.warn(`[server] nobody knows how long ${name} logs burn`); return false; }
  if (world.ground.map.near(at.x, at.y, at.plane, 0).some(inTheWay)) { player.message("You can't light a fire here."); return false; }
  if ("slot" in from) {
    if (!backpack.remove(log, 1, from.slot)) return false;
    world.groundItems.drop({ id: log, amount: 1 }, at, player);
  }
  const laid = "slot" in from ? [...world.groundItems.all].reverse().find((i) => i.id === log && visibleTo(i, player) && i.x === at.x && i.y === at.y && i.plane === at.plane) : from;
  player.animate(LIGHTING);
  stepAside(player);
  await player.delay(CATCHES);
  // who was first has the fire; the others' logs stay where they are (wiki Fire, revision 37266404)
  if (!laid || !world.groundItems.all.includes(laid)) return false;
  if (world.ground.map.near(at.x, at.y, at.plane, 0).some(inTheWay)) { player.message("Someone else has just lit a fire here. Your logs are still on the ground."); return false; }
  world.groundItems.remove(laid);
  burn(world, differs.fire ?? fire, at, ticks, differs.ashes ?? true);
  player.turnTo(at);
  player.sound(BURNS.sound, { volume: BURNS.volume });
  earn(player, "firemaking", xp);
  return true;
}

/** A fire for a while, and then ashes for everyone (wiki Firemaking, revision 37237954, DOCUMENTED). */
function burn(world: World, id: number, at: Tile, ticks: number, ashes: boolean) {
  const fire = world.locs.add({ ...at, id, rotation: 1 });
  world.after(ticks, () => {
    if (!world.locs.has(fire)) return;
    world.locs.replace(fire, null);
    if (ashes) world.groundItems.drop({ id: ASHES, amount: 1 }, at);
  });
}

/** Off the fire: west, east, south or north, the first with room (wiki Fire, revision 37266404; west: CAPTURE_VERIFIED T265). */
function stepAside(player: Player) {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const route = player.world.route(player, player.x + dx, player.y + dy);
    if (route.length === 1) { player.route = route; return; }
  }
}

/** Lighting logs, and adding them to a fire. */
export function firemaking(game: Content) {
  const ids = [...LOGS.keys()];
  game.onStart(({ ground }) => ground.loadConfigs?.(FIRES));
  game.onItem(ids, "Light", async (player, { id, slot }) => { await light(player, LOGS.get(id)!, { slot }); });
  game.onItemOnItem(ids, TINDERBOX, async (player, { id, slot }) => { await light(player, LOGS.get(id)!, { slot }); });
  game.onGroundItem(ids, "Light", async (player, item) => { await light(player, LOGS.get(item.id)!, item); });
  bonfires(game);
}
