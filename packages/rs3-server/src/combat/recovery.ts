import { LEVEL_RECOVERY_TICKS, REGENERATION_TICKS, regeneration } from "../../../rs3-mechanics/src/life.ts";
import type { Player } from "../player.ts";
import { drainPrayer, faster } from "../prayers.ts";
import { RS3_SKILLS } from "../../../rs3-formats/src/itemStats.ts";
import { adrenalineOf, changeAdrenaline } from "./marks.ts";

/** Ticks after the last swing by or at the player until adrenaline drains, how often it does, and how much. CAPTURE_VERIFIED: T699 to T719, F285 to F309, D47 to D65 though their own last cast was at D23. */
const CALM_TICKS = 18, DRAIN_TICKS = 2, DRAIN = 50;

/**
 * What changes by itself every tick: life points come back, adrenaline drains outside a fight, prayers take their points.
 * CAPTURE_VERIFIED: life points do so in a fight too (D20, the tick of a cast; D30, D140), every 10 ticks from when the
 * player entered (three sessions). The wiki says "not in combat".
 */
export function recover(player: Player, now: number) {
  if (player.lifePoints <= 0) return;
  drainPrayer(player);
  // drained levels get one back once a minute from the player itself; a prayer makes that more often
  if (faster(player, "restores") > 1 && now % LEVEL_RECOVERY_TICKS === 0) for (const skill of RS3_SKILLS) if (skill !== "prayer" && skill !== "summoning") player.skills.restore(skill, faster(player, "restores") - 1);
  const calm = Math.min(now, now - player.fought - CALM_TICKS); // who never fought has been calm since ever
  if (adrenalineOf(player) > 0 && calm >= 0 && calm % DRAIN_TICKS === 0) changeAdrenaline(player, -DRAIN, true);
  if (player.lifePoints < player.maxLifePoints && player.ticksHere && player.ticksHere % Math.floor(REGENERATION_TICKS / faster(player, "heals")) === 0) player.setLifePoints(player.lifePoints + regeneration(player.maxLifePoints));
}
