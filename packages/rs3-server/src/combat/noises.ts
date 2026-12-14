import { between, type Random } from "../../../rs3-mechanics/src/maths.ts";
import type { Fighter } from "../content.ts";
import type { Actor } from "../actor.ts";
import { Npc, type Fighting } from "../npc.ts";
import type { Player } from "../player.ts";

type Sounds = NonNullable<Fighter["sounds"]>;
/** How loud and how fast (256 is as recorded) the cries of monsters are. MEASURED: 170 sounds of goblins. */
const CRY = { volume: 150, rate: [230, 283] }, MISS = { volume: [102, 192], rate: [220, 303] };
/** How much louder a cry of pain is when a blow takes all that is left. */
const LOUDER = 105;

/**
 * What a player cries when hurt, by how much of their life a blow takes; louder the more. CAPTURE_VERIFIED: 8 blows from a
 * share of 0.04, which is silent, to 1 (D125 to D154): their volumes to the digit, and a cry of each kind. DERIVED: where one
 * kind ends and the next begins, which lie between 0.04 and 0.2, 0.2 and 0.27, and 0.41 and 0.59; the others of each kind
 * are the sounds whose names in the cache (index 67, file 64) have the same part: ..._HIT_LOW, _MED, _HIGH and _DEATH. UNRESOLVED: that women have the other set.
 */
const VOICES = {
  male: {
    light: [3103, 3135, 3099, 3132, 3105, 3133, 3134, 3106, 3104, 3119, 3136, 3112, 3100, 3121, 3117, 3138, 3109], middle: [3122, 3118, 3131, 3115, 3116, 3128, 3127, 3126, 3120, 3102, 3140, 3125],
    heavy: [3108, 3129, 3111, 3114, 3124, 3107, 3139, 3101, 3123, 3113], death: [3137, 3110, 3130],
  },
  female: { light: [2638, 2640, 2642, 2644, 2648, 2651, 2652, 2655], middle: [2635, 2636, 2641, 2643, 2647, 2653], heavy: [2637, 2639, 2645, 2649, 2650, 2654], death: [2646] },
};
const SILENT = 0.1, LIGHT = 0.25, MIDDLE = 0.5, VOICE = { volume: 118, louder: 137, rate: [240, 277] }, LOUDEST = 255;

const oneOf = <T>(from: readonly T[], random: Random) => from[Math.floor(random() * from.length)];
const any = ([least, most]: readonly number[], random: Random) => between(least, most, random);

/** MEASURED: an NPC that strikes another cries twice, and is heard when it misses; at a player it cries once and nothing more (F285, D23 to D47). */
export function strikeSounds(npc: Npc, enemy: Fighting, { attack, miss }: Sounds, damage: number, random: Random) {
  if (attack) for (let cries = enemy instanceof Npc ? 2 : 1; cries > 0; cries--) npc.cry(enemy, { id: oneOf(attack, random), volume: CRY.volume, rate: any(CRY.rate, random) });
  if (miss && !damage && enemy instanceof Npc) npc.cry(enemy, { id: oneOf(miss, random), volume: any(MISS.volume, random), rate: any(MISS.rate, random) });
}
/** MEASURED: the louder the more of its life points a blow takes (F275: 194 of 550 is 186, then 82 of 356 is 174). */
export function painSound(npc: Npc, by: Fighting, { hurt }: Sounds, share: number, random: Random) {
  if (hurt) npc.cry(by, { id: oneOf(hurt, random), volume: CRY.volume + Math.floor(LOUDER * share), rate: any(CRY.rate, random) });
}
/** `share` is what the blow took of the life they had. */
export function playerPain(player: Player, by: Actor, share: number, random: Random) {
  if (share < SILENT) return;
  const { light, middle, heavy } = voiceOf(player);
  player.cry(by, { id: oneOf(share < LIGHT ? light : share < MIDDLE ? middle : heavy, random), volume: VOICE.volume + Math.round(VOICE.louder * share), rate: any(VOICE.rate, random) });
}
export function playerDeath(player: Player, by: Actor, random: Random) { player.cry(by, { id: oneOf(voiceOf(player).death, random), volume: LOUDEST, rate: any(VOICE.rate, random) }); }
const voiceOf = ({ look }: Player) => (look.female ? VOICES.female : VOICES.male);
