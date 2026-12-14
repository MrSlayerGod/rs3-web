import type { PlacedLoc } from "../../../rs3-collision/src/walkMap.ts";
import { climb, isClimb, passageFrom, passages } from "../climbing.ts";
import type { Content } from "../content.ts";
import { hasOption, type Ground } from "../ground.ts";
import type { Player } from "../player.ts";

/** The open form of a cover is a config of its own with the same name, numbered at most this far from the closed one [C]. */
const PAIR_REACH = 4;
/** UNRESOLVED: how long a cover stays open, and whether it has a sound or the player a movement: no recording has one. The length is that of the Restless Ghost's coffin, which is not known either. */
export const COVER_TICKS = 100;
const OPEN = /^open$/i, DOWN = /^climb[- ]?down$/i;

/** What a closed cover becomes: another loc for everyone there, or, where the map's loc shows each player its own form, another value of its varbit. */
export type Opening = { loc: number } | { varbit: number; open: number; closed: number };

/** Finds the open form of a manhole or trapdoor in the cache; undefined when it has none that leads down. */
export function openingOf(ground: Ground, id: number): Opening | undefined {
  const config = ground.config(id), leadsDown = (other: number) => hasOption(ground.config(other), DOWN);
  if (config?.morph) {
    const { varbit, ids } = config.morph, open = ids.findIndex(leadsDown), closed = ids.findIndex((form) => hasOption(ground.config(form), OPEN));
    return varbit >= 0 && open >= 0 && closed >= 0 ? { varbit, open, closed } : undefined;
  }
  if (!hasOption(config, OPEN)) return undefined;
  for (let d = 1; d <= PAIR_REACH; d++) for (const other of [id + d, id - d]) {
    if (ground.config(other)?.name === config!.name && leadsDown(other) && !hasOption(ground.config(other), OPEN)) return { loc: other };
  }
  return undefined;
}

/**
 * Manholes and trapdoors. One opens only where data/rs3/wiki/passages.json knows both ways through it: the others belong to quests that are not there yet, or
 * would shut a player in, so they stay shut. Content of a quest can have the same cover for itself, as a part of it (docs/CONTENT.md).
 */
export function covers(game: Content) {
  const rows = passages.filter((row) => row.from.aliases?.length), closedIds = [...new Set(rows.map((row) => row.from.id))], openIds = [...new Set(rows.flatMap((row) => row.from.aliases!))];
  /** for covers that each player sees for themselves: which of theirs are open, and until when */
  const own = new Map<Player, Map<number, { closed: number; until: number }>>();
  const shut = (player: Player, varbit: number) => {
    const mine = own.get(player), cover = mine?.get(varbit);
    if (!cover) return;
    mine!.delete(varbit);
    player.vars.setBit(varbit, cover.closed);
  };

  game.onStart(async ({ ground }) => {
    await ground.loadConfigs?.([...closedIds, ...openIds]);
    await ground.loadConfigs?.(closedIds.flatMap((id) => ground.config(id)?.morph?.ids ?? []).filter((id) => id >= 0));
  });

  game.onLoc(closedIds, "Open", (player, loc) => {
    const { world } = player, opening = passageFrom(loc) && openingOf(world.ground, loc.id);
    if (!opening) { player.message("It does not open."); return; }
    if ("loc" in opening) { if (world.locs.has(loc)) world.locs.replace(loc, opening.loc, COVER_TICKS); return; }
    const { varbit, open, closed } = opening, until = world.now + COVER_TICKS, mine = own.get(player) ?? new Map<number, { closed: number; until: number }>();
    own.set(player, mine.set(varbit, { closed, until }));
    player.vars.setBit(varbit, open);
    world.after(COVER_TICKS, () => { if (own.get(player)?.get(varbit)?.until === until) shut(player, varbit); });
  });
  const close = (player: Player, loc: PlacedLoc) => {
    const { world } = player, morph = world.ground.config(loc.id)?.morph, row = passageFrom(loc);
    if (morph) {
      shut(player, morph.varbit);
      const opening = openingOf(world.ground, loc.id);
      if (opening && "varbit" in opening) player.vars.setBit(opening.varbit, opening.closed); // also one that was open before they entered
    } else if (row && world.locs.has(loc)) world.locs.replace(loc, row.from.id);
  };
  game.onLoc([...new Set([...openIds, ...closedIds])], "Close", close);
  game.onLeave((player) => { for (const varbit of [...own.get(player)?.keys() ?? []]) shut(player, varbit); own.delete(player); });

  // ways that one goes through at once, without a ladder to click on
  for (const { from, option } of passages.filter((row) => !isClimb(row.option))) game.onLoc(from.id, option, async (player, loc) => {
    if (!passageFrom(loc)) { player.message("It does not open."); return; }
    const go = () => climb(player.world.ground, player, loc, option);
    let to = go();
    while (to === "loading") { await player.delay(1); to = go(); }
    if (to) player.world.teleport(player, to); else player.message("Nothing interesting happens.");
  });
}
