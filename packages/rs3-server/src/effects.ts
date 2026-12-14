import type { ChanceProfile, Endpoints } from "../../rs3-mechanics/src/chance.ts";
import { succeeds } from "../../rs3-mechanics/src/chance.ts";
import { modify, type Modifier, type Stage } from "../../rs3-mechanics/src/modifiers.ts";
import type { Player } from "./player.ts";
import type { Skill } from "./skills.ts";

/**
 * What changes a player's chances, experience and levels besides the rules themselves: a potion, an outfit, a perk.
 * Content says what there is (docs/mechanics/README.md): `game.onModify` for what depends on the player as they are,
 * `game.effect` for what lasts a while. Both give modifiers with the stage at which they work, so formulas stay as they are.
 */
export type ModifierSource = (player: Player, skill: Skill | null) => readonly Modifier[];
/** One kind of effect; `strength` is whatever it was started with. */
export type EffectKind = (strength: number, skill: Skill | null) => readonly Modifier[];
export interface SavedEffect { name: string; ticks: number; strength: number }

/** The effects that last a while. Their time runs only while the player is in the game. */
export class Effects {
  private readonly running = new Map<string, SavedEffect>();

  /** Starts an effect that content defined, or starts it anew. */
  start(name: string, ticks: number, strength = 0) { this.running.set(name, { name, ticks, strength }); }
  stop(name: string) { this.running.delete(name); }
  get(name: string) { return this.running.get(name); }
  /** Returns whether one of them is over. */
  tick() {
    const before = this.running.size;
    for (const e of this.running.values()) if (--e.ticks <= 0) this.running.delete(e.name);
    return this.running.size < before;
  }

  get all(): readonly SavedEffect[] { return [...this.running.values()]; }
  load(saved: readonly SavedEffect[]) { for (const e of saved) this.running.set(e.name, { ...e }); }
}

/** A number after everything that works on it at one stage, for a skill or for the player as a whole. */
export function modified(player: Player, value: number, stage: Stage, skill: Skill | null = null) {
  const { sources, effects } = player.world.content;
  return modify(value, stage, [...sources.flatMap((source) => source(player, skill)), ...player.effects.all.flatMap((e) => effects.get(e.name)?.(e.strength, skill) ?? [])]);
}

/** The level that counts when something may fail: as the player sees it, with invisible levels on top. */
export const effectiveLevel = (player: Player, skill: Skill) => modified(player, player.skills.level(skill), "invisible level", skill);

/** Whether a try of the player works, with everything that changes the chance. */
export function attempt(player: Player, skill: Skill, profile: ChanceProfile, { low, high }: Endpoints) {
  const at = (value: number) => modified(player, value, "endpoints", skill);
  return succeeds(profile, effectiveLevel(player, skill), { low: at(low), high: modified(player, at(high), "high endpoint", skill) }, modified(player, 1, "chance", skill), player.world.random);
}

/** Experience for what a player did, with what they have for more of it. UNRESOLVED: whether the game rounds the base and the extra apart; here once, at the end. */
export function earn(player: Player, skill: Skill, points: number) { player.skills.addXp(skill, modified(player, points, "xp", skill)); }
