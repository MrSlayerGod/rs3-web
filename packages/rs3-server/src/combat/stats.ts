import { itemStats } from "../../../rs3-formats/src/itemStats.ts";
import { ratingOfLevel } from "../../../rs3-mechanics/src/combat.ts";
import { effectiveLevel, modified } from "../effects.ts";
import type { Player } from "../player.ts";
import { AIM, defenceOf, loadoutOf, POWER } from "./loadout.ts";

/** Player varps that the game's windows show of how someone fights (Loadout, Combat Settings, tooltips of abilities). CAPTURE_VERIFIED: T656, T723, T725, T746, T921, T924. */
const V = {
  mainStyle: 717, mainDamage: 3531, mainAccuracy: 3561, offStyle: 718, offDamage: 3532, weaponTier: 4886,
  armour: 711, armourOfLevel: 3563, shield: 4499, against: { melee: 712, ranged: 713, magic: 714, necromancy: 11217 },
  spoiled: { melee: 1037, ranged: 1038, magic: 1039, necromancy: 11308 }, extraLifePoints: 3596, globalCooldown: 9847,
  prayer: { melee: [1029, 1030], ranged: [1031, 1032], magic: [1033, 1034], necromancy: [11306, 11307] }, prayerDefence: 1035,
} as const;
const STYLES = ["melee", "ranged", "magic", "necromancy"] as const;
/** Varbit: the book of abilities that belongs to the weapon. CAPTURE_VERIFIED for the first three; DOCUMENTED: client script 8437. */
const WEAPON_BOOK = 1893, BOOK = { melee: 1, ranged: 2, magic: 3, necromancy: 4 };
/** Ticks in which no other ability can be used after one. CAPTURE_VERIFIED: T687-T736. */
export const GLOBAL_COOLDOWN = 3;

/** Tells the player's client what they are worth in a fight now, after a change of equipment, level, spell or prayer. */
export function tellCombatStats(player: Player) {
  const { vars, skills } = player, l = loadoutOf(player), d = defenceOf(player);
  const levels = (style: typeof STYLES[number]) => modified(player, skills.level(AIM[style]), "accuracy level", AIM[style]) - skills.level(AIM[style]);
  vars.setBit(WEAPON_BOOK, BOOK[l.style]);
  vars.setAll({
    [V.mainStyle]: l.type, [V.mainDamage]: l.main, [V.mainAccuracy]: ratingOfLevel(modified(player, effectiveLevel(player, l.aim), "accuracy level", l.aim)), [V.weaponTier]: l.tier,
    [V.offStyle]: l.form === "two weapons" ? l.type : -1, [V.offDamage]: 2 * l.off, // the windows halve it themselves
    [V.armour]: d.worn, [V.armourOfLevel]: d.level, [V.shield]: d.shield, [V.extraLifePoints]: extraLifePoints(player), [V.globalCooldown]: GLOBAL_COOLDOWN,
    [V.prayerDefence]: modified(player, skills.level("defence"), "armour level", "defence") - skills.level("defence"),
    ...Object.fromEntries(STYLES.flatMap((style) => [
      [V.against[style], d.affinity[style]], [V.spoiled[style], style === l.style ? l.penalty : 0],
      [V.prayer[style][0], levels(style)], [V.prayer[style][1], Math.round((modified(player, 1, "damage", POWER[style]) - 1) * 100)],
    ])),
  });
  if (player.lifePoints > player.maxLifePoints) player.setLifePoints(player.lifePoints);
}

/** Life points and prayer bonus of what is worn. DOCUMENTED: item params 1326 and 2946, which client scripts 8465 and 21026 add up. */
const wornSum = ({ worn, world: { data } }: Player, of: "lifePoints" | "prayer") => worn.items.reduce((sum, { id }) => sum + itemStats(data.item(id)?.params ?? {})[of], 0);
export const extraLifePoints = (player: Player) => wornSum(player, "lifePoints");
export const prayerBonus = (player: Player) => wornSum(player, "prayer");
