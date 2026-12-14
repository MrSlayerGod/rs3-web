import { between } from "../../../../rs3-mechanics/src/maths.ts";
import { slayerPoints, weighted } from "../../../../rs3-mechanics/src/slayer.ts";
import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import { earn } from "../../effects.ts";
import type { Npc } from "../../npc.ts";
import type { Player } from "../../player.ts";
import { questMissing } from "../../quests.ts";

/** A task a master gives: the struct of the cache that tells about it, how many, and what else it takes. One with the weight 0 is no longer given; who has it can finish it. */
interface Task { name: string; master: number; struct: number; least: number; most: number; weight: number; combat?: number; quest?: string }
const TASKS = definitions<Task>("wiki/slayer-tasks");
const XP = new Map(definitions<{ npcs: number[]; xp: number }>("wiki/slayer-creatures").flatMap(({ npcs, xp }) => npcs.map((id) => [id, xp])));

/** Params of the structs of tasks, and the one of NPCs with the same category (cache 20261212, DOCUMENTED). */
const Param = { category: 460, advice: 462, name: 463, combat: 465, slayer: 466 }, NPC_CATEGORY = 50;
const JACQUELYN = 27734;
/** Points of a whole task, by master (wiki "Slayer points" revision 37329812). */
const POINTS = new Map([[JACQUELYN, 1]]);
const GEM = 4155;

/**
 * A player's task: what is kept under these names in `player.counters`. UNRESOLVED: the varps of the game's own task
 * counter, so the interface does not show it; and the words of the messages, but for the advice, which is the cache's.
 */
const Saved = { task: "slayer task", left: "slayer left", streak: "slayer streak", points: "slayer points" } as const;
const saved = ({ counters }: Player, what: keyof typeof Saved) => counters.get(Saved[what]) ?? 0;

/** The tasks of a master that a player can get. */
export function poolOf(player: Player, master: number) {
  const { world, skills } = player;
  return TASKS.filter((task) => {
    const struct = world.data.struct(task.struct);
    return task.master === master && task.weight > 0 && struct && !(task.quest && questMissing(player, task.quest)) && skills.combatLevel >= (task.combat ?? Number(struct[Param.combat] ?? 0)) && skills.base("slayer") >= Number(struct[Param.slayer] ?? 0);
  });
}

export function slayer(game: Content) {
  for (const master of POINTS.keys()) game.onNpc(master, "Get task", (player) => {
    if (!saved(player, "left")) assign(player, master);
    tell(player);
  });
  for (const option of ["Activate", "Kills left"]) game.onItem(GEM, option, tell);
  game.onNpcDeath((player, npc, most) => { if (most) killed(player, npc); });
}

function assign(player: Player, master: number) {
  const { world, counters } = player, task = weighted(poolOf(player, master), world.random);
  if (!task) return;
  counters.set(Saved.task, task.struct);
  counters.set(Saved.left, between(task.least, task.most, world.random));
}

function tell(player: Player) {
  const left = saved(player, "left"), struct = player.world.data.struct(saved(player, "task"));
  if (!left || !struct) { player.message("You have no Slayer task."); return; }
  player.message(`Your Slayer task: ${left} ${struct[Param.name]}. ${struct[Param.advice] ?? ""}`);
}

/** Whoever gets the combat experience gets this; a creature whose Slayer experience nobody wrote down counts all the same. */
function killed(player: Player, npc: Npc) {
  const { world, counters } = player, left = saved(player, "left"), task = TASKS.find(({ struct }) => struct === saved(player, "task"));
  if (!left || !task || npc.config?.params[NPC_CATEGORY] !== world.data.struct(task.struct)?.[Param.category]) return;
  earn(player, "slayer", XP.get(npc.type) ?? 0);
  counters.set(Saved.left, left - 1);
  if (left > 1) return;
  const streak = saved(player, "streak") + 1, points = slayerPoints(POINTS.get(task.master)!, streak, false);
  counters.set(Saved.streak, streak);
  counters.set(Saved.points, saved(player, "points") + points);
  player.message(`You have finished your Slayer task. Finished in a row: ${streak}. Slayer points: ${saved(player, "points")}.`);
}
