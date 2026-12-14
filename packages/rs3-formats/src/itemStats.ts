/**
 * RS3 equipment stats from item params (docs/formats/items.md §8). The cache stores them as params on the item
 * config (op 249); the meanings below are from VirtueRS3 (MIT; requirement pairs, attack speed, weapon struct) and the
 * owner's OpenRS engine (its port of the client scripts that fill the Loadout tab: 5828, 7241, 7244, 8461, 8465,
 * 19653, 21026). Item weights are not in the cache at all.
 */

/** RS3 skill ids (update_stat order in the owner's 952.1 capture): 0-22 match OSRS/TSPS, 23+ are RS3-only. */
export const RS3_SKILLS = ["attack", "defence", "strength", "constitution", "ranged", "prayer", "magic", "cooking", "woodcutting",
  "fletching", "fishing", "firemaking", "crafting", "smithing", "mining", "herblore", "agility", "thieving", "slayer", "farming",
  "runecrafting", "hunter", "construction", "summoning", "dungeoneering", "divination", "invention", "archaeology", "necromancy"] as const;

export const ItemParam = {
  /** requirement pairs (skill, level): 749/750, 751/752, ... 759/760 */
  FirstRequirement: 749, RequirementPairs: 6,
  AttackSpeed: 14, WeaponStruct: 686, AttackType: 2853,
  Armour: 2870, LifePoints: 1326, Prayer: 2946, NotAWeapon: 2832,
  MeleeDamage: 641, RangedDamage: 643, MagicDamage: 965, NecroDamage: 8881,
  MeleeAccuracy: 3267, RangedAccuracy: 4, MagicAccuracy: 3, NecroAccuracy: 8879,
  MeleeWeapon: 2825, RangedWeapon: 2826, MagicWeapon: 2827, NecroWeapon: 8898,
} as const;

export type CombatClass = "melee" | "ranged" | "magic" | "necromancy";

export interface Rs3ItemStats {
  /** skill id (RS3_SKILLS index) -> level; only pairs whose skill and level are both set */
  requirements: { skill: number; level: number }[];
  /** the weapon class from the class flags (magic tested first, as script 7244), or null */
  weaponClass: CombatClass | null;
  /** armour value as the hover box shows it (param ÷ 10) */
  armour: number;
  /** damage per class, as stored (tenths are the script's display unit) */
  damage: Record<CombatClass, number>;
  /** accuracy per class, the raw param (the client maps it through tier enums 7338/7339 for display) */
  accuracy: Record<CombatClass, number>;
  lifePoints: number; prayer: number;
  /** attack type key (enum 6744), from param 2853 or else the weapon struct's 2853; 0 = none */
  attackType: number;
  /** param 14 as stored, -1 when absent [U: unit] */
  attackSpeed: number;
}

type Params = Record<number, number | string> | Map<number, number | string>;
const raw = (p: Params | undefined, k: number) => (p instanceof Map ? p.get(k) : p?.[k]);
const get = (p: Params | undefined, k: number): number => { const v = raw(p, k); return typeof v === "number" ? v : 0; };

/** Stats of one item; `struct(id)` resolves the weapon struct (param 686) for the attack type, if available. */
export function itemStats(params: Params, struct?: (id: number) => Params | undefined): Rs3ItemStats {
  const requirements: Rs3ItemStats["requirements"] = [];
  for (let i = 0; i < ItemParam.RequirementPairs; i++) {
    const skillRaw = raw(params, ItemParam.FirstRequirement + 2 * i);
    const level = get(params, ItemParam.FirstRequirement + 2 * i + 1);
    if (typeof skillRaw === "number" && skillRaw >= 0 && skillRaw < RS3_SKILLS.length && level > 0) requirements.push({ skill: skillRaw, level });
  }
  const weaponClass: CombatClass | null = get(params, ItemParam.MagicWeapon) === 1 ? "magic" : get(params, ItemParam.MeleeWeapon) === 1 ? "melee"
    : get(params, ItemParam.RangedWeapon) === 1 ? "ranged" : get(params, ItemParam.NecroWeapon) === 1 ? "necromancy" : null;
  const ws = raw(params, ItemParam.WeaponStruct);
  const attackType = get(params, ItemParam.AttackType) || (typeof ws === "number" ? get(struct?.(ws), ItemParam.AttackType) : 0);
  const speed = raw(params, ItemParam.AttackSpeed);
  return {
    requirements, weaponClass,
    armour: get(params, ItemParam.Armour) / 10,
    damage: { melee: get(params, ItemParam.MeleeDamage), ranged: get(params, ItemParam.RangedDamage), magic: get(params, ItemParam.MagicDamage), necromancy: get(params, ItemParam.NecroDamage) },
    accuracy: { melee: get(params, ItemParam.MeleeAccuracy), ranged: get(params, ItemParam.RangedAccuracy), magic: get(params, ItemParam.MagicAccuracy), necromancy: get(params, ItemParam.NecroAccuracy) },
    lifePoints: get(params, ItemParam.LifePoints), prayer: get(params, ItemParam.Prayer),
    attackType, attackSpeed: typeof speed === "number" ? speed : -1,
  };
}
