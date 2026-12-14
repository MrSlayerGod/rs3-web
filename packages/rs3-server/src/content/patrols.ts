import type { Content } from "../content.ts";
import { inFight } from "../combat/clock.ts";
import { distance } from "../actor.ts";
import type { Npc } from "../npc.ts";

/** A place on a guard's round, and how many ticks it stands there. */
type Point = readonly [x: number, y: number, stands?: number];
/**
 * Guards who walk a round instead of about, by NPC: from point to point, the diagonal steps first, and from the last to the first again. [C] every recording that shows
 * them has them on these tiles and in this time, except where it says [I].
 */
const ROUNDS: Readonly<Record<number, readonly Point[]>> = {
  // Lumbridge: before the castle; never seen beyond x 3201 in the west, but away for 20 ticks from x 3205, which is ten steps there and ten back [I]
  15650: [[3216, 3247, 1], [3195, 3247]],
  // Lumbridge: from the bridge past the church to the north; never seen beyond y 3258, but away for 26 ticks from y 3257 [I]
  32428: [[3232, 3228, 1], [3223, 3237], [3223, 3242], [3218, 3247], [3218, 3256], [3217, 3257], [3217, 3270], [3217, 3257], [3218, 3256], [3218, 3251], [3223, 3246], [3223, 3237]],
  // Varrock: the street to the south gate
  24403: [[3211, 3386, 1], [3211, 3422]],
  // Varrock: the street to the west gate, seen from x 3191; its east end is where the cache has it stand [I]
  25567: [[3181, 3430], [3202, 3430], [3203, 3429, 1], [3202, 3430]],
  // Varrock: north from the east bank, seen from y 3438 to 3460, where it may go on; its south end is where the cache has it stand [I]
  25566: [[3246, 3433, 1], [3245, 3434], [3245, 3442], [3246, 3443], [3246, 3457], [3244, 3459], [3244, 3460], [3244, 3459], [3246, 3457], [3246, 3443], [3245, 3442], [3245, 3434]],
};
/** Ticks in somebody's way after which a guard makes for the next point. */
const PATIENCE = 10;

export function patrols(game: Content) {
  game.onStart((world) => {
    const guards = world.npcs.all.flatMap((npc) => (ROUNDS[npc.spawn.id] ? [{ npc, round: ROUNDS[npc.spawn.id], to: nearest(npc, ROUNDS[npc.spawn.id]), stood: 0 }] : []));
    const look = () => {
      world.after(1, look);
      for (const guard of guards) {
        const { npc, round } = guard, [x, y, stands = 0] = round[guard.to], isThere = npc.x === x && npc.y === y;
        if (npc.hidden || npc.busy || npc.enemy || (npc.goal && !isThere) || inFight(npc, world.now)) continue;
        if (guard.stood++ < (isThere ? stands : 0)) continue;
        if (isThere || guard.stood > PATIENCE) { guard.to = (guard.to + 1) % round.length; guard.stood = 0; }
        const [toX, toY] = round[guard.to];
        npc.goal = { x: toX, y: toY, plane: npc.plane };
      }
    };
    if (guards.length) world.after(1, look);
  });
}

const nearest = (npc: Npc, round: readonly Point[]) => { const far = round.map(([x, y]) => distance(npc, { x, y, plane: npc.plane })); return far.indexOf(Math.min(...far)); };
