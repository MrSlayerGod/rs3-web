import { itemStats, type CombatClass, type Rs3ItemStats } from "../../../rs3-formats/src/itemStats.ts";
import { WearSlot } from "../../../rs3-formats/src/playerLook.ts";
import { armourPenalty, BARE_AFFINITY, damageOfTier, ratingOfLevel, tierOfDamage, underStrength, weaponDamage, wornAffinity } from "../../../rs3-mechanics/src/combat.ts";
import { effectiveLevel, modified } from "../effects.ts";
import type { GameData } from "../gameData.ts";
import { Style, type StyleId } from "../npcStats.ts";
import type { Player } from "../player.ts";
import type { Skill } from "../skills.ts";
import { spellOf, type Spell } from "./spells.ts";

export const STYLE: Record<CombatClass, StyleId> = { melee: Style.melee, ranged: Style.ranged, magic: Style.magic, necromancy: Style.necromancy };
/** The skill that aims, per style; melee hits harder with another, Strength. */
export const AIM: Record<CombatClass, Skill> = { melee: "attack", ranged: "ranged", magic: "magic", necromancy: "necromancy" };
export const POWER: Record<CombatClass, Skill> = { ...AIM, melee: "strength" };
/** The armour an attack is strong against: what is worn of it spoils the aim most. */
const STRONG_AGAINST: Partial<Record<CombatClass, CombatClass>> = { melee: "ranged", ranged: "magic", magic: "melee" };

/** Item params: the category of ammunition a weapon takes and the highest tier of it, or the tier of ammunition; a tier instead of what the damage says; how easily attacks of a style hit armour. */
const Param = { range: 13, speed: 14, takesAmmo: 21, ammoTier: 23, struct: 686, tier: 5716, fullBow: 5665, affinity: { melee: 2866, ranged: 2867, magic: 2868 } } as const;
const ARMOUR_CLASS: [number, CombatClass][] = [[2821, "melee"], [2822, "ranged"], [2823, "magic"], [2824, "necromancy"]];
const PENALISED = [WearSlot.Helm, WearSlot.Body, WearSlot.Legs, WearSlot.Feet, WearSlot.Hands, WearSlot.Shield];
/** The config enum with the tier of each accuracy; the weapon struct of crossbows that do their damage all by themselves. */
const TIER_OF_ACCURACY = 7338, HEAVY_BOW = 14940;
const FIST = 7, BOW_RANGE = 7, STAFF_RANGE = 8;

/** What a player fights with, worked out from what they wear and their levels now. Damage in life points, ratings whole. */
export interface Loadout {
  style: CombatClass;
  form: "one hand" | "two hands" | "two weapons";
  /** attack type, numbered as NPCs' weaknesses; struct with the weapon's animations, if any */
  type: number; struct: number | undefined;
  range: number;
  /** the skills that aim and that give it force */
  aim: Skill; power: Skill;
  /** ability damage of both hands together, and apart */
  damage: number; main: number; off: number;
  accuracy: number; penalty: number;
  /** what the weapon is worth to who can use it fully, for the game's windows; 0 without one */
  tier: number;
  spell: Spell | undefined;
  /** the ammunition worn, if the weapon takes any and this kind fits */
  ammo: number | undefined; takesAmmo: boolean;
}

/** How someone fights with what they hold; with nothing, by hand. */
export function styleOf({ weapon, world: { data } }: Player): { style: CombatClass; twoHanded: boolean } {
  const item = weapon === undefined ? undefined : data.item(weapon);
  return { style: (item && itemStats(item.params).weaponClass) ?? "melee", twoHanded: item?.wearPos2 === WearSlot.Shield };
}

