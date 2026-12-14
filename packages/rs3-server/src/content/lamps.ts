import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import { RS3_SKILLS } from "../../../rs3-formats/src/itemStats.ts";
import type { Content, HeldItem } from "../content.ts";
import type { Player } from "../player.ts";
import { nameOf, type Skill } from "../skills.ts";
import { confirm } from "./confirm.ts";

/**
 * Lamps and tomes of experience. The cache has what each gives, in params: experience in tenths, the least level, and the
 * one skill it is for, or else a mark for each skill of a lamp for fighters; without any it is for every skill. The game's
 * own window (client script 6035) goes by the same ones.
 */
const Param = { xp: 58, level: 124, skill: 4242 };
const FIGHTERS: Partial<Record<Skill, number>> = { attack: 4018, strength: 4019, defence: 4020, constitution: 4021, ranged: 4022, magic: 4023, prayer: 4024, summoning: 4025, herblore: 4026, slayer: 4027, necromancy: 7946 };
/** The ones with rules of their own in that script, e.g. only some skills, or each skill once. UNRESOLVED here, so they are refused. */
const OWN_RULES = new Set([13439, 25977, 29752, 31076, 36835]);

/** The window to choose a skill: the script that sets it up, its buttons, and the enum from a choice to the number of its skill. */
const WINDOW = 1263, SET_UP = 785, CONFIRM = "1263:74", LATER = "1263:82", CHOICES = 681;

/** What a lamp for one skill asks before it is used up, and the sound of it. CAPTURE_VERIFIED: R13 T640-T643; the words are ours. */
const CLAIM = { sound: 21161, volume: 120 };
/** The enum with the picture of each skill, by its number. It has the recorded 1482 at Prayer. */
const PICTURES = 6008;

/** Quests only have to `award` the item. */
export function lamps(game: Content) { for (const option of ["Rub", "Read"]) game.onItem("any", option, useUp); }

async function useUp(player: Player, { id, slot }: HeldItem) {
  const { backpack, skills, world } = player, { params = {}, name = "" } = world.data.item(id) ?? {}, value = (param: number) => Number(params[param] ?? 0);
  const points = value(Param.xp) / 10, level = value(Param.level), only = Param.skill in params ? RS3_SKILLS[value(Param.skill)] : undefined;
  if (!points || OWN_RULES.has(id)) { player.message("Nothing interesting happens."); return; } // also those whose worth depends on the level: not decoded
  const skill = only ?? await choose(player, id, level);
  if (!skill) return;
  const marked = Object.values(FIGHTERS).some((param) => value(param) === 1);
  if (marked && !only && value(FIGHTERS[skill] ?? -1) !== 1) { player.message(`It can't teach you anything about ${nameOf(skill)}.`); return; }
  if (skills.base(skill) < level) { player.message(`You need level ${level} in ${nameOf(skill)} to learn anything from it.`); return; }
  const gain = `${points.toLocaleString("en")} ${nameOf(skill)} XP`;
  if (only && !(await confirm(player, "Use it up?", `This gives you ${gain}, and is gone then.<br><br>Use it now?`, { yes: "OK", no: "Cancel", picture: Number(world.data.list(PICTURES)?.get(RS3_SKILLS.indexOf(only)) ?? -1) }))) return;
  if (backpack.slots[slot]?.id !== id) return; // all in one go from here, so that nothing is given twice
  const left = world.data.item(id + 1); // a tome has several chapters, each the item after the one before
  backpack.set(slot, chapter(name) > 1 && left && chapter(left.name) === chapter(name) - 1 ? { id: id + 1, amount: 1 } : null);
  skills.addXp(skill, points);
  if (!only) { player.message(`You gain ${points.toLocaleString("en")} experience in ${nameOf(skill)}.`); return; } // UNRESOLVED: no recording has one with a choice
  player.sound(CLAIM.sound, { volume: CLAIM.volume });
  await player.objectBox(id, `You gain ${gain}.`);
}
const chapter = (name: string) => Number(/\((\d)\)$/.exec(name)?.[1] ?? 0);

/** Asks in the game's own window; it greys out what the lamp is not for. DERIVED from the interface and its scripts: no recording has it. */
async function choose(player: Player, lamp: number, level: number): Promise<Skill | undefined> {
  const { screen, world } = player, skills = world.data.list(CHOICES);
  screen.openModal(WINDOW);
  screen.script(SET_UP, level, Number(world.data.item(lamp)!.params[Param.xp]), lamp, 0, "");
  screen.events(CONFIRM, IfEvent.Resume, 1, RS3_SKILLS.length);
  const { component, child } = await player.click(CONFIRM, LATER);
  screen.closeModals();
  return component === CONFIRM ? RS3_SKILLS[Number(skills?.get(child ?? -1) ?? -1)] : undefined;
}
