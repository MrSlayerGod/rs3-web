import { WearSlot } from "../../../rs3-formats/src/playerLook.ts";
import { CRITICAL_CHANCE, criticalBonus, hitChance, rollHit } from "../../../rs3-mechanics/src/combat.ts";
import { modified } from "../effects.ts";
import { changed } from "../equipment.ts";
import { canSee } from "../errand.ts";
import type { Npc } from "../npc.ts";
import { affinityOf } from "../npcStats.ts";
import type { Player } from "../player.ts";
import { nameOf } from "../skills.ts";
import { Kind, type Ability, type Flight } from "./abilities.ts";
import { clash } from "./clock.ts";
import { FULL_BLOODLUST } from "./focus.ts";
import type { Hits } from "./hits.ts";
import { AIM, STYLE, type Loadout } from "./loadout.ts";
import { adrenalineOf, changeAdrenaline } from "./marks.ts";
import { GLOBAL_COOLDOWN } from "./stats.ts";
import { missingRune, takeRunes } from "./spells.ts";

/** Varps: from and until which tick nothing else can be used, and the ability that is used now. Client variable: the last one used. */
const V = { start: 4501, end: 4502, next: 686 }, JUST_USED = 4098;
/** Scripts that show a cooldown: the ability's struct, from and until which tick, both anew. The struct that stands for all abilities. CAPTURE_VERIFIED: T687. */
const SET_COOLDOWN = 6570, SHOW_COOLDOWN = 6066, ALL_ABILITIES = 14881;

/** Level of Attack from which a fighter gets stacks of Bloodlust. DOCUMENTED: client script 7495. */
const BLOODLUST_LEVEL = 18;
const FURY = 14701, FURY_CHANCE = 25, SONIC_WAVE = 19342, FLOW_TICKS = 15, FLOW_DISCOUNT = 100;
const SNIPE = 14666, PIERCING_SHOT = 14663, SNIPE_SOONER = 4, FINGER_OF_DEATH = 48297, NECROSIS_DISCOUNT = 100, MOST_NECROSIS = 6;

/**
 * Ticks from the swing until it lands, when the ability has no number of its own (`first`). CAPTURE_VERIFIED: melee T687, ranged
 * T727, magic T930. UNRESOLVED: abilities of Necromancy, here as magic; its basic attack has its own number.
 */
const landing = ({ style }: Loadout) => (style === "melee" ? 1 : 2);
/** How arrows and spells fly, when the ability has no `flights`. CAPTURE_VERIFIED: T727, T930; UNRESOLVED: a spell ends at height 50 for goblins and chickens, and at 128 for people (K192). */
const FLIGHT: Record<"arrow" | "spell", Flight> = { arrow: { start: 48, end: 60, fromHeight: 144, toHeight: 128, progress: 46 }, spell: { start: 42, end: 60, fromHeight: 132, toHeight: 50, progress: 15 } };
/**
 * Slots of graphics: on who uses an ability; on the target, where a second hit is two further on. CAPTURE_VERIFIED for spells: 128
 * whenever nothing else lit up there in that tick (T930, V673, V769 and over 100 others). Behind
 * graphic 8170 (Combust) it is 130, as all through L, and behind 5714 it is 129: neither is here. DERIVED: the same for other styles.
 */
const ON_SELF = 1, ON_TARGET = 128, NEXT_SLOT = 2;
/** Params of an animation: what flies with it, what lights up where it lands, and on who does it; param of what is shot. Of a weapon or a spell: its animation in one hand, and in two. */
const Seen = { flies: [2940, 9412], lands: 2933, self: 2920 }, SHOT = 2940, ANIMATION = 2914, TWO_HANDED = 2919, BY_WEAPON = 2915;
const PUNCH = 18224;

