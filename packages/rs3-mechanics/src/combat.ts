import { between, clamp, down, type Random } from "./maths.ts";

/**
 * Combat since March 2026 (spec 8), revision 952. DOCUMENTED: wiki "Ability damage", "Hit chance", "Critical strike"; the
 * combat level is client script 1432.
 */

/**
 * What a level is worth in damage, rounded to the nearest. CAPTURE_VERIFIED by varp 3531: 6, 10 and 16 of 102, 106 and 112
 * (Necromancy 2, 3 and 5, N1869 to N2174), and all 223 of a staff without a spell (Strength 81, S0); rounded down the last three would be one less.
 */
const fromLevel = (level: number) => Math.round((2.5 * 145 * Math.log1p((0.6 * level) / 145)) / Math.log(1.6));

/**
 * Ability damage, in life points, of each way of holding weapons. `weapon` is what the weapon does (`damageOfTier`, held
 * back by `underStrength`, or split over bow and arrow), `bonus` the style's damage of everything else that is worn.
 * CAPTURE_VERIFIED at level 1: unarmed 3 and a bronze dagger 41 (T656), a shortbow without arrows 28 (T723) and with
 * bronze ones 76 (T725), a staff with Air Strike 76 (T924). Two hands take half as much again of both parts, each rounded
 * down by itself: 87 at Magic 3 (N0), 827 at Magic 99 (L0). UNRESOLVED: the rounding of the second weapon.
 */
export const weaponDamage = {
  mainHand: (level: number, weapon: number, bonus: number) => fromLevel(level) + down(weapon + bonus),
  offHand: (level: number, weapon: number, bonus: number) => Math.floor(0.5 * weaponDamage.mainHand(level, weapon, bonus)),
  twoHanded: (level: number, weapon: number, bonus: number) => Math.floor(1.5 * fromLevel(level)) + down(1.5 * (weapon + bonus)),
};
/** What a tier is worth in one hand. */
export const PER_TIER = 9.6;
const LOWEST_TIER = 5;
/** What a weapon or ammunition of a tier does in one hand. DOCUMENTED: config enum 7443; nothing counts for less than tier 5. */
export const damageOfTier = (tier: number) => (tier > 0 ? PER_TIER * Math.max(LOWEST_TIER, tier) : 0);
/**
 * A melee weapon of a tier above the wielder's Strength does at least three quarters of its damage, and the rest by
 * how near the Strength is. DOCUMENTED: client script 8461; CAPTURE_VERIFIED: 38 and a bit of a bronze dagger's 48 at Strength 1 (T656).
 * Nothing is rounded here: with enough Strength a weapon must come to the wiki's number, which rounds once, with the bonus.
 * The wiki ("Ability damage" revision 37339727) and the specification take the lower of both tiers instead, which would be 12.
 */
export const underStrength = (damage: number, strengthLevel: number, tier: number) => {
  const percent = 75 + (tier > 0 ? Math.floor((25 * Math.min(strengthLevel, tier)) / tier) : 25);
  return (damage * percent) / 100;
};
/**
 * The damage tier of a weapon, from its damage (in tenths) and speed: a slow one does more per hit for the same tier. It
 * is the accuracy's tier when the damage fits none. `perHit` is what tier 100 does at speed 4. DOCUMENTED: client script 1924.
 */
export function tierOfDamage(damage: number, speed: number, accuracyTier: number, kind: "one hand" | "two hands" | "bow") {
  const perHundred = { "one hand": 9600, "two hands": 14400, bow: 4800 }[kind] + (speed - 4) * (kind === "one hand" ? 2650 : 3975);
  const tier = Math.floor((damage * 100 + Math.floor(perHundred / 2)) / perHundred), exactly = Math.floor((perHundred * tier) / 100);
  return tier > 0 && damage >= exactly && damage <= exactly + 1 ? tier : accuracyTier;
}

/** What a level or a tier is worth in accuracy and armour, before rounding. */
const curve = (x: number) => x ** 3 / 1250 + 4 * x + 40;
/** The part of the level in accuracy, and of Defence in armour. */
export const ratingOfLevel = (level: number) => Math.floor(curve(level));
/** As the wiki writes it. The server takes a weapon's own number instead, which the cache rounds to the nearest (enum 7339: tier 7 is 171, not 170). */
export const ratingOfWeapon = (accuracyTier: number) => Math.floor(2.5 * curve(accuracyTier));
/** What armour of the wrong style takes from accuracy: `weak` is worn armour of the style weak to the attack, `other` of the remaining one. UNRESOLVED: the rounding. */
export const armourPenalty = (weak: number, other: number) => Math.floor(1.5 * weak + 0.8 * other);

