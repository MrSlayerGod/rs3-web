import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";
import { questState } from "../../quests.ts";

/**
 * The Necromancy level at which people come to the City of Um, and the varbit that shows them: the city is nearly empty
 * at first. DOCUMENTED: the levels, which are about right (wiki "City of Um"); DERIVED: who hangs on which varbit, from the cache. Who comes by another quest or on some days isn't there yet.
 */
const ARRIVALS: [level: number, varbit: number][] = [
  [10, 53628], [12, 53667], [20, 53605], [46, 53668], [47, 53631], [50, 53624], [54, 55060], [65, 53603], [68, 53632], [77, 53633], [80, 53626], [92, 53669], [98, 53606], [101, 53635], [120, 53607],
];
/** CAPTURE_VERIFIED (R13 T2170): the shopkeepers, the bank, Icthlarin and Tavia (53636) are there from the end of Necromancy! on, at level 5. */
const QUEST = "Necromancy!", AFTER_QUEST = [53604, 53625, 53634, 53636];

/** Shows those who are there for a player by now: at the gate of the game, at a new level and, called by the quest, at its end. */
export function peopleOfUm(player: Player) {
  const { skills, vars } = player, isDone = questState(player, QUEST) === "done";
  for (const [level, varbit] of ARRIVALS) vars.setBit(varbit, Number(skills.base("necromancy") >= level));
  for (const varbit of AFTER_QUEST) vars.setBit(varbit, Number(isDone));
}

export default function cityOfUm(game: Content) {
  game.onEnter(peopleOfUm);
  game.onLevelUp((player, skill) => { if (skill === "necromancy") peopleOfUm(player); });
}