/** The adrenaline an ability takes from this player now. */
export function costOf({ focus, world }: Player, ability: Ability) {
  const less = ability.ability === FINGER_OF_DEATH ? NECROSIS_DISCOUNT * Math.min(MOST_NECROSIS, focus.necrosis) : ability.style === "magic" && world.now < focus.flowUntil ? FLOW_DISCOUNT : 0;
  return Math.max(0, ability.cost - less);
}
/** Why a player can't use an ability with what they hold; undefined when they can. The words are ours: the game's are not recorded. */
export function misfit(player: Player, loadout: Loadout, ability: Ability) {
  const skill = AIM[ability.style];
  if (player.skills.base(skill) < ability.level) return `You need ${/^[aeiou]/.test(skill) ? "an" : "a"} ${nameOf(skill)} level of ${ability.level} to use ${ability.name}.`;
  if (loadout.style !== ability.style || (ability.needs && ability.needs !== loadout.form)) return `You can't use ${ability.name} with what you wield.`;
  return undefined;
}
/** Whether it has rested enough and there is adrenaline for it. */
export const isReady = (player: Player, ability: Ability) => player.world.now >= (player.focus.ready.get(ability.ability) ?? 0) && adrenalineOf(player) >= costOf(player, ability);

/** Takes what a shot or a spell costs; gives the reason when there is none. An arrow is gone from the quiver at once, and may lie under the target later. */
function pay(player: Player, { style, takesAmmo, spell }: Loadout, shot: number | undefined): string | undefined {
  const { worn, world } = player;
  if (style === "magic" && spell) {
    const lacks = missingRune(player, spell);
    if (lacks) return `You do not have enough ${world.data.item(lacks.item)?.name ?? "rune"}s to cast this spell.`;
    takeRunes(player, spell);
  }
  if (takesAmmo && shot === undefined) return "You have no ammo in your quiver.";
  if (shot === undefined) return undefined;
  const slot = takesAmmo ? WearSlot.Ammo : WearSlot.Weapon;
  worn.remove(shot, 1, slot);
  if (!worn.slots[slot]) changed(player); // the last one
  return undefined;
}
/** A weapon that is thrown itself: they stack. */
const throwable = ({ weapon, world: { data } }: Player) => (weapon !== undefined && data.item(weapon)?.stackability === 1 ? weapon : undefined);
/** Arrows break in 15 of 100 shots, however many hits a shot has. DOCUMENTED: wiki "Arrows" revision 37200964. CAPTURE_VERIFIED: the others lie under the target when the hit lands (T729, T735, T738). */
const BREAKS = 0.15;

/** The chance to hit an NPC in percent, which scales the damage. */
export const chanceAgainst = (npc: Npc, loadout: Loadout) => hitChance(affinityOf(npc.stats, STYLE[loadout.style], loadout.type), loadout.accuracy, npc.stats.armour);

