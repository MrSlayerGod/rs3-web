/** What tools/npc.ts and tools/quest.ts know about the things of the world: what they are, where they stand, what they turn into, who writes about them. */
import fs from "node:fs";
import path from "node:path";
import { decodeLocations } from "../../packages/rs3-formats/src/locations.ts";
import { decodeLocType } from "../../packages/rs3-formats/src/locType.ts";
import type { Morph } from "../../packages/rs3-formats/src/morph.ts";
import { decodeNpcType } from "../../packages/rs3-formats/src/npcType.ts";
import { examinesFrom } from "../../packages/rs3-server/src/examines.ts";
import { gameData } from "../../packages/rs3-server/src/gameData.ts";
import { SPAWN_FILES, type SpawnRow } from "../../packages/rs3-server/src/spawns.ts";
import { cacheDir, configsOf, fetchAll, LOCS, namesOf, NPCS, root, source, store } from "./cache.ts";

process.stdout.on("error", () => process.exit()); // "| head" has seen enough
export const print = (...parts: unknown[]) => console.log(parts.filter((part) => part !== "" && part !== undefined).join("  "));
/** A heading and what belongs to it; nothing at all when there is nothing. */
export function section(title: string, lines: readonly string[]) { if (lines.length) console.log(`\n${title}\n${lines.map((line) => `  ${line}`).join("\n")}`); }

export const data = gameData(cacheDir);
export const examines = examinesFrom(path.join(root, "data/rs3/wiki/examines.json"));
export const npcs = () => configsOf(NPCS, decodeNpcType), locs = () => configsOf(LOCS, decodeLocType);

/** What something that changes with a variable shows, with the values: "0, 10-11 = 11476 Xenia; above = nothing". */
export function shownAt(types: ReadonlyMap<number, { name?: string }>, { ids, otherwise }: Morph): string {
  const shown = (at: number) => (at >= 0 ? `${at} ${types.get(at)?.name ?? "(no name)"}` : "nothing"), values = new Map<string, string[]>();
  for (let from = 0, i = 1; i <= ids.length; i++) if (i === ids.length || ids[i] !== ids[from]) {
    const what = shown(ids[from] >= 0 ? ids[from] : otherwise);
    values.set(what, [...values.get(what) ?? [], from === i - 1 ? `${from}` : `${from}-${i - 1}`]);
    from = i;
  }
  return [...[...values].map(([what, at]) => `${at.join(", ")} = ${what}`), `above = ${shown(otherwise)}`].join("; ");
}
export async function variableOf({ varbit, varp }: Morph) { return varbit >= 0 ? `varbit ${varbit} ${(await namesOf("varbit")).get(varbit) ?? ""}` : `varp ${varp} ${(await namesOf("varp")).get(varp) ?? ""}`; }

/** The quests that the cache links an NPC or a loc to. */
export const questsOf = (other: Record<number, unknown>) => ((other[QUESTS] ?? []) as number[]).map((id) => { const quest = data.quests.find((q) => q.id === id); return quest ? `${quest.name} (${id})` : `${id}, not in the quest list`; });
export const QUESTS = 160;

interface Place { x: number; y: number; plane: number }
export const at = ({ x, y, plane }: Place) => `${x},${y},${plane}`;

/** Where the data files put NPCs; those that content puts down itself are in its files (`mentions`). */
const dataOf = (file: string) => JSON.parse(fs.readFileSync(path.join(root, "data/rs3", file), "utf8"));
const spawns = [
  ...SPAWN_FILES.filter((file) => fs.existsSync(path.join(root, "data/rs3", file))).flatMap((file) => (dataOf(file) as { spawns: SpawnRow[] }).spawns.map(([id, x, y, plane, wander]) => ({ id, x, y, plane, wander, file }))),
  ...(dataOf("tutorial-spawns.json") as (Place & { id: number; wander?: number })[]).map((spawn) => ({ ...spawn, file: "tutorial-spawns.json" })),
];
export const spawnsOf = (id: number) => spawns.filter((spawn) => spawn.id === id);
export const spawnsNear = ({ x, y, plane }: Place, reach: number) => spawns.filter((s) => s.plane === plane && Math.abs(s.x - x) <= reach && Math.abs(s.y - y) <= reach);
/** Which NPCs or locs show this one to some players, depending on a variable: it is them that are in the world. */
export const placersOf = <T extends { morph?: Morph }>(all: ReadonlyMap<number, T>, id: number) => [...all].filter(([other, { morph }]) => other !== id && morph && (morph.otherwise === id || morph.ids.includes(id)));

/** Where the map has these locs, in the whole world. */
export async function placesOf(ids: ReadonlySet<number>): Promise<Map<number, Place[]>> {
  const MAPS = 5, PLACEMENTS = 0, SQUARE = 64, ACROSS = 128, found = new Map<number, Place[]>();
  await fetchAll([MAPS], "maps");
  for (const [group, { childIds }] of (await store.refTable(MAPS)).groups) {
    if (!childIds.includes(PLACEMENTS)) continue;
    for (const { id, x, z, plane } of decodeLocations((await source.groupFiles(MAPS, group)).get(PLACEMENTS)!)) if (ids.has(id)) found.set(id, [...found.get(id) ?? [], { x: (group % ACROSS) * SQUARE + x, y: Math.floor(group / ACROSS) * SQUARE + z, plane }]);
  }
  return found;
}

const CONTENT = path.join(root, "packages/rs3-server/src/content");
const files = (fits: (text: string) => boolean) => (fs.readdirSync(CONTENT, { recursive: true }) as string[]).filter((file) => file.endsWith(".ts") && fits(fs.readFileSync(path.join(CONTENT, file), "utf8"))).map((file) => `content/${file.replaceAll("\\", "/")}`);
/** The files of content that have this number: who may do something with it already. Small ones are everywhere, so of those only constants count. */
export function mentions(id: number): string[] {
  const number = new RegExp(`${id < 1000 ? "\\b[A-Z_]{3,} = " : "(?<![\\w.:\"#])"}${id}(?![\\w.:"])`);
  return files((text) => number.test(text));
}
/** The file that has this quest, by the number of its config. */
export const writerOf = (quest: number): string | undefined => files((text) => [...text.matchAll(/game\.quest\((\w+)/g)].some(([, id]) => id === String(quest) || new RegExp(`\\b${id} = ${quest}\\b`).test(text)))[0];

/** The first of a list, and how many there are more. */
export const first = (all: readonly string[], most: number) => (all.length > most ? `${all.slice(0, most).join(" / ")} and ${all.length - most} more` : all.join(" / "));
