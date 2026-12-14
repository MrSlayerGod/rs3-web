import { Npc, type Fighting } from "../npc.ts";
import type { Player } from "../player.ts";

/**
 * A fight is over so many ticks after the last swing or cast of someone or at them, also when it is still on its way.
 * CAPTURE_VERIFIED for players (F285 to F301, D47 to D63) and NPCs (D19 to D35, D50 to D66); two of the tutorial's do not fit (T699, T930).
 */
export const FIGHT_TICKS = 16;
/** Varbits that the client greys the way out with and warns of an attack: whether the player is in a fight, and whether an NPC struck since they last did. */
const IN_FIGHT = 1899, ATTACKED = 27003;
/** Params of a weapon's struct: how its bearer stands in a fight, and what they do at its end. CAPTURE_VERIFIED: staff (D19, D63), dagger (T687). UNRESOLVED: without a weapon. */
const STANCE = 2955, AT_EASE = 2918;

export const inFight = ({ fought }: Fighting, now: number) => now - fought < FIGHT_TICKS;

/** The player is in a fight from now on. */
export function engage(player: Player) {
  player.fought = player.world.now;
  player.vars.setBit(IN_FIGHT, 1);
  player.takeStance(ofWeapon(player, STANCE) ?? -1);
}
/** Someone swings or casts at another. */
export function clash(by: Fighting, at: Fighting, now: number) {
  for (const who of [by, at]) if (who instanceof Npc) who.fought = now; else engage(who);
  if (!(at instanceof Npc)) at.vars.setBit(ATTACKED, 1);
  if (!(by instanceof Npc)) by.vars.setBit(ATTACKED, 0);
}
/** An NPC does something to them that does no harm: no fight yet (D120, where only this one changed). */
export function warn(player: Player) { player.vars.setBit(ATTACKED, 1); }

/** Whether the player's fight ended just now; or ends now, with `atOnce`. */
export function disengage(player: Player, atOnce = false) {
  const { vars, world } = player;
  if (!vars.bit(IN_FIGHT) && !vars.bit(ATTACKED) || !atOnce && inFight(player, world.now)) return false;
  player.fought = Math.min(player.fought, world.now - FIGHT_TICKS);
  vars.setBit(IN_FIGHT, 0);
  vars.setBit(ATTACKED, 0);
  const atEase = ofWeapon(player, AT_EASE);
  if (player.stance !== -1 && atEase !== undefined && !player.route.length && !atOnce) player.animate(atEase);
  player.takeStance(-1);
  return true;
}

function ofWeapon({ weapon, world: { data } }: Player, param: number): number | undefined {
  const value = data.struct(Number(data.item(weapon ?? -1)?.params[STRUCT] ?? -1))?.[param];
  return typeof value === "number" ? value : undefined;
}
/** Item param with the struct of a weapon's animations. */
const STRUCT = 686;
