import { earn } from "./effects.ts";
import type { Player } from "./player.ts";
import { questByKey, questMissing } from "./quests.ts";
import { QUEST, type Recipe } from "./recipes.ts";
import { FULL, repeat, type Repeated } from "./repeat.ts";
import { nameOf } from "./skills.ts";
import { fromBackpack, hasAll, held, room, store, takeAll, type Amount } from "./storage.ts";
import { hasTool } from "./toolbelt.ts";

/** What a go gives in place of the product, e.g. a burnt fish. */
export interface Outcome { item: number; amount?: number; /** points for each skill of the recipe are given; not for what went wrong */ xp: boolean; message?: string }
export interface Left extends Amount { of?: number }
export interface Making extends Pick<Repeated, "every" | "first" | "animation" | "ahead" | "sound"> {
  recipe: Recipe;
  /** how many goes; as long as the materials last when left out */
  times?: number;
  /** whether the player can still work there, e.g. the fire burns; see `stillAt` */
  there?(): boolean;
  /** asked for each go; the product when it gives nothing */
  outcome?(): Outcome | undefined;
  /** what stays of the materials of a go, e.g. the bucket the water was in; what is left `of` a material takes its slot */
  leaves?(taken: readonly Amount[]): readonly Left[];
  /** after each go, with how many there have been and the points of experience of this one; false stops */
  then?(made: number, points: number): boolean | void;
}

/** Why a player can't make something now, besides the materials; undefined when they can. */
export function refusal(player: Player, recipe: Recipe): string | undefined {
  const { skills, world } = player, level = (skill: Recipe["needs"][number]["skill"]) => (recipe.boosts ? skills.level(skill) : skills.base(skill));
  const short = recipe.needs.find((n) => level(n.skill) < n.level);
  if (short) return `You need a ${nameOf(short.skill)} level of ${short.level} to do that.`;
  const quest = recipe.unlocks.map(({ kind, id }) => (kind === QUEST ? questMissing(player, questByKey(world.data, id)!) : undefined)).find(Boolean);
  if (quest) return quest;
  if (recipe.unlocks.some(({ kind, id }) => kind !== QUEST && !world.content.unlocks.get(`${kind}:${id}`)?.(player))) return "You can't make that here yet.";
  const missing = recipe.tools.find((any) => !any.some((tool) => hasTool(player, tool)));
  return missing && `You need a ${world.data.item(missing[0])?.name ?? "tool"} to do that.`;
}

/** The materials of one go, and how many it makes of them: fewer than usual when those counted for each one run out. */
export function nextGo(player: Player, { materials, amount }: Recipe): { taken: Amount[]; made: number } | null {
  let made = amount;
  const picked = materials.map((choices) => choices.find((c) => held(player, c.item, c.stored) >= c.amount));
  for (const c of picked) {
    if (!c) return null;
    if (c.each) made = Math.min(made, Math.floor(held(player, c.item, c.stored) / c.amount));
  }
  const taken = picked.map((c) => ({ item: c!.item, amount: c!.amount * (c!.each ? made : 1), stored: c!.stored }));
  return hasAll(player, taken) ? { made, taken } : null; // two of the materials may be the same item
}

/** How often something can be made of the materials a player has, as the client counts it (script 3833, DOCUMENTED). */
export function batches(player: Player, { materials, amount }: Recipe): number {
  const of = ({ item, amount: needed, each, stored }: Recipe["materials"][number][number]) => { const some = Math.floor(held(player, item, stored) / needed); return each ? Math.ceil(some / amount) : some; };
  return Math.min(...materials.map((choices) => Math.max(...choices.map(of))));
}

/**
 * Makes something over and over. Nothing is taken before a go is done, and then all of it or nothing. What is made takes the
 * place of the first material that is used up. Gives how many goes were done.
 */
export async function produce(player: Player, m: Making): Promise<number> {
  const { recipe, times = Infinity } = m, problem = refusal(player, recipe);
  if (problem) { player.message(problem); return 0; }
  if (!nextGo(player, recipe)) { player.message("You don't have the materials to make that."); return 0; }
  let made = 0;
  await repeat(player, {
    ...m,
    ready: () => made < times && m.there?.() !== false && !refusal(player, recipe) && nextGo(player, recipe) !== null,
    act() {
      const go = nextGo(player, recipe)!, outcome = m.outcome?.() ?? { item: recipe.item, amount: go.made, xp: true, message: undefined };
      const { backpack } = player, left = (m.leaves?.(go.taken) ?? []).map((l) => ({ ...l, slot: backpack.slots.findIndex((s) => s?.id === l.of) }));
      if (!fits(player, outcome.item, outcome.amount ?? 1, go.taken, left.filter((l) => l.slot >= 0).length)) { player.message(FULL); return false; }
      const { emptied } = takeAll(player, go.taken)!, refill = left.filter((l) => l.slot >= 0 && !backpack.slots[l.slot]);
      for (const { slot, item, amount } of refill) backpack.set(slot, { id: item, amount }); // CAPTURE_VERIFIED T336
      put(player, outcome.item, outcome.amount ?? 1, emptied !== undefined && backpack.slots[emptied] ? undefined : emptied);
      for (const l of left) if (!refill.includes(l)) player.give(l.item, l.amount);
      made++;
      if (outcome.message) player.message(outcome.message);
      // UNRESOLVED: what a go that makes fewer is worth where the cache counts experience by the go; its share here
      const xp = outcome.xp ? recipe.xp.map((x) => ({ ...x, points: (x.points * go.made) / recipe.amount })) : [];
      for (const { skill, points } of xp) earn(player, skill, points);
      return m.then?.(made, xp.reduce((sum, x) => sum + x.points, 0));
    },
  });
  return made;
}

/** Whether what is made has room, counting the slots that its materials leave, but for those where an empty vessel stays. */
export function fits(player: Player, item: number, amount: number, taken: readonly Amount[], vessels = 0) {
  const { backpack } = player, freed = taken.reduce((sum, t) => { const used = fromBackpack(player, t); return sum + (backpack.stacks(t.item) ? Number(used > 0 && used === backpack.count(t.item)) : used); }, -vessels);
  return room(player, item) >= amount || (backpack.stacks(item) ? freed > 0 : backpack.free + freed >= amount);
}
function put(player: Player, item: number, amount: number, slot: number | undefined) {
  const { backpack } = player, stacks = backpack.stacks(item);
  let left = amount;
  if (slot !== undefined && !(stacks && backpack.has(item))) {
    const here = stacks ? amount : 1;
    backpack.set(slot, { id: item, amount: here });
    left -= here;
  }
  if (left) store(player, item, left);
}
