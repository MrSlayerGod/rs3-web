import fs from "node:fs";
import type { WalkMap } from "../../../rs3-collision/src/walkMap.ts";
import type { CombatClass } from "../../../rs3-formats/src/itemStats.ts";
import { hitChance } from "../../../rs3-mechanics/src/combat.ts";
import { between } from "../../../rs3-mechanics/src/maths.ts";
import { apart } from "../actor.ts";
import { beside, canSee } from "../errand.ts";
import { Npc, type Fighting } from "../npc.ts";
import { Style } from "../npcStats.ts";
import type { Blow, MonsterSpell } from "../content.ts";
import type { GameData } from "../gameData.ts";
import type { World } from "../world.ts";
import { clash, warn } from "./clock.ts";
import type { Hits } from "./hits.ts";
import { defenceOf, loadoutOf } from "./loadout.ts";
import { strikeSounds } from "./noises.ts";

/**
 * NPCs go no further than this from their spawn for a fight, and after nobody who is further than this from themselves.
 * MEASURED for goblins: one followed a runner 7 tiles ahead, gave up at 9 and walked on until it was 8 from its spawn
 * (D49 to D56); another left one alone who was 10 from its spawn, and not at 8 (F277, F280). UNRESOLVED: whether it is the same for all.
 */
export const LEASH = 8;
/** Tiles an archer or a mage among them hits over. UNRESOLVED: the cache has no number for it. */
const FAR = 7;
const STYLE_OF: Record<number, CombatClass> = { [Style.melee]: "melee", [Style.ranged]: "ranged", [Style.magic]: "magic", [Style.necromancy]: "necromancy" };
/** A curse takes this part of a level, and no less than one. DOCUMENTED: wiki "Weaken" spells take 5%; CAPTURE_VERIFIED: 1 to 0 (D120). */
const CURSE = 0.05;
/** Param of a weapon's struct: how its bearer catches a blow (F286); and without a weapon, which is UNRESOLVED. */
const BLOCK = 2917, UNARMED_BLOCK = 18346;
type Movements = { attack?: number; flinch?: number; death?: number };
const movements: Record<number, Movements> = Object.fromEntries((JSON.parse(fs.readFileSync(new URL("../../../../data/rs3/mechanics/monster-animations.json", import.meta.url), "utf8")).records as (Movements & { npc: number })[]).map((r) => [r.npc, r]));
/** Explicit content, then cache struct, named family, or a uniquely identified held weapon (DERIVED). */
export function monsterAnimation(type: number, role: keyof Movements, explicit?: number) { return explicit ?? movements[type]?.[role]; }

/** Whether an NPC can hit someone from where it stands. MEASURED: by hand never diagonally (48 of 48 blows), though players do (T687). */
export function canHit(map: WalkMap, npc: Npc, enemy: Fighting) {
  if (npc.stats.style === Style.melee) return beside(map, enemy.x, enemy.y, npc);
  return apart(npc, enemy) <= FAR && canSee(map, enemy, npc);
}

/**
 * In percent. MEASURED between NPCs: guards hit goblins 50 times out of 50, goblins hit guards once in 38. DERIVED: the
 * ratings in their params alone say so, 134 against 120 and 20 against 234; with parts for the levels and an affinity, as
 * for players, it would be 89% and 12%. UNRESOLVED: other formulas fit as well, and whether this one is also that for players.
 */
function chanceOf(npc: Npc, enemy: Fighting, style: CombatClass) {
  if (enemy instanceof Npc) return hitChance(100, npc.stats.given.accuracy, enemy.stats.given.armour);
  const { worn, level, affinity } = defenceOf(enemy);
  return hitChance(affinity[style], npc.stats.accuracy, worn + level);
}

/**
 * An NPC attacks who it fights, when it is its turn and it can; returns whether it did. DOCUMENTED: how often and how hard
 * at most are params of the NPC. MEASURED: the chance decides whether it hits, not how hard as for players, and each whole
 * damage up to its most is as likely (39 blows of guards: 3 to 256 of 260, 131.5 on average).
 */
