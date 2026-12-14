import { HIGH_RESOLUTION } from "../../../../rs3-mechanics/src/chance.ts";
import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import type { GameData } from "../../gameData.ts";
import { gather, type Reward } from "../../gathering.ts";
import type { Npc } from "../../npc.ts";
import type { Player } from "../../player.ts";
import type { ToolKind } from "../../toolbelt.ts";
import { movingSpots } from "./fishingPlaces.ts";

/** `ticks` from one try to the next. */
interface Fish { item: number; xp: number; low: number; high: number; ticks: number }
const FISH = new Map(definitions<Fish>("wiki/fish").map((fish) => [fish.item, fish]));
/** What can be done at a kind of spot; what it gives is in a struct of the cache. */
export interface Spot { name: string; struct: number; option: string; npcs: number[]; tools?: number[]; category?: number; /** where the struct has none */ animation?: number }
export const SPOTS = definitions<Spot>("mechanics/fishing-spots");

/** Struct params: the animation, and the level, item and bait of the first of up to three fish; the next ones are 7 further. */
const Param = { animation: 1998, level: 2001, fish: 2003, bait: 2004 }, MOST_FISH = 3, PER_FISH = 7;

/**
 * What a spot gives, in the order the cache lists it, which is the order of trying: the wiki's table has the same (Fishing,
 * revision 37299589). UNRESOLVED: whether the first try comes after a whole interval, as here.
 */
export function catchOf(data: GameData, { struct, animation }: Spot): { rewards: Reward[]; every: number; animation?: number } {
  const params = data.struct(struct) ?? {}, number = (param: number) => Number(params[param] ?? -1);
  const fish = Array.from({ length: MOST_FISH }, (_, i) => i * PER_FISH).filter((i) => number(Param.fish + i) > 0).map((i) => {
    const item = number(Param.fish + i), bait = number(Param.bait + i), known = FISH.get(item);
    if (!known) throw new Error(`no chance is known for fish ${item}`);
    const { xp, ticks, low, high } = known;
    return { ticks, reward: { item, xp, level: number(Param.level + i), ...(bait > 0 ? { bait } : {}), chance: { profile: HIGH_RESOLUTION, endpoints: { low, high } } } };
  });
  return { rewards: fish.map((f) => f.reward), every: fish[0].ticks, animation: animation ?? number(Param.animation) };
}

/** Whether the spot is still where the player fishes, and they beside it. */
export const spotStays = (player: Player, npc: Npc) => {
  const { x, y, plane } = npc;
  return () => !npc.hidden && npc.x === x && npc.y === y && player.plane === plane && player.near(npc, 1);
};

/** Fishing at the spots of the world. */
export function fishing(game: Content) {
  for (const spot of SPOTS) game.onNpc(spot.npcs, spot.option, async (player, npc) => {
    const { data } = player.world, { rewards, ...how } = catchOf(data, spot), [{ bait }] = rewards;
    const kind: ToolKind = spot.tools ? { items: spot.tools } : { category: spot.category! }, nameOf = (item: number) => (data.item(item)?.name ?? "").toLowerCase();
    // UNRESOLVED: the words for who has no tool or bait
    await gather(player, {
      skill: "fishing", ...how, rewards, there: spotStays(player, npc),
      tool: { kind, missing: `You need a ${spot.tools ? nameOf(spot.tools[0]) : "harpoon"} to fish here.` },
      noBait: bait === undefined ? undefined : `You don't have any ${nameOf(bait)}${nameOf(bait) === "feather" ? "s" : ""} left.`,
    });
  });
  movingSpots(game);
}
