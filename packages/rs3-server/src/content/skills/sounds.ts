import type { Player } from "../../player.ts";

/** Varbit: which of a set of sounds the player heard last, counted from 0. CAPTURE_VERIFIED: 2 and 3 with the third and fourth ore sound (T488, T550). */
const LAST_PLAYED = 43237;

/** Plays one of several sounds for the same thing. UNRESOLVED: how the game picks; here any but the last one. */
export function playOne(player: Player, sounds: readonly number[], o: { volume?: number; delay?: number } = {}) {
  const last = player.vars.bit(LAST_PLAYED), others = sounds.map((_, i) => i).filter((i) => i !== last || sounds.length === 1);
  const next = others[Math.floor(player.world.random() * others.length)];
  player.vars.setBit(LAST_PLAYED, next);
  player.sound(sounds[next], { volume: 250, ...o });
}
