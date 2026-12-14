import type { ChanceProfile, Endpoints } from "../../rs3-mechanics/src/chance.ts";
import { firstWin } from "../../rs3-mechanics/src/chance.ts";
import { attempt, earn } from "./effects.ts";
import type { Player } from "./player.ts";
import { FULL, repeat, type Repeated } from "./repeat.ts";
import { nameOf, type Skill } from "./skills.ts";
import { room, store } from "./storage.ts";
import { chooseTool, type ToolKind } from "./toolbelt.ts";

/** Something a try can give. */
export interface Reward {
  item: number; amount?: number;
  xp: number;
  /** who has a lower level doesn't get it, and the next one is tried */
  level?: number;
  /** one is used up for each; who has none can't get it */
  bait?: number;
  /** certain when left out */
  chance?: { profile: ChanceProfile; endpoints: Endpoints };
  message?: string;
}
/** Getting things from a place with a chance per try: fishing, chopping. Mining has its own sum and uses `repeat`. */
export interface Gathering extends Pick<Repeated, "first" | "every" | "animation" | "ahead" | "sound"> {
  skill: Skill;
  /** the message is for who has none */
  tool?: { kind: ToolKind; missing: string };
  /** told to who has no bait, or no more */
  noBait?: string;
  /** tried in this order until one works: the best catch comes first */
  rewards: readonly Reward[];
  /** whether the place still gives; see `stillAt` */
  there?(): boolean;
  /** after each thing; false stops, e.g. when the tree falls */
  then?(reward: Reward): boolean | void;
}

/** Gathers until there is no more room, the place is empty, or the player does something else. Gives how many things came. */
export async function gather(player: Player, g: Gathering): Promise<number> {
  const { skill, rewards } = g, { skills } = player, least = Math.min(...rewards.map((r) => r.level ?? 1));
  if (skills.level(skill) < least) { player.message(`You need a ${nameOf(skill)} level of ${least} to do that.`); return 0; }
  if (g.tool) {
    const { tool, level } = { level: undefined, ...chooseTool(player, g.tool.kind, skill) };
    if (!tool) { player.message(level === undefined ? g.tool.missing : `You need a ${nameOf(skill)} level of ${level} to use that tool.`); return 0; }
  }
  const possible = () => rewards.filter((r) => skills.level(skill) >= (r.level ?? 1) && (r.bait === undefined || player.backpack.has(r.bait)));
  let gathered = 0;
  await repeat(player, {
    ...g,
    ready() {
      if (g.there?.() === false) return false;
      const now = possible();
      return now.length ? now.some((r) => room(player, r.item)) || FULL : g.noBait ?? false;
    },
    act() {
      const reward = firstWin(possible(), ({ chance }) => !chance || attempt(player, skill, chance.profile, chance.endpoints));
      if (!reward || !store(player, reward.item, reward.amount)) return;
      if (reward.bait !== undefined) player.backpack.remove(reward.bait);
      gathered++;
      if (reward.message) player.message(reward.message);
      earn(player, skill, reward.xp);
      return g.then?.(reward);
    },
  });
  return gathered;
}
