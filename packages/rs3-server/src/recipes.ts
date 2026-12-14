import { RS3_SKILLS } from "../../rs3-formats/src/itemStats.ts";
import type { GameData } from "./gameData.ts";
import type { Skill } from "./skills.ts";

/** One of the things that will do as a material. `each`: so many for every one that is made, not for the whole go. */
export interface Choice { item: number; amount: number; each: boolean; /** stores that may give it besides the backpack, by the item that stands for them (storage.ts) */ stored?: readonly number[] }
export interface Unlock { kind: number; id: number }
/** How an item is made. */
export interface Recipe {
  /** the entry of the window; some, e.g. shafts of oak, stand for another item, which is then what is made */
  entry: number;
  item: number;
  /** how many one go makes */
  amount: number;
  needs: readonly { skill: Skill; level: number }[];
  /** what else it takes, by the game's own kind and number: 61 a quest, 62 any of many things (client script 7163), 63 and 66 a blueprint ... `game.unlock` says when a player has it */
  unlocks: readonly Unlock[];
  /** whether a boosted level will do */
  boosts: boolean;
  /** tools that are not used up; any of each group will do */
  tools: readonly (readonly number[])[];
  /** of each, one choice is used up */
  materials: readonly (readonly Choice[])[];
  /** points for one go */
  xp: readonly { skill: Skill; points: number }[];
  /** what an anvil needs to finish it; 0 for what is made at once */
  work: number;
}

/**
 * Item params, as client scripts 14717, 7105, 7106, 7113, 7120 (what an entry makes), 3833 and 14490 read them (cache 20261212, DOCUMENTED). Structs
 * list several choices with the numbers of `material`, `count` and `perGo`. Skills are numbers of the skill guide.
 */
const Param = { makes: 2989, skill: 2640, level: 2645, boosts: 3649, tool: 2650, tools: 2990, amount: 2653, improved: 3860, material: 2655, count: 2665, choices: 2675, perGo: 2686, xpSkill: 2696, xp: 2697, xpPerGo: 3037, work: 7801 };
/** The kind of need that is a finished quest, by its number in the quest list. */
export const QUEST = 61;
/** Items that stand in a list for a place things may come from: the metal bank and an ore box (client script 7109 counts them so). */
export const METAL_BANK = 47066, ORE_BOX = 47067;
/** Guides from this number on are not skills but other needs. */
const SKILLS_OF_GUIDE = 681, OTHER_NEEDS = 61, NONE = -1;
const isStore = (item: number) => item === METAL_BANK || item === ORE_BOX;
const range = (from: number, length: number) => Array.from({ length }, (_, i) => from + i);

/** The recipe the cache has for an item, or undefined when it has none. */
export function recipeOf(data: GameData, id: number): Recipe | undefined {
  const item = data.item(id);
  if (!item || !item.params[Param.skill]) return undefined;
  type Params = Record<number, number | string>;
  const number = (params: Params, param: number, otherwise: number) => Number(params[param] ?? otherwise), own = (param: number, otherwise: number) => number(item.params, param, otherwise);
  const skillOf = (guide: number) => RS3_SKILLS[Number(data.list(SKILLS_OF_GUIDE)?.get(guide))];
  const amount = Math.max(1, own(Param.amount, 1), own(Param.improved, 1));
  const choice = (params: Params, i: number): Choice => ({ item: number(params, Param.material + i, NONE), amount: number(params, Param.count + i, 0), each: number(params, Param.perGo + i, 1) === 0 });
  const listed = (params: Params) => {
    const all = range(0, 10).map((i) => choice(params, i)).filter((c) => c.item !== NONE && c.amount > 0), stored = all.map((c) => c.item).filter(isStore);
    return all.filter((c) => !isStore(c.item)).map((c) => (stored.length ? { ...c, stored } : c));
  };
  const structOf = (param: number) => { const struct = own(param, NONE); return struct === NONE ? undefined : data.struct(struct); };
  const perUnit = own(Param.xpPerGo, 1) === 0, needs = range(0, 5).map((i) => ({ guide: own(Param.skill + i, 0), level: own(Param.level + i, 1) })).filter((n) => n.guide);
  return {
    entry: id, item: own(Param.makes, id), amount,
    unlocks: needs.filter((n) => n.guide >= OTHER_NEEDS).map(({ guide, level }) => ({ kind: guide, id: level })),
    needs: needs.filter((n) => n.guide < OTHER_NEEDS).map(({ guide, level }) => ({ skill: skillOf(guide), level })),
    boosts: own(Param.boosts, 1) === 1,
    tools: range(0, 3).map((i) => { const struct = structOf(Param.tools + i); return struct ? range(Param.material, 10).map((p) => number(struct, p, NONE)).filter((t) => t !== NONE) : [own(Param.tool + i, NONE)].filter((t) => t !== NONE); }).filter((t) => t.length),
    materials: range(0, 10).map((i) => { const struct = structOf(Param.choices + i); return struct ? listed(struct) : [choice(item.params, i)].filter((c) => c.item !== NONE && c.amount > 0); }).filter((m) => m.length),
    xp: [0, 2].map((i) => ({ guide: own(Param.xpSkill + i, 0), tenths: own(Param.xp + i, 0) })).filter((x) => x.guide && x.tenths).map((x) => ({ skill: skillOf(x.guide), points: (x.tenths / 10) * (perUnit ? amount : 1) })),
    work: own(Param.work, 0),
  };
}
