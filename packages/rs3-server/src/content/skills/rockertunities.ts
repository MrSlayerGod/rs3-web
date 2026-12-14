import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import { between } from "../../../../rs3-mechanics/src/maths.ts";
import type { Tile } from "../../actor.ts";
import type { Player } from "../../player.ts";
import type { Rock } from "./miningRocks.ts";
import { playOne } from "./sounds.ts";

/** The rock that glows for a player: a better swing for who goes there. Nobody else sees it. */
interface Glow { at: Tile | null; rock: string; /** the first tick the next one can come */ again: number }
const glows = new WeakMap<Player, Glow>();

/** DOCUMENTED (wiki "Mining" revision 37335280): within 6 squares, and after one was used 24 to 36 seconds until the next; 44 ticks at T488 to T532. */
const REACH = 6, REST = { least: 40, most: 60 };
/** UNRESOLVED: the wiki says it goes out when the player "leaves the area"; here when it is out of their view. */
const LOST_AT = 15;
/** CAPTURE_VERIFIED: T480, T532: on a small rock 7164 at the ground, on a large one 7165 higher up, each with one of these sounds. */
const SMALL = { graphic: 7164, height: 0 }, LARGE = { graphic: 7165, height: 100 }, SOUNDS = [37129, 37130];

export const isLarge = ({ sizeX, sizeY }: PlacedLoc) => sizeX > 1 || sizeY > 1;
export const glowsFor = (player: Player, { x, y, plane }: PlacedLoc) => { const at = glows.get(player)?.at; return !!at && at.x === x && at.y === y && at.plane === plane; };

/** After a swing at a rock: another one like it may start to glow. Gives the one that does. */
export function light(player: Player, rock: Rock, from: PlacedLoc): PlacedLoc | undefined {
  const { world } = player, glow = glows.get(player);
  if (glow && (glow.at || world.now < glow.again)) return undefined;
  const near = world.ground.map.near(from.x, from.y, from.plane, REACH).filter((l) => l !== from && rock.locs.includes(l.id)), at = near[Math.floor(world.random() * near.length)];
  if (!at) return undefined;
  glows.set(player, { at, rock: rock.rock, again: 0 });
  const { graphic, height } = isLarge(at) ? LARGE : SMALL;
  player.graphicAt(graphic, at, { height });
  playOne(player, SOUNDS);
  return at;
}

/** It was struck: it is gone, and the next one takes a while. */
export function use(player: Player) {
  putOut(player);
  glows.set(player, { at: null, rock: "", again: player.world.now + between(REST.least, REST.most, player.world.random) });
}
/** It goes out when the player walks away from it, or starts on another kind of rock. */
export function putOut(player: Player) {
  const at = glows.get(player)?.at;
  if (!at) return;
  glows.delete(player);
  player.graphicAt(-1, at);
}
export const keepFor = (player: Player, rock: Rock) => { const glow = glows.get(player); if (glow?.at && glow.rock !== rock.rock) putOut(player); };
export const leaveBehind = (player: Player) => { const at = glows.get(player)?.at; if (at && !player.near(at, LOST_AT)) putOut(player); };
