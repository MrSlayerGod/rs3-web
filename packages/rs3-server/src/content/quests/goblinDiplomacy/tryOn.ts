import { DIRECTIONS } from "../../../../../rs3-protocol/src/index.ts";
import type { Mood } from "../../../dialogue.ts";
import type { Npc } from "../../../npc.ts";
import type { Player } from "../../../player.ts";
import { cutscene, look, type Shot } from "../../cutscene.ts";

export const BENTNOZE = 4493, WARTFACE = 4494, GRUBFOOT = 4495;
/** The village's goblins by the names of the cache, `goblin_red_soldier_...` and `goblin_green_soldier_...`. */
export const REDS = [4479, 4480, 4481, 4482, 4483, 4484, 4485], GREENS = [4486, 4487, 4488, 4489, 4490, 4491, 4492];
/** Who Grubfoot's shell shows by varbit 9367 [C]. */
export const Wearing = { brown: 4496, orange: 4497, blue: 4498 } as const;
/** The generals for a film: the same looks without options [C `slice_cutscene_bentnoze`, `_wartface`]. */
const STAND_INS = { bentnoze: 3723, wartface: 3724 };

/** The hut. The curtain, "You wouldn't want to watch a goblin getting changed" [C loc 77897], hangs across its west end at 2953, 3512 and 3513. */
const at = (x: number, y: number) => ({ x, y, plane: 0 });
/** Of the ground in the hut, above the sea. */
const FLOOR = 640;
const point = (x: number, y: number, height: number) => ({ x: Math.round(x * 512), y: Math.round(y * 512), height: FLOOR + height });
/** From the table over the generals' heads to the curtain, and then between the two, nearer to who comes out. */
const HUT: Shot = { place: point(2960, 3513, 1536), target: point(2955, 3513.2, 460) }, NEAR: Shot = { place: point(2958.3, 3513.5, 1000), target: point(2955.5, 3513.5, 360) };
const GLIDE = { place: 700, target: 700 };
const WEST = 4096, EAST = 12288;
const way = (dx: number, dy: number) => DIRECTIONS.findIndex(([x, y]) => x === dx && y === dy);

export type Line = [who: "bentnoze" | "wartface" | "grubfoot", text: string, mood: Mood];

/**
 * Grubfoot goes behind the curtain in what he wears and comes out in something else, and the generals say what they think.
 * That he does so, and in which order they speak, is from the wiki ("Transcript:Goblin Diplomacy" revision 36706882);
 * UNRESOLVED the camera, where everyone stands and how long it takes: nobody recorded it. `after` is done while the screen
 * is black at the end; who leaves before that has missed it, and can have it again. Only this player sees any of it.
 */
export async function tryOn(player: Player, wears: number, puts: number, verdict: readonly Line[], after: () => void) {
  const { npcs } = player.world, cast: Npc[] = [], real = [BENTNOZE, WARTFACE, GRUBFOOT, ...REDS, ...GREENS]; // the others would walk through the picture
  const enter = (id: number, x: number, y: number, angle: number) => { const npc = npcs.spawn({ id, ...at(x, y), angle }, player); cast.push(npc); return npc; };
  const leave = (npc: Npc) => { npcs.remove(npc); cast.splice(cast.indexOf(npc), 1); };
  const strike = () => { for (const npc of [...cast]) leave(npc); for (const id of real) player.hiddenNpcs.delete(id); };
  await player.tidyAfter(() => cutscene(player, async () => {
    player.hideNpcs(...real);
    player.world.teleport(player, at(2958, 3515)); // out of the camera's way
    const wartface = enter(STAND_INS.wartface, 2956, 3514, WEST), bentnoze = enter(STAND_INS.bentnoze, 2956, 3512, WEST);
    let grubfoot = enter(wears, 2957, 3513, WEST);
    const walk = async (...steps: [number, number][]) => { for (const [dx, dy] of steps) { grubfoot.step(way(dx, dy)); await player.delay(1); } };
    const says = async ([who, text, mood]: Line) => { await player.talkTo({ bentnoze: bentnoze.type, wartface: wartface.type, grubfoot: grubfoot.type }[who]).say(text, mood); };
    look(player, HUT);
    player.turnTo(grubfoot);
    await player.delay(2);
    await says(["wartface", "Grubfoot! Come here! And stand up straight!", "angry"]);
    wartface.face(grubfoot); bentnoze.face(grubfoot);
    await walk([-1, 0]);
    await says(["grubfoot", "Grubfoot here! Grubfoot always here.", "worried"]);
    await says(["wartface", "Human bring new suit. You go behind curtain and put it on. Quick!", "stern"]);
    await walk([-1, 0], [-1, 0], [-1, 0]); // the last one is into the curtain, where nobody can follow
    leave(grubfoot);
    wartface.face(null); bentnoze.face(null);
    await player.delay(4);
    grubfoot = enter(puts, 2953, 3513, EAST);
    await player.delay(1);
    look(player, HUT, NEAR, GLIDE);
    await walk([1, 0], [1, 0]);
    await player.delay(1);
    for (const line of verdict) await says(line);
    await player.delay(1);
  }, { after: () => { strike(); after(); } }), strike);
}