/** How easily someone without armour is hit, with any style. CAPTURE_VERIFIED: 60 for each, T0. Monsters have their own. */
export const BARE_AFFINITY = 60;
/** The armour that is worn, each piece with its rating and how easily this attack hits it. DOCUMENTED: wiki "Affinity" revision 37318976. */
export function wornAffinity(pieces: readonly { armour: number; affinity: number }[]) {
  const armour = pieces.reduce((sum, p) => sum + p.armour, 0);
  return armour > 0 ? Math.trunc(pieces.reduce((sum, p) => sum + p.armour * p.affinity, 0) / armour) : BARE_AFFINITY;
}

/**
 * The level whose worth a rating of a monster is, from its param: the highest that does not pass it; 0 below that of level 1.
 * CAPTURE_VERIFIED for Defence: 4, 5, 5, 6, 2 and 85 of six monsters, by the chance to hit them (K192 to K610, L262), where the
 * wiki has 1 for three of them; its levels are the same for 5 in 6 of all others.
 */
export function levelOfRating(rating: number) {
  let level = 0;
  while (Math.round(2.5 * curve(level + 1)) <= rating) level++;
  return level;
}

/**
 * In percent with one decimal, 0 to 100: what accuracy is of armour in whole percent, and the affinity's part of that in whole
 * thousandths. CAPTURE_VERIFIED by client variable 7158: 49.0, 87.3, 82.8, 43.0, 80.5 and 23.6 of six monsters (K192 to K610, L262);
 * cut only once, all six would be higher. UNRESOLVED: a target without armour; it is always hit in full here.
 */
export const hitChance = (affinity: number, accuracy: number, armour: number, added = 0) =>
  clamp((armour > 0 ? Math.min(1000, Math.floor((Math.floor((100 * accuracy) / armour) * affinity) / 10)) / 10 : 100) + added, 0, 100);
/** An ordinary hit on a monster does this share of its damage; below 1% it misses. */
export const scaledHit = (hit: number, chance: number) => (chance < 1 ? 0 : (hit * chance) / 100);

/** Life points that one hit can take at most. DOCUMENTED: wiki "Damage cap" revision 37201729. */
export const MOST_DAMAGE = 30_000;
/**
 * One hit of an ability that does `least` to `most` percent of ability damage, as often each whole number between. The
 * chance works on the ability damage, then come `boost` (prayers) and the roll, then the critical hit (wiki "Ability
 * damage" revision 37339727), each rounded down. CAPTURE_VERIFIED: all 105 basic attacks of six recordings that did not
 * kill, and the 89 direct hits of L262 to L625; five hits of 28 at 43.0% of 76 (K537 to K579) need the first rounding, as 43% of 76 is 32.68
 * and 90% of that 29. UNRESOLVED: the place of prayers, here on both ends, and that a hit which lands does 1 at least.
 */
export function rollHit(o: { damage: number; least: number; most: number; chance: number; boost?: number; critical: number | null }, random: Random) {
  if (o.chance < 1) return 0;
  const scaled = down(scaledHit(o.damage, o.chance)), end = (percent: number) => down((scaled * percent * (o.boost ?? 1)) / 100), hit = between(end(o.least), end(o.most), random);
  return clamp(down(o.critical === null ? hit : criticalHit(hit, o.critical)), 1, MOST_DAMAGE);
}

/** In percent: how often an ordinary attack is critical, and how much more that does. */
export const CRITICAL_CHANCE = 10;
export const criticalBonus = (level: number) => (level < 20 ? 10 : 5 + 5 * Math.min(9, Math.floor(level / 10)));
export const criticalHit = (hit: number, bonus: number) => (hit * (100 + bonus)) / 100;

export interface CombatLevels { attack: number; strength: number; magic: number; ranged: number; necromancy: number; defence: number; constitution: number; prayer: number; summoning: number }
/** From levels without boosts. Script 1432: so on a members' world; on a free one Summoning does not count. */
export function combatLevel(l: CombatLevels) {
  const best = Math.max(l.attack + l.strength, 2 * l.magic, 2 * l.ranged, 2 * l.necromancy);
  return Math.floor((Math.floor((13 * best) / 10) + l.defence + l.constitution + Math.floor(l.prayer / 2) + Math.floor(l.summoning / 2)) / 4);
}

/**
 * Points of experience for damage that counts, to share between the skills in use, and for Constitution.
 * CAPTURE_VERIFIED: 250 life points give 4.1 to each of three skills, or 6.2 to each of two, and 4.1 to Constitution (T700, T738);
 * 50 give 1.2, 1.2 and 0.8 (T932). DOCUMENTED: some monsters have another rate (wiki, their own pages), `xp` for all their life points.
 */
export const combatXp = (damage: number, rate = 0.05) => ({ skills: damage * rate, constitution: damage * rate * 0.33 });
/** Damage that a player's Defence level takes away, a tenth of a percent per level. DOCUMENTED: client script 8465. */
export const defended = (damage: number, defence: number) => Math.floor((damage * (1000 - Math.min(99, defence))) / 1000);
