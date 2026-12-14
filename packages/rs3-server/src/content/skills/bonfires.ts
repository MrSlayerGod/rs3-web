import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content } from "../../content.ts";
import { earn } from "../../effects.ts";
import type { Player } from "../../player.ts";
import { repeat, stillAt } from "../../repeat.ts";
import { nameOf } from "../../skills.ts";
import { FIRES, LOGS } from "./firemaking.ts";

/** UNRESOLVED: whether every log has this animation; the cache calls it bonfire_player_from_idle_logs_on_fire_2013_update. */
const ADDING = 24882;
/** DOCUMENTED (wiki Bonfire, revision 37330580): the share more for everyone with 2, 3, 4 and 5 or more players at a fire. */
const TOGETHER = [0, 0.01, 0.02, 0.03, 0.04];
/** DOCUMENTED (same page): five of the same logs in a row raise the most life points, by a thousandth for every two levels. */
const IN_A_ROW = 5, BOOST = "bonfire", TICKS_A_MINUTE = 100;
export const boostOf = (level: number) => Math.ceil((level + 1) / 2);

/** Who adds logs to a fire now. */
const tending = new WeakMap<PlacedLoc, Set<Player>>();

/** Adds logs of one kind to a fire until they run out or it goes out. UNRESOLVED, and left out: the small share of experience for each Firemaking level, and fire spirits. */
export async function tend(player: Player, fire: PlacedLoc, log: number) {
  const logs = LOGS.get(log)!, { backpack, skills } = player, { every } = logs;
  if (skills.level("firemaking") < logs.level) { player.message(`You need a ${nameOf("firemaking")} level of ${logs.level} to do that.`); return; }
  if (every === undefined) { player.message("Nothing interesting happens."); console.warn(`[server] nobody knows how fast ${logs.name} logs are added to a fire`); return; }
  const here = tending.get(fire) ?? new Set<Player>();
  tending.set(fire, here.add(player));
  let added = 0;
  await player.tidyAfter(() => repeat(player, {
    every, animation: ADDING, ready: () => stillAt(player, fire) && backpack.has(log),
    act() {
      backpack.remove(log);
      earn(player, "firemaking", logs.adding * (1 + TOGETHER[Math.min(here.size, TOGETHER.length) - 1]));
      if (++added % IN_A_ROW === 0) {
        player.effects.start(BOOST, logs.minutes * TICKS_A_MINUTE, boostOf(skills.level("firemaking")));
        player.setLifePoints(player.lifePoints); // shows the new most
      }
    },
  }), () => here.delete(player));
}

export function bonfires(game: Content) {
  const ids = [...LOGS.keys()];
  game.effect(BOOST, (thousandths, skill) => (skill === null ? [{ stage: "most life points", share: thousandths / 1000, round: "down" }] : []));
  game.onItemOnLoc(ids, FIRES, (player, { id }, fire) => tend(player, fire, id));
  // UNRESOLVED: how near the fire has to be
  game.onItem(ids, "Add to bonfire", async (player, { id }) => {
    const fire = player.world.ground.map.near(player.x, player.y, player.plane, 1).find((l) => FIRES.includes(l.id));
    if (fire) { player.turnTo(fire); await tend(player, fire, id); } else player.message("There is no fire nearby.");
  });
}
