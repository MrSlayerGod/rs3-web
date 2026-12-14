import type { Cs2Instruction, Cs2Script } from "../../rs3-formats/src/cs2.ts";
import type { GameData } from "./gameData.ts";
import type { Player } from "./player.ts";
import type { Skill } from "./skills.ts";

/**
 * The talents of Necromancy. Which there are, what they cost and what they unlock are rows of the cache, but what each asks for
 * stands only in the game's scripts that write it in the window, so it is read from those: the window and the server can't differ.
 */
export interface TalentTree { row: number; name: string; picture: number; tiers: readonly Tier[]; /** points that all of them cost, and more the window does not count */ most: number }
export interface Tier { row: number; asks: readonly Ask[]; talents: readonly Talent[] }
export interface Talent { row: number; name: string; cost: number; asks: readonly Ask[]; /** the ability's struct, its icon, and the varbit with the value that says one has it */ struct: number; icon: number; unlocks?: Reach }
interface Reach { varbit: number; least: number }
/** A level of the skill, a varbit that has come so far (souls, a quest), a talent, or any one of a tier. */
type Ask = { level: number } | Reach | { talent: number } | { tier: number };

/** The only tree there is, a row of table 231, and its varbits: points earned ever and spent, and the souls in the well. */
const TREE = 7599, EARNED = 53597, SPENT = 53598;
export const SOULS = 53627;
const SKILL: Skill = "necromancy";
/** Varp: how far the next point is, in tenths of experience. Config enum: how much it takes, by how many one has earned. */
const PROGRESS = 11090, NEEDED = 16977;
const Column = { tree: { name: 1, picture: 3, tiers: 6 }, tier: { talents: 1 }, talent: { name: 0, cost: 4, struct: 8 } };
const Param = { name: 2794, icon: 2802, level: 2807 };
/** What a tier and a talent ask for, and by which variable one has an ability. Called by them: whether one has a talent, how many of a tier, and "at least". */
const Script = { tier: 17482, talent: 17490, unlocked: 15411, hasTalent: 17492, countTier: 17484, atLeast: 5566 };

const trees = new WeakMap<GameData, TalentTree>();
export function talentTree(data: GameData): TalentTree {
  const known = trees.get(data);
  if (known) return known;
  const { tree, tier, talent } = Column, first = (row: number, column: number) => data.column(row, column)[0], rows = (row: number, column: number) => data.column(row, column).map(Number);
  const ofTier = casesOf(data.script(Script.tier)), ofTalent = casesOf(data.script(Script.talent)), variables = casesOf(data.script(Script.unlocked));
  const tiers = rows(TREE, tree.tiers).map((row): Tier => ({ row, asks: asksOf(ofTier.get(row)), talents: rows(row, tier.talents).map((row): Talent => {
    const struct = Number(first(row, talent.struct)), about = data.struct(struct) ?? {}, level = Number(about[Param.level] ?? 1);
    return { row, struct, name: String(first(row, talent.name) || about[Param.name]), icon: Number(about[Param.icon]), cost: Number(first(row, talent.cost)), asks: [{ level }, ...asksOf(ofTalent.get(row))], unlocks: unlockOf(variables.get(struct)) };
  }) }));
  const made = { row: TREE, name: String(first(TREE, tree.name)), picture: Number(first(TREE, tree.picture)), tiers, most: tiers.flatMap((t) => t.talents).reduce((sum, { cost }) => sum + cost, 0) };
  trees.set(data, made);
  return made;
}

const talentOf = (player: Player, row: number) => talentTree(player.world.data).tiers.flatMap((tier) => tier.talents.map((talent) => ({ tier, talent }))).find(({ talent }) => talent.row === row);
const has = ({ vars }: Player, { unlocks }: Talent) => unlocks !== undefined && vars.bit(unlocks.varbit) >= unlocks.least;
/** Whether a player has a talent, by its row in table 233 of the cache, e.g. 7607 for the first, which conjures a skeleton. */
export function hasTalent(player: Player, row: number) { const found = talentOf(player, row); return !!found && has(player, found.talent); }

