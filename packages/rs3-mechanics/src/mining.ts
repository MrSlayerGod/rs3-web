import { between, type Random } from "./maths.ts";

/**
 * Mining since the 2019 rework (spec 3), revision 952. DOCUMENTED: wiki "Mining" revision 37194674. The recorded swings at
 * level 1 with a bronze pickaxe on copper and tin all follow from it (test/recorded.test.ts).
 */

/** CAPTURE_VERIFIED: T480, T484, T488 ... : a swing every 4 ticks, the first 2 ticks after the player starts. */
export const SWING_TICKS = 4, FIRST_SWING_TICKS = 2;

export interface Pickaxe { least: number; most: number; penetration: number }
export interface Swing { mining: number; strength: number; /** the pickaxe's part */ roll: number; penetration: number; hardness: number; critical?: number; stamina?: number; rockertunity?: number }

export const rollPickaxe = ({ least, most }: Pickaxe, random?: Random) => between(least, most, random);
/** CAPTURE_VERIFIED: at a rockertunity the pickaxe does its average, rounded down: (1 + 5) × 4 = 24, T538. */
export const averagePickaxe = ({ least, most }: Pickaxe) => Math.floor((least + most) / 2);

/**
 * What a swing does, before any cap. DOCUMENTED; UNRESOLVED: the least it can do when the rock is much too hard, so that
 * this can be below 0. Stamina takes tenths, which are kept.
 * CAPTURE_VERIFIED: levels, pickaxe and critical bonus are added up before a rockertunity multiplies them: (1 + 5 + 5) × 4 = 44, T488.
 */
export function swingDamage({ mining, strength, roll, penetration, hardness, critical = 0, stamina = 1, rockertunity = 1 }: Swing) {
  const base = mining + Math.floor(strength / 10) + roll + critical + Math.min(0, penetration - hardness);
  return Math.round(base * stamina * rockertunity * 10) / 10;
}

const CRITICAL_LEVELS = [1, 3, 9, 11, 17, 22, 24, 32, 34, 43, 44, 52, 59, 61, 65, 74, 79, 84, 87, 99, 105];
/** DOCUMENTED: what a critical swing adds. UNRESOLVED: whether a boosted level counts. */
export const criticalBonus = (mining: number) => 5 * CRITICAL_LEVELS.filter((level) => mining >= level).length;
/** DOCUMENTED: the chance of one, in percent, without what the rock and effects add. */
export const criticalPercent = (mining: number) => (mining >= 85 ? 20 : mining >= 59 ? 15 : 10);

/** DOCUMENTED: stamina from level 15: the base from each level, to which the Agility level is added. */
const STAMINA: [level: number, base: number][] = [[88, 110], [71, 100], [67, 90], [57, 80], [46, 70], [33, 60], [26, 50], [19, 40], [15, 30]];
export const STAMINA_PER_SWING = 10;
/** 0 for who has no stamina yet. */
export function maxStamina(mining: number, agility: number) {
  const base = STAMINA.find(([level]) => mining >= level)?.[1];
  return base === undefined ? 0 : base + agility;
}
/** DOCUMENTED: by the stamina before the swing takes its part; the order is the spec's baseline. */
export const staminaFactor = (stamina: number, most: number) => (most === 0 || stamina >= most ? 1 : stamina > 0 ? 0.9 : 0.2);
export const swingsToEmpty = (stamina: number) => Math.ceil(stamina / STAMINA_PER_SWING);

/**
 * What is won of a rock's ore after a swing, and whether it gave one. CAPTURE_VERIFIED: a swing counts for at most one whole
 * ore (T488: 44 damage on 21 of 40 leaves 21), and what is over stays (T504, T538).
 */
export function dig(won: number, damage: number, durability: number) {
  const now = won + Math.min(durability, Math.max(0, damage));
  return now >= durability ? { ores: 1, won: now - durability } : { ores: 0, won: now };
}
/** The experience of a swing, in points. CAPTURE_VERIFIED: from the damage before the cap of `dig` (T488: 44 damage gives 11.6, not the 10.5 of 40). */
export const swingXp = (damage: number, xpFactor: number) => damage * xpFactor * 0.4;
