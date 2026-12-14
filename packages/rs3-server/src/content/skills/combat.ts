import type { ComponentName } from "../../components.ts";
import type { Content } from "../../content.ts";
import { abilitiesOnBar } from "../../autoBar.ts";
import { BOOK_LISTS } from "../../combat/abilities.ts";
import { styleOf } from "../../combat/loadout.ts";
import { LEARNS, ticked } from "../../combat/rewards.ts";
import { SET_SPELL, spellNumbered } from "../../combat/spells.ts";
import { extraLifePoints, tellCombatStats } from "../../combat/stats.ts";
import { ACTION_SLOTS } from "../../panels.ts";
import type { Player } from "../../player.ts";

/** The books of abilities: their rows are numbered as the config enum of the style. */
const BOOKS: [ComponentName, number][] = [["1460:1", BOOK_LISTS.melee], ["1452:1", BOOK_LISTS.ranged], ["1219:1", BOOK_LISTS.necromancy]], MAGIC_BOOK = "1461:1";
/** Of the combat settings: the boxes that say which skills learn, by the bits of the varbit of the style (client script 6317); fighting back. */
const LEARN_BOXES = ["1503:40", "1503:44", "1503:48"] as const, FIGHT_BACK = ["1503:52", "1430:59"] as const, NO_RETALIATION = 462;
/** Varp: the experience settings and some of the combat mode's; drawn again when it comes. */
const EXPERIENCE = 627;

/** The action bar, the books of abilities and spells, and the combat settings. */
export function combatControls(game: Content) {
  const pick = (player: Player, ability: number | undefined) => { if (ability && ability > 0) player.world.combat.pick(player, ability); };
  ACTION_SLOTS.forEach((slot, i) => {
    for (const button of [`1430:${slot}`, `1430:${slot + 3}`] as const) game.onButton(button, (player) => pick(player, abilitiesOnBar(player)[i]));
  });
  const inBook = (player: Player, list: number, child: number | null) => Number(player.world.data.list(list)?.get(child ?? -1) ?? -1);
  for (const [component, list] of BOOKS) game.onButton(component, (player, { child }) => pick(player, inBook(player, list, child)));
  game.onButton(MAGIC_BOOK, (player, { child }) => {
    if (!spellNumbered(player, child ?? 0)) pick(player, inBook(player, BOOK_LISTS.magic, child)); else autoCast(player, child!);
  });

  LEARN_BOXES.forEach((box, i) => game.onButton(box, (player) => {
    const { style } = styleOf(player), { varbit, skills } = LEARNS[style], skill = i === 2 ? "defence" : skills[i];
    if (!skill || (i === 1 && skill === "defence")) return;
    const chosen = new Set(ticked(player, style));
    if (!chosen.delete(skill)) chosen.add(skill);
    if (!chosen.size) { player.message("You cannot untick all the boxes."); player.vars.resend(EXPERIENCE); return; }
    player.vars.setBit(varbit, skills.reduce((bits, s, bit) => bits | (chosen.has(s) ? 1 << bit : 0), 0));
  }));
  for (const button of FIGHT_BACK) game.onButton(button, ({ vars }) => vars.set(NO_RETALIATION, vars.get(NO_RETALIATION) === 1 ? 0 : 1));

  game.onModify((player, skill) => (skill ? [] : [{ stage: "most life points", add: extraLifePoints(player) }]));
  game.onEnter(tellCombatStats);
  game.onLevelUp(tellCombatStats);
}

/** CAPTURE_VERIFIED: the variable and the message, T924. UNRESOLVED: how a player stops it; here another spell takes its place. */
function autoCast(player: Player, number: number) {
  const spell = spellNumbered(player, number)!, { vars, skills, world } = player;
  if (skills.base("magic") < spell.level) { player.message(`You need a Magic level of ${spell.level} to cast ${spell.name}.`); return; }
  vars.setBit(SET_SPELL, number);
  tellCombatStats(player);
  player.message(`Auto-cast spell set to: ${spell.name}.`);
  world.content.emit("spell", player, number);
}
