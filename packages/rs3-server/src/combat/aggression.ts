import { apart, distance } from "../actor.ts";
import { canSee } from "../errand.ts";
import type { Npc } from "../npc.ts";
import { BIGGEST } from "../npcs.ts";
import type { Player } from "../player.ts";
import { canHit } from "./monsters.ts";

/**
 * Tiles from which a monster that attacks by itself sees a player. MEASURED once: a dark wizard let one stand 4 tiles off
 * for two ticks and struck in the tick after they came to 3 (D120). UNRESOLVED: whether others see further.
 */
const SIGHT = 3;
/** Players of more than twice a monster's level are left alone, but not by one of this level or higher. DOCUMENTED: wiki "Aggressiveness" revision 37158873. */
const FEARS_NOBODY = 76;
/** Who has been in one place for so long is left alone. DOCUMENTED (same page): after 5 to 10 minutes, the later here. UNRESOLVED: how big the place is. */
const PATIENCE = 1000, PLACE = 16;

/** The monster that goes for a player in this tick. It is one at a time: 11 others stood by for 34 ticks (D120 to D154). */
export function attackerOf(player: Player): Npc | undefined {
  const { world } = player, { now, npcs } = world;
  if (distance(player.settled, player) > PLACE) player.settled = { x: player.x, y: player.y, plane: player.plane, since: now };
  // UNRESOLVED: whether who fights somebody else is spared; they are here
  if (player.lifePoints <= 0 || player.locked || player.enemy || now - player.settled.since >= PATIENCE) return undefined;
  const near = [...npcs.around(player, SIGHT + BIGGEST)].filter((npc) => apart(npc, player) <= SIGHT && npc.stats.aggressive && isFree(npc, player) && !isFeared(player, npc) && canSee(world.ground.map, player, npc) && (npc.baulked !== player.settled || canHit(world.ground.map, npc, player)));
  if (!near.length || [...npcs.awake].some((npc) => npc.enemy === player)) return undefined;
  return near.reduce((a, b) => (apart(b, player) < apart(a, player) ? b : a));
}

/** Of one that shows each player another NPC, only whom this player can see and attack. */
const isFree = (npc: Npc, player: Player) => npc.isFor(player) && player.world.shownNpc(player, npc)?.config.options.includes("Attack") && !npc.busy && !npc.enemy && npc.stats.lifePoints !== undefined && !player.world.content.fighters.get(npc.type)?.mayAttack; // content says who may fight those
const isFeared = ({ skills }: Player, { stats: { level } }: Npc) => level < FEARS_NOBODY && skills.combatLevel > 2 * level;