function meets(player: Player, ask: Ask) {
  if ("level" in ask) return player.skills.base(SKILL) >= ask.level;
  if ("varbit" in ask) return player.vars.bit(ask.varbit) >= ask.least;
  if ("talent" in ask) return hasTalent(player, ask.talent);
  return !!talentTree(player.world.data).tiers.find((t) => t.row === ask.tier)?.talents.some((talent) => has(player, talent));
}

/** What the window shows: how far the next point is and what it takes, in tenths, and the points one can spend and has earned. */
export function pointsOf({ vars, world: { data } }: Player) {
  const earned = vars.bit(EARNED), { most } = talentTree(data);
  return { progress: vars.get(PROGRESS), needed: data.listed(NEEDED, earned) ?? -1, available: Math.max(0, Math.min(most, earned) - vars.bit(SPENT)), earned, most };
}

/** Spends points on a talent. False, and nothing happens, for one that is not there, that they have, or that asks for something they lack. */
export function unlockTalent(player: Player, row: number): boolean {
  const { vars } = player, { tier, talent } = talentOf(player, row) ?? {};
  if (!tier || !talent?.unlocks || has(player, talent) || talent.cost > pointsOf(player).available || ![...tier.asks, ...talent.asks].every((ask) => meets(player, ask))) return false;
  vars.setBit(SPENT, vars.bit(SPENT) + talent.cost);
  vars.setBit(talent.unlocks.varbit, talent.unlocks.least);
  return true;
}

/**
 * Counts experience of fights, in tenths, towards the next point; returns whether one was earned. What was over is gone then and the
 * next begins at 0, so it is never more than one at a time. DOCUMENTED: wiki "Talents"; the recording has it to the tenth (T1942).
 */
export function countXp(player: Player, tenths: number): boolean {
  const { vars } = player, { progress, needed, earned } = pointsOf(player), now = progress + Math.max(0, Math.floor(tenths));
  if (needed <= 0) return false; // the list ends long after the last point that can be spent
  vars.set(PROGRESS, now < needed ? now : 0);
  if (now < needed) return false;
  vars.setBit(EARNED, earned + 1);
  return true;
}

// --- reading the scripts

/** What a script does for each value that it switches by. */
function casesOf(script?: Cs2Script): Map<number, readonly Cs2Instruction[]> {
  const found = new Map<number, readonly Cs2Instruction[]>();
  for (const { index, operand } of script?.instructions ?? []) {
    if (operand.kind !== "switch") continue;
    const cases = script!.switches[operand.table], starts = [...new Set(cases.map((c) => c.offset))].sort((a, b) => a - b);
    for (const { value, offset } of cases) found.set(value, script!.instructions.slice(index + 1 + offset, index + 1 + (starts[starts.indexOf(offset) + 1] ?? Infinity)));
  }
  return found;
}
const GOSUB = "gosub_with_params";
const numberIn = (i?: Cs2Instruction) => (i?.operand.kind === "int" && i.name !== GOSUB ? i.operand.value : undefined);
const calls = (i: Cs2Instruction | undefined, script: number) => i?.name === GOSUB && i.operand.kind === "int" && i.operand.value === script;

/** The checks among the lines that write them: "less than" after a level or a varbit, and the calls about other talents. */
function asksOf(lines: readonly Cs2Instruction[] = []): Ask[] {
  return lines.flatMap((line, i): Ask[] => {
    const before = lines[i - 1], least = numberIn(before);
    if (line.name === "branch_less_than" && least !== undefined) {
      const what = lines[i - 2];
      if (what?.operand.kind === "varbit") return [{ varbit: what.operand.id, least }];
      return what?.name === "stat_base" ? [{ level: least }] : [];
    }
    if (calls(line, Script.hasTalent)) return [{ talent: least! }];
    return calls(line, Script.countTier) ? [{ tier: numberIn(lines[i - 2])! }] : [];
  });
}
/** Most talents have a varbit of their own; those that replace one another share one, which says which. */
function unlockOf(lines?: readonly Cs2Instruction[]): Reach | undefined {
  const variable = lines?.[0].operand;
  return variable?.kind !== "varbit" ? undefined : { varbit: variable.id, least: calls(lines![3], Script.atLeast) ? numberIn(lines![1])! : 1 };
}
