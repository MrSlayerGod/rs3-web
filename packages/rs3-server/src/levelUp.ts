import { RS3_SKILLS } from "../../rs3-formats/src/itemStats.ts";
import { baseLifePoints } from "../../rs3-mechanics/src/life.ts";
import type { Player } from "./player.ts";
import { Place } from "./screen.ts";
import type { Skill } from "./skills.ts";

/**
 * Config enums by the number a skill has in the level-up window: its jingle, what is said, and its place in RS3_SKILLS.
 * Jingles for a higher level: "over50" and "99_and_120" in the cache's own names; wiki "Jingles" revision 37298624: from 50 on.
 */
const JINGLES = 1479, OVER_50 = 1480, MASTERED = 6567, CONGRATULATIONS = 1477, SKILL_OF_NUMBER = 681;
/** Player varps: a bit for each skill with a new level, and the last one that got one. Varbits: all levels together, the skill that was looked at. */
const NEW_LEVELS = 1227, LAST = 6094, TOTAL_LEVEL = 3261, LOOKED_AT = 3264;
/** The window, and its client variable: the skill in bits 0 to 5 and the level from bit 23 on (varbits 31168 and 31169 [C]). */
const WINDOW = 1216, SHOWN_LEVEL = 5188, LEVEL_FROM = 23;
const FIREWORKS = 2457;

/** Fireworks, the message and the window for a level gained. */
export function levelUp(player: Player, skill: Skill, level: number, gained: number) {
  const { number, place } = numbersOf(player, skill), { vars, world: { data } } = player;
  vars.setAll({ [LAST]: number, [NEW_LEVELS]: vars.get(NEW_LEVELS) | (1 << place) });
  tellTotal(player);
  player.jingle(Number(data.list(level === 99 || level === 120 ? MASTERED : level >= 50 ? OVER_50 : JINGLES)!.get(number)));
  const news = String(data.list(CONGRATULATIONS)!.get(number)); // "You've just advanced a Prayer level!", or "2 Prayer levels!" (CAPTURE_VERIFIED: N618, and three more)
  player.message(`${gained > 1 ? news.replace(/ an? (\w+) level!$/, ` ${gained} $1 levels!`) : news} You have reached level ${level}.`);
  player.graphic(FIREWORKS, { height: 230 });
  player.graphic(FIREWORKS, { slot: 1, delay: 10, height: 270, rotation: 3 });
  player.graphic(FIREWORKS, { slot: 2, delay: 30, height: 300, rotation: 6 });
  vars.setClient(SHOWN_LEVEL, (level << LEVEL_FROM) | number);
  player.screen.open(Place.notice, WINDOW);
  if (skill === "constitution") player.setLifePoints(player.lifePoints + baseLifePoints(gained));
}

/** The player looks at what a skill offers: its new level is no longer news. Returns the skill's number in windows. */
export function lookedAtLevel(player: Player, skill: Skill) {
  const { number, place } = numbersOf(player, skill), { vars } = player;
  vars.set(NEW_LEVELS, vars.get(NEW_LEVELS) & ~(1 << place));
  vars.setBit(LOOKED_AT, number);
  return number;
}

/** The number of a skill in windows, and its bit in NEW_LEVELS: those are in the order in which the jingles are listed. */
function numbersOf({ world: { data } }: Player, skill: Skill) {
  const id = RS3_SKILLS.indexOf(skill), [number] = [...data.list(SKILL_OF_NUMBER)!].find(([, s]) => s === id)!;
  return { number, place: [...data.list(JINGLES)!.keys()].indexOf(number) };
}

export function tellTotal({ vars, skills }: Player) { vars.setBit(TOTAL_LEVEL, RS3_SKILLS.reduce((sum, skill) => sum + skills.base(skill), 0)); }
