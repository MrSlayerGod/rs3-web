import { FINE_ENDPOINTS } from "../../../../rs3-mechanics/src/chance.ts";
import { CHOP_TICKS, choppingEndpoints, FELL_OUTCOMES } from "../../../../rs3-mechanics/src/woodcutting.ts";
import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Rs3ItemRecord } from "../../../../rs3-formats/src/itemRecords.ts";
import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import { gather } from "../../gathering.ts";
import { optionsOf } from "../../ground.ts";
import type { Player } from "../../player.ts";
import { stillAt } from "../../repeat.ts";
import { chooseTool } from "../../toolbelt.ts";

/** A kind of tree: `ratio` times the chance at level 1 is the one at 99, `fell` of 256 logs are the last one, and it is gone for `respawn` ticks. */
export interface Kind { kind: string; log: number; level: number; xp: number; chance: number; ratio: number; fell: number; respawn: [from: number, to: number] }
export const KINDS = new Map(definitions<Kind>("wiki/trees").map((kind) => [kind.kind, kind]));
/** A tree of the map; `canopy`: how many tiles south-west its crown is, on the plane above. */
export interface Tree { id: number; kind: string; stump: number; canopy?: number }
export const TREES = new Map(definitions<Tree>("mechanics/tree-locs").map((tree) => [tree.id, tree]));

export const HATCHETS = { category: 35 };
/** Item params of hatchets (cache 20261212; the game calls the second woodcutting_anim_default). */
const Param = { power: 485, animation: 8822 };
const NO_HATCHET = "You need a hatchet to chop down this tree.";
/** CAPTURE_VERIFIED T244: the sound of a tree that falls. */
const FALLS = { sound: 2871, volume: 180, range: 5 };
const CROWN_SHAPES = [10, 11];

const power = (hatchet: Rs3ItemRecord | undefined) => Number(hatchet?.params[Param.power] ?? 0);

/** Takes a tree away for some ticks: its stump stands there, and its crown is gone too. */
export function fell(player: Player, loc: PlacedLoc, { stump, canopy }: Omit<Tree, "id" | "kind">, ticks: number) {
  const { locs, ground } = player.world;
  player.sound(FALLS.sound, { volume: FALLS.volume, at: { x: loc.x, y: loc.y, plane: loc.plane, range: FALLS.range } });
  if (!locs.has(loc)) return; // someone else was first
  const crown = canopy === undefined ? undefined : ground.map.near(loc.x - canopy, loc.y - canopy, loc.plane + 1, 0).find((l) => CROWN_SHAPES.includes(l.type) && !optionsOf(ground.config(l.id)).some(Boolean));
  locs.replace(loc, stump, ticks);
  if (crown) locs.replace(crown, null, ticks);
}

/** Chops until the tree falls. `differs` is for a place with rules of its own, such as the tutorial. */
export async function chop(player: Player, loc: PlacedLoc, tree: Omit<Tree, "id">, differs: { log?: number; certain?: boolean; gone?: number; every?: number } = {}) {
  const { random } = player.world, { log, level, xp, chance, ratio, fell: last, respawn: [from, to] } = KINDS.get(tree.kind)!;
  const { tool } = chooseTool(player, HATCHETS, "woodcutting", power), { certain, gone, every = CHOP_TICKS } = differs;
  return gather(player, {
    skill: "woodcutting", tool: { kind: HATCHETS, missing: NO_HATCHET }, every, animation: tool ? Number(tool.params[Param.animation]) : undefined,
    rewards: [{ item: differs.log ?? log, level, xp, ...(certain || !tool ? {} : { chance: { profile: FINE_ENDPOINTS, endpoints: choppingEndpoints(chance, power(tool), ratio) } }) }],
    there: () => certain || stillAt(player, loc), // a certain log comes also when someone else has felled it meanwhile
    then() {
      if (!certain && Math.floor(random() * FELL_OUTCOMES) >= last) return;
      fell(player, loc, tree, gone ?? from + Math.floor(random() * (to - from + 1)));
      return false;
    },
  });
}

/** Chopping the trees of the world. */
export function woodcutting(game: Content) {
  game.onStart(({ ground }) => ground.loadConfigs?.([...TREES.values()].flatMap(({ id, stump }) => [id, stump])));
  for (const option of ["Chop down", "Chop", "Cut down"]) game.onLoc([...TREES.keys()], option, async (player, loc) => { await chop(player, loc, TREES.get(loc.id)!); });
}
