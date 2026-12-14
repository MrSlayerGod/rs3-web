import { combatXp } from "../../../rs3-mechanics/src/combat.ts";
import type { CombatClass } from "../../../rs3-formats/src/itemStats.ts";
import { earn } from "../effects.ts";
import { Npc, type Fighting } from "../npc.ts";
import type { Player } from "../player.ts";
import type { Skill } from "../skills.ts";

/**
 * The skills that learn from each style, by the bits of the varbit in which the player ticks them in the combat
 * settings. DOCUMENTED: client script 6317. CAPTURE_VERIFIED: all ticked in a new game (varp 627, T0).
 */
export const LEARNS: Record<CombatClass, { varbit: number; skills: readonly Skill[] }> = {
  melee: { varbit: 1906, skills: ["attack", "strength", "defence"] },
  ranged: { varbit: 1907, skills: ["ranged", "defence"] },
  magic: { varbit: 1908, skills: ["magic", "defence"] },
  necromancy: { varbit: 53220, skills: ["necromancy", "defence"] },
};
/** What the player ticked; all of them when that says nothing, as in a save from before there was a choice. */
export function ticked(player: Player, style: CombatClass) {
  const { varbit, skills } = LEARNS[style], bits = player.vars.bit(varbit), chosen = skills.filter((_, i) => bits & (1 << i));
  return chosen.length ? chosen : skills;
}

/** Who did how much to an NPC since it came, per style they did it with. */
export type Damage = Map<Fighting, Map<CombatClass, number>>;

/**
 * Gives every player experience for their part of its life points, when it is dead, and returns who did most: the loot is
 * theirs, and nobody's when that is an NPC. Each style's part goes to the skills ticked for it, in equal shares.
 * CAPTURE_VERIFIED for one player (T700, T738, T932), also beside a guard, whose part pays nobody (F287); four goblins
 * that guards killed left nothing. UNRESOLVED: how the game rounds shares of several players; here each part once, down to a tenth.
 */
export function reward(npc: Npc, damage: Damage): Player | undefined {
  const rate = npc.stats.xp !== undefined && npc.stats.lifePoints ? npc.stats.xp / npc.stats.lifePoints : undefined;
  let best: Fighting | undefined, most = 0;
  for (const [by, styles] of damage) {
    const all = [...styles.values()].reduce((sum, dealt) => sum + dealt, 0);
    if (all > most) { best = by; most = all; }
    if (by instanceof Npc) continue;
    for (const [style, dealt] of styles) {
      const skills = ticked(by, style), xp = combatXp(dealt, rate);
      for (const skill of skills) earn(by, skill, xp.skills / skills.length);
      by.world.content.emit("fightXp", by, style, xp.skills);
    }
    earn(by, "constitution", combatXp(all, rate).constitution);
  }
  return best instanceof Npc ? undefined : best;
}
