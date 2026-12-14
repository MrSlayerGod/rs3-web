import type { Ability } from "./abilities.ts";

/** Stacks at most. DOCUMENTED: wiki "Bloodlust" revision 37323898, "Necrosis" revision 37312195. */
const MOST = { bloodlust: 4, necrosis: 12 } as const;
export const FULL_BLOODLUST = MOST.bloodlust;

/**
 * What a player has going in a fight besides adrenaline: abilities that rest, one that waits for its turn, and what
 * earlier ones left behind. Leaving the game clears it all (DOCUMENTED: wiki "Cooldown" revision 37032227).
 */
export class Focus {
  /** the first tick each ability can be used again, by its config struct */
  readonly ready = new Map<number, number>();
  /** picked by the player, to be used as soon as it can */
  queued: Ability | null = null;
  /** a channelled ability goes on until this tick; its hits ask whether it is still the same one */
  channel: { until: number; moves: boolean } | null = null;
  bloodlust = 0;
  necrosis = 0;
  /** Fury makes the next melee attack critical more often; Sonic Wave makes the next magic ability cheaper, until this tick */
  fury = false;
  flowUntil = 0;

  /** Adds stacks, or takes them with a number below 0. */
  add(kind: keyof typeof MOST, stacks: number) { this[kind] = Math.max(0, Math.min(MOST[kind], this[kind] + stacks)); }
}