/** The player uses an ability on an NPC. Returns why not, if they can't pay for it. */
export function use(player: Player, npc: Npc, ability: Ability, loadout: Loadout, hits: Hits): string | undefined {
  const { world, focus, vars, screen } = player, { now, data } = world;
  const shot = loadout.style !== "ranged" ? undefined : loadout.takesAmmo ? loadout.ammo : throwable(player), refused = pay(player, loadout, shot);
  if (refused) return refused;
  clash(player, npc, now);
  const cost = costOf(player, ability), wild = ability.bloodlusted && focus.bloodlust >= FULL_BLOODLUST;
  const percents = wild ? ability.bloodlusted! : loadout.form === "two weapons" && ability.twoWeapons || ability.hits;

  changeAdrenaline(player, ability.gain - cost);
  const fury = focus.fury && loadout.style === "melee";
  if (fury) focus.fury = false;
  if (cost < ability.cost) { if (ability.ability === FINGER_OF_DEATH) focus.add("necrosis", -MOST_NECROSIS); else focus.flowUntil = 0; }
  if (wild) focus.add("bloodlust", -FULL_BLOODLUST);
  else if (player.skills.base("attack") >= BLOODLUST_LEVEL) focus.add("bloodlust", ability.bloodlust ?? 0);
  focus.add("necrosis", ability.necrosis ?? 0);
  if (ability.ability === FURY) focus.fury = true;
  if (ability.ability === SONIC_WAVE) focus.flowUntil = now + FLOW_TICKS;

  player.attacksAt = now + GLOBAL_COOLDOWN;
  const channel = focus.channel = ability.channel ? { until: now + ability.channel, moves: ability.movesWhileChannelling } : null;
  vars.setAll({ [V.start]: now, [V.end]: player.attacksAt });
  vars.set(V.next, ability.ability);
  vars.set(V.next, -1);
  vars.setClient(JUST_USED, ability.ability);
  const rest = (struct: number, until: number) => { screen.script(SET_COOLDOWN, struct, now, until, 1, 1); screen.script(SHOW_COOLDOWN, struct); };
  rest(ALL_ABILITIES, player.attacksAt);
  if (ability.cooldown) { focus.ready.set(ability.ability, now + ability.cooldown); rest(ability.ability, now + ability.cooldown); }

  const animation = animationOf(player, loadout, ability), seen = data.animation(animation) ?? {};
  player.animate(animation);
  const around = ability.self ?? Number(seen[Seen.self] ?? 0);
  if (around) player.graphic(around, { slot: ON_SELF });

  const skill = loadout.power, level = player.skills.base(skill), first = ability.first ?? landing(loadout);
  const roll = (least: number, most: number) => {
    const critical = world.random() * 100 < modified(player, CRITICAL_CHANCE + (ability.critical?.chance ?? 0) + (fury ? FURY_CHANCE : 0), "critical chance", skill);
    const bonus = critical ? modified(player, criticalBonus(level) + (ability.critical?.damage ?? 0), "critical damage", skill) : null;
    return { critical, damage: rollHit({ damage: loadout.damage, least, most, chance: chanceAgainst(npc, loadout), boost: modified(player, 1, "damage", skill), critical: bonus }, world.random) };
  };
  percents.forEach(([least, most], i) => {
    const at = first + i * ability.every, rolled = roll(least, most), still = () => !channel || focus.channel === channel;
    if (loadout.style !== "melee") {
      const fly = () => { if (still() && !npc.hidden) launch(player, npc, loadout, ability, i, seen, shot); };
      if (at <= landing(loadout)) { if (i === 0 || ability.every || ability.flights?.[i]) fly(); } else hits.later(at - landing(loadout), player, fly);
    }
    hits.later(at, player, () => {
      if (!still() || (channel && loadout.style !== "melee" && !canSee(world.ground.map, player, npc))) return;
      if (i === 0 && shot !== undefined && world.random() >= BREAKS) world.groundItems.drop({ id: shot, amount: 1 }, npc, player);
      hits.hurt(player, npc, { style: loadout.style, ...rolled });
      if (ability.ability === PIERCING_SHOT && rolled.damage) sooner(player, SNIPE, SNIPE_SOONER);
    });
  });
  return undefined;
}

/** A cooldown ends some ticks earlier. */
function sooner(player: Player, ability: number, ticks: number) {
  const { now } = player.world, until = (player.focus.ready.get(ability) ?? 0) - ticks;
  if (until + ticks <= now) return;
  player.focus.ready.set(ability, until);
  player.screen.script(SET_COOLDOWN, ability, now, Math.max(now, until), 0, 1);
  player.screen.script(SHOW_COOLDOWN, ability);
}

/** The animation of the weapon for a basic attack, of the spell when one is cast, and what an ability has for the weapon or for how it is held. */
function animationOf({ world: { data } }: Player, { struct, spell, form }: Loadout, ability: Ability) {
  const weapon = data.struct(struct ?? -1), own = (ability.kind === Kind.attack && spell ? data.struct(spell.struct) : data.struct(ability.ability)) ?? {};
  if (own[BY_WEAPON]) return data.listed(Number(own[BY_WEAPON]), struct ?? -1) ?? PUNCH;
  return Number((form === "two hands" && own[TWO_HANDED]) || own[ANIMATION] || weapon?.[ANIMATION] || PUNCH);
}

/** What is shot for one hit of an ability, and what lights up where it ends. */
function launch(player: Player, npc: Npc, { style }: Loadout, { flights, lands }: Ability, hit: number, seen: Record<number, number | string>, shot: number | undefined) {
  const { world } = player, flight = flights?.[hit] ?? (style === "ranged" ? FLIGHT.arrow : FLIGHT.spell);
  const models = [Number(world.data.item(shot ?? -1)?.params[SHOT] ?? 0), ...Seen.flies.map((param) => Number(seen[param] ?? 0))].filter((id) => id > 0);
  for (const id of models) world.projectile(player, npc, { ...flight, id });
  if (Number(seen[Seen.lands] ?? 0) > 0) npc.graphic(Number(seen[Seen.lands]), lands ?? { slot: ON_TARGET + (flights ? NEXT_SLOT * hit : 0), delay: flight.end, height: flight.toHeight });
}