export function attack(npc: Npc, enemy: Fighting, world: World, hits: Hits): boolean {
  const { stats } = npc, { now, random, content, data, ground: { map } } = world;
  if (!stats.maxHit || now < npc.attacksAt || enemy.lifePoints <= 0 || !canHit(map, npc, enemy)) return false;
  npc.attacksAt = now + stats.ticks;
  const { attack, sounds, lands, spell, curse, blow } = content.fighters.get(npc.type) ?? {}, style = STYLE_OF[stats.style] ?? "melee";
  if (curse && npc.cursed !== enemy && !(enemy instanceof Npc)) {
    npc.cursed = enemy;
    npc.fought = now;
    warn(enemy);
    cast(npc, enemy, curse, world);
    enemy.skills.drain(curse.drains, Math.max(1, Math.floor(enemy.skills.base(curse.drains) * CURSE)));
    enemy.message(curse.says);
    return true;
  }
  clash(npc, enemy, now);
  if (blow) { strikeSounds(npc, enemy, { attack: sounds?.attack }, 0, random); strike(npc, enemy, blow(npc.blows++, random), style, world, hits); return true; }
  const animation = monsterAnimation(npc.type, "attack", attack);
  if (animation !== undefined) npc.animate(animation);
  if (spell) cast(npc, enemy, spell, world);
  const damage = random() * 100 < chanceOf(npc, enemy, style) ? between(1, stats.maxHit, random) : 0;
  if (sounds) strikeSounds(npc, enemy, sounds, damage, random);
  const land = () => hurt(npc, enemy, style, damage, hits, data);
  // a player sees at once that a blow misses (D23, D43), and nothing at all of a spell that does (D132, D144); arrows are DERIVED
  if (damage || enemy instanceof Npc) hits.later(lands ?? (style === "melee" ? 1 : 2), enemy, land);
  else if (style === "melee") land();
  return true;
}

const hurt = (npc: Npc, enemy: Fighting, style: CombatClass, damage: number, hits: Hits, data: GameData) => (enemy instanceof Npc
  ? hits.hurt(npc, enemy, { style, damage, critical: false })
  : hits.hurtPlayer(enemy, npc, { style, damage, block: Number(data.struct(loadoutOf(enemy).struct ?? -1)?.[BLOCK] ?? UNARMED_BLOCK) }));

/** One blow of who has several kinds. Each of its hits may miss. */
function strike(npc: Npc, enemy: Fighting, { animation, graphic, flies = [], lands = [], hits: all, ticks }: Blow, style: CombatClass, world: World, hits: Hits) {
  const { random, data, now } = world;
  if (ticks !== undefined) npc.attacksAt = now + ticks;
  npc.animate(animation);
  if (graphic) npc.graphic(graphic.id, graphic);
  for (const one of flies) world.projectile(npc, enemy, one);
  all.forEach(({ after, damage: [least, most] }, i) => {
    const damage = random() * 100 < chanceOf(npc, enemy, style) ? between(least, most, random) : 0;
    hits.later(after, enemy, () => {
      if (i === 0) for (const { graphic: id, ...how } of lands) enemy.graphic(id, how);
      hurt(npc, enemy, style, damage, hits, data);
    });
  });
}

function cast(npc: Npc, enemy: Fighting, { cast: { animation, graphic, height = 0, sound }, flies, lands }: MonsterSpell, world: World) {
  npc.animate(animation);
  if (graphic !== undefined) npc.graphic(graphic, { height });
  if (sound) npc.noise({ ...sound, rate: sound.rate && between(...sound.rate, world.random) });
  world.projectile(npc, enemy, flies);
  enemy.graphic(lands.graphic, { height: lands.height, rotation: lands.rotation, delay: flies.end });
  if (lands.sound) enemy.noise({ ...lands.sound, delay: flies.end });
}