export function loadoutOf(player: Player): Loadout {
  const { worn, world: { data }, skills } = player, { style, twoHanded } = styleOf(player);
  const at = (slot: number) => { const id = worn.slots[slot]?.id, item = id === undefined ? undefined : data.item(id); return item && { id: id!, item, stats: statsOf(data, item.params) }; };
  const weapon = at(WearSlot.Weapon), other = at(WearSlot.Shield), second = other?.stats.weaponClass === style ? other : undefined;
  const ammo = at(WearSlot.Ammo), param = (id: number) => Number(weapon?.item.params[id] ?? 0);
  const takesAmmo = param(Param.takesAmmo) > 0, fits = takesAmmo && ammo?.item.category === param(Param.takesAmmo) ? ammo : undefined;
  const spell = style === "magic" ? spellOf(player) : undefined;

  const rest = worn.slots.flatMap((item, slot) => (item && slot !== WearSlot.Weapon && slot !== WearSlot.Ammo && !(second && slot === WearSlot.Shield) ? [statsOf(data, data.item(item.id)?.params)] : []));
  // a staff without a spell is worth no more than a fist, and is used like one: with Strength and Attack (CAPTURE_VERIFIED: 3, T921; 223 at Strength 81 and a rating of 983 at Attack 90, with Magic 99, S0)
  const idle = style === "magic" && !spell, by: CombatClass = idle ? "melee" : style;
  const bonus = rest.reduce((sum, s) => sum + s.damage[style], 0) / 10, level = skills.level(POWER[by]);
  const strike = (held: typeof weapon, kind: "one hand" | "two hands") => (held ? damageOf(data, held.item.params, held.stats, style, kind, { level, spell, ammoTier: Number(fits?.item.params[Param.ammoTier] ?? 0) }) : 0);

  const both = twoHanded && !idle;
  const main = both ? weaponDamage.twoHanded(level, strike(weapon, "two hands"), bonus) : weaponDamage.mainHand(level, idle ? 0 : strike(weapon, "one hand"), idle ? 0 : bonus);
  const off = second && !idle ? weaponDamage.offHand(level, strike(second, "one hand"), 0) : 0;

  const weak = { hard: 0, other: 0 };
  for (const slot of PENALISED) {
    const piece = at(slot), kind = piece && armourOf(piece.item.params);
    if (kind && kind !== style && piece !== second) weak[style === "necromancy" || STRONG_AGAINST[style] === kind ? "hard" : "other"] += piece.stats.armour;
  }
  const penalty = armourPenalty(weak.hard, weak.other);
  const aim = ratingOfLevel(modified(player, effectiveLevel(player, AIM[by]), "accuracy level", AIM[by]));
  return {
    style, form: second ? "two weapons" : twoHanded ? "two hands" : "one hand", type: spell?.type ?? (weapon?.stats.attackType || FIST), struct: weapon && param(Param.struct),
    range: style === "melee" ? 1 : param(Param.range) || (style === "ranged" ? BOW_RANGE : STAFF_RANGE),
    aim: AIM[by], power: POWER[by], damage: main + off, main, off, penalty, tier: idle || !weapon ? 0 : tierOf(data, weapon.stats.accuracy[style]), spell, ammo: fits?.id, takesAmmo,
    accuracy: Math.max(0, aim + (weapon?.stats.accuracy[style] ?? 0) + rest.reduce((sum, s) => sum + s.accuracy[style], 0) - penalty),
  };
}

/** What a weapon does, as if in one hand. For a bow half as much as other weapons of its tier, and the arrow the rest. */
function damageOf(data: GameData, params: Params, stats: Rs3ItemStats, style: CombatClass, kind: "one hand" | "two hands", o: { level: number; spell: Spell | undefined; ammoTier: number }) {
  const param = (id: number) => Number(params[id] ?? 0), accuracyTier = tierOf(data, stats.accuracy[style]), speed = param(Param.speed) || 4;
  const tier = (as: Parameters<typeof tierOfDamage>[3]) => param(Param.tier) || tierOfDamage(stats.damage[style], speed, accuracyTier, as);
  switch (style) {
    case "melee": return underStrength(damageOfTier(tier(kind)), o.level, accuracyTier);
    case "magic": return damageOfTier(Math.min(accuracyTier, o.spell?.tier ?? 0));
    case "necromancy": return damageOfTier(tier(kind));
    case "ranged": {
      if (!param(Param.takesAmmo)) return damageOfTier(tier(kind));
      const shot = damageOfTier(Math.min(o.ammoTier, param(Param.ammoTier)));
      if (kind === "one hand") return shot;
      if (param(Param.fullBow) === 1 || param(Param.struct) === HEAVY_BOW) return damageOfTier(tier(kind)); // UNRESOLVED: what ammunition adds to these
      return (damageOfTier(tier("bow")) / 2 + shot) / 1.5;
    }
  }
}

type Params = Record<number, number | string>;
const statsOf = (data: GameData, params: Params = {}) => itemStats(params, (id) => data.struct(id));
/** The class of a piece of armour; none for what suits everyone. */
const armourOf = (params: Params) => { const is = ARMOUR_CLASS.filter(([param]) => params[param] === 1); return is.length === 1 ? is[0][1] : undefined; };

/** The highest tier whose accuracy a weapon reaches. */
function tierOf(data: GameData, accuracy: number) {
  let tier = 0;
  for (const [least, of] of data.list(TIER_OF_ACCURACY) ?? []) if (accuracy >= least) tier = Math.max(tier, Number(of));
  return tier;
}

/** What stands between an attack and the player: the rating of armour and Defence, and how easily a style gets through. */
export function defenceOf(player: Player) {
  const { worn, world: { data } } = player;
  const pieces = worn.items.flatMap(({ id }) => { const params = data.item(id)?.params ?? {}, { armour } = statsOf(data, params); return armour > 0 ? [{ armour, params }] : []; });
  const worth = Math.floor(pieces.reduce((sum, p) => sum + p.armour, 0));
  const level = ratingOfLevel(modified(player, effectiveLevel(player, "defence"), "armour level", "defence"));
  const against = (param: number) => wornAffinity(pieces.map((p) => ({ armour: p.armour, affinity: Number(p.params[param] ?? BARE_AFFINITY) })));
  return {
    /** CAPTURE_VERIFIED: the game counts 1 for who wears nothing (varp 711, T0) */
    worn: Math.max(1, worth), level, shield: statsOf(data, data.item(worn.slots[WearSlot.Shield]?.id ?? -1)?.params).armour,
    affinity: { melee: against(Param.affinity.melee), ranged: against(Param.affinity.ranged), magic: against(Param.affinity.magic), necromancy: BARE_AFFINITY },
  };
}
