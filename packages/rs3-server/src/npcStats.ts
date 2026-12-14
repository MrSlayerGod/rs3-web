import fs from "node:fs";
import { levelOfRating, ratingOfLevel } from "../../rs3-mechanics/src/combat.ts";
import type { NpcConfig } from "./gameData.ts";

/** How someone fights, as the game numbers it (NPC param 26). */
export const Style = { melee: 1, ranged: 2, magic: 3, necromancy: 17 } as const;
export type StyleId = (typeof Style)[keyof typeof Style];

/** What the wiki knows of a monster and the cache does not (data/rs3/wiki/npc-life-points.json). `xp` is for all its life points. */
export interface MonsterFacts { lp: number; attack?: number; ranged?: number; magic?: number; defence?: number; xp?: number; aggressive?: boolean }

/** What an NPC is worth in a fight (docs/formats/combat.md). */
export interface NpcStats {
  level: number;
  /** undefined when nobody knows them: then it can't be fought */
  lifePoints: number | undefined;
  style: StyleId; maxHit: number;
  /** whole ratings: the equipment in its params and the part of its level */
  accuracy: number; armour: number;
  /** the two ratings without the part of its level */
  given: { accuracy: number; armour: number };
  /** what it is weak to, as a weapon's attack type (`Loadout.type`); how easily that hits it, and styles in general: the one that beats its own, its own, the other */
  weakness: number; affinity: { weak: number; advantage: number; same: number; other: number };
  /** ticks between its attacks */
  ticks: number;
  /** attacks players by itself */
  aggressive: boolean;
  /** experience for all its life points, to share; undefined for the usual rate */
  xp: number | undefined;
}

/** CRUSH is what the target window shows for who has no weakness of its own. */
const CRUSH = 7, USUAL_TICKS = 4;
/** Params by the style it fights with: its greatest hit in tenths, and its accuracy. */
const ATTACK: Record<number, [maxHit: number, accuracy: number, level?: "attack" | "ranged" | "magic"]> = {
  [Style.melee]: [641, 29, "attack"], [Style.ranged]: [643, 4, "ranged"], [Style.magic]: [965, 3, "magic"], [Style.necromancy]: [8881, 8879],
};

/** From the wiki; who is missing there may be like another (tools/build-npc-alike.ts). */
export function monstersFrom(file: string): (id: number) => MonsterFacts | undefined {
  const read = (name: string) => JSON.parse(fs.readFileSync(name, "utf8"));
  const { lifePoints } = read(file) as { lifePoints: Record<string, MonsterFacts> }, { alike } = read(file.replace(/\.json$/, "-alike.json")) as { alike: Record<string, number> };
  return (id) => lifePoints[id] ?? lifePoints[alike[id]];
}

/**
 * DOCUMENTED: the params (client scripts 3267, 3276) and the wiki's levels; the armour rating has a part for the Defence
 * level (wiki "Hit chance" revision 37296912). CAPTURE_VERIFIED: that level is the one whose rating the armour param is
 * (`levelOfRating`). UNRESOLVED: the level of those without that param, 1 in 20 (here the wiki's), that accuracy has a part
 * for a level too, and the levels of the few the wiki leaves out: their combat level stands in.
 */
export function npcStats(config: NpcConfig | undefined, facts: MonsterFacts | undefined): NpcStats {
  const param = (id: number, otherwise: number) => { const v = config?.params[id]; return typeof v === "number" ? v : otherwise; };
  const level = config?.combatLevel ?? 0, style = param(26, Style.melee) as StyleId, [maxHit, accuracy, skill] = ATTACK[style] ?? ATTACK[Style.melee];
  const given = { accuracy: param(accuracy, param(29, 0)), armour: param(2865, 0) };
  return {
    level, style, given, lifePoints: facts?.lp, aggressive: facts?.aggressive ?? false, xp: facts?.xp, maxHit: Math.floor(param(maxHit, 0) / 10), ticks: param(14, USUAL_TICKS),
    accuracy: given.accuracy + ratingOfLevel((skill && facts?.[skill]) ?? level), armour: given.armour + ratingOfLevel(levelOfRating(given.armour) || (facts?.defence ?? level)),
    weakness: param(2848, CRUSH), affinity: { weak: param(2849, 90), advantage: param(2850, 70), same: param(2851, 60), other: param(2852, 50) },
  };
}

/** The style that beats each: melee the archer, arrows the mage, magic the fighter. */
const BEATEN_BY: Record<number, StyleId> = { [Style.ranged]: Style.melee, [Style.magic]: Style.ranged, [Style.melee]: Style.magic };
/**
 * How easily an attack of a style and type hits it, in percent. Necromancy beats nobody and nobody beats it (wiki "Affinity"
 * revision 37318976). CAPTURE_VERIFIED: magic hits a necromancer as the style that neither beats nor is its own, 43.0% at 50
 * (K534 to K606; one NPC seen, arrows are DERIVED). UNRESOLVED: what Necromancy has against the others.
 */
export function affinityOf({ style: own, weakness, affinity }: NpcStats, style: StyleId, type: number) {
  if (type === weakness) return affinity.weak;
  if (style === own || style === Style.necromancy) return affinity.same;
  return BEATEN_BY[own] === style ? affinity.advantage : affinity.other;
}
