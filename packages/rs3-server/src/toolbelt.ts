import type { Rs3ItemRecord } from "../../rs3-formats/src/itemRecords.ts";
import { RS3_SKILLS } from "../../rs3-formats/src/itemStats.ts";
import { component } from "./components.ts";
import type { HeldItem } from "./content.ts";
import { definitions } from "./definitions.ts";
import type { Player } from "./player.ts";
import { nameOf, type Skill } from "./skills.ts";

/** What says that a tool is on the belt: varbits with the least number each must have. A better pickaxe counts as every lesser one. */
const BELT = new Map(definitions<{ item: number; bits: [varbit: number, least: number][] }>("mechanics/toolbelt").map(({ item, bits }) => [item, bits]));
const CLINK = 9179;
/** Script that shows a message at a slot of the backpack. */
const SHOW_AT_SLOT = 948, BACKPACK_SLOTS = component("1473:4");
/** Item params: the skill and the level it takes to work with a tool. */
const TOOL_SKILL = 770, TOOL_LEVEL = 771;

export const onToolbelt = ({ vars }: Player, tool: number) => BELT.get(tool)?.every(([varbit, least]) => vars.bit(varbit) >= least) ?? false;
/** Whether the player has a tool at hand: in the backpack, worn or on the tool belt. */
export const hasTool = (player: Player, tool: number) => player.backpack.has(tool) || player.worn.has(tool) || onToolbelt(player, tool);

/** The level a tool takes; 1 when the cache names none. */
export const toolLevel = (item: Rs3ItemRecord | undefined) => Number(item?.params[TOOL_LEVEL] ?? 1);

/**
 * Moves a tool from the backpack to the tool belt. DOCUMENTED: it takes the tool's level (wiki "Tool belt" revision
 * 37336414). DERIVED: a lesser pickaxe comes back to the backpack, as the variables hold only one and the same page says that
 * tools can be taken off the belt again since 2 December 2026.
 */
export function addToToolbelt(player: Player, { id, slot }: HeldItem): boolean {
  const { vars, backpack, world } = player, bits = BELT.get(id), item = world.data.item(id), name = item?.name ?? "tool";
  if (!bits) { player.message("That can't go on your tool belt."); return false; }
  if (onToolbelt(player, id)) { player.message(`You already have a ${name} on your tool belt.`); return false; }
  const skill = RS3_SKILLS[Number(item?.params[TOOL_SKILL] ?? -1)], level = toolLevel(item);
  if (skill !== undefined && player.skills.base(skill) < level) { player.message(`You need a ${nameOf(skill)} level of ${level} to add this to your tool belt.`); return false; }
  const [kind] = bits.at(-1)!, on = [...BELT].filter(([other, own]) => own.at(-1)![0] === kind && onToolbelt(player, other));
  const replaced = on.sort(([, a], [, b]) => b.at(-1)![1] - a.at(-1)![1])[0]?.[0];
  if (!backpack.remove(id, 1, slot)) return false;
  for (const [varbit, least] of bits) vars.setBit(varbit, Math.max(least, vars.bit(varbit)));
  if (replaced !== undefined) backpack.set(slot, { id: replaced, amount: 1 });
  const text = `You add the ${name} to your tool belt.`;
  player.message(text);
  player.sound(CLINK);
  player.screen.script(SHOW_AT_SLOT, text, BACKPACK_SLOTS, slot, 0);
  return true;
}

/** Tools that do the same work: of one item category (35 hatchets, 67 pickaxes, 4604 mattocks), or just these items. */
export type ToolKind = { category: number } | { items: readonly number[] };
const isOf = (kind: ToolKind, item: Rs3ItemRecord | undefined) => item !== undefined && ("category" in kind ? item.category === kind.category : kind.items.includes(item.id));

export type ToolChoice = { tool: Rs3ItemRecord; from: "worn" | "belt" | "backpack" } | { tool: null; /** the level the least of their tools takes, when they do have one */ level?: number };
/**
 * The tool a player works with. DOCUMENTED (wiki "Tool belt" revision 37336414): the one they hold, else the best of
 * the belt and the backpack that their level allows. `worth` says which is better; by the level it takes when left out.
 */
export function chooseTool(player: Player, kind: ToolKind, skill: Skill, worth = toolLevel): ToolChoice {
  const { data } = player.world, level = player.skills.level(skill), able = (item: Rs3ItemRecord) => toolLevel(item) <= level;
  const of = (ids: Iterable<number>) => [...ids].map((id) => data.item(id)).filter((item): item is Rs3ItemRecord => isOf(kind, item));
  const [worn] = of(player.weapon === undefined ? [] : [player.weapon]).filter(able);
  if (worn) return { tool: worn, from: "worn" };
  const belt = of([...BELT.keys()].filter((id) => onToolbelt(player, id))).map((tool) => ({ tool, from: "belt" as const }));
  const all = [...belt, ...of(player.backpack.items.map((i) => i.id)).map((tool) => ({ tool, from: "backpack" as const }))];
  const [best] = all.filter(({ tool }) => able(tool)).sort((a, b) => worth(b.tool) - worth(a.tool));
  const others = [...all.map((t) => t.tool), ...of(player.worn.items.map((i) => i.id))];
  return best ?? { tool: null, level: others.length ? Math.min(...others.map(toolLevel)) : undefined };
}
