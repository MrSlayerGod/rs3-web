/**
 * Everything the project knows about an NPC, for who is going to write one (docs/NPC-GUIDE.md).
 *   node tools/npc.ts <name or number>      a name that several have gives a list to pick from
 */
import fs from "node:fs";
import path from "node:path";
import { decodeBasType } from "../packages/rs3-formats/src/basType.ts";
import { npcMenuOptions, type NpcType } from "../packages/rs3-formats/src/npcType.ts";
import { plainOption } from "../packages/rs3-server/src/content.ts";
import { TRADE_OPTIONS } from "../packages/rs3-server/src/content/shop.ts";
import { CURRENCIES, SHOPS } from "../packages/rs3-server/src/shops.ts";
import { namesOf, root, source } from "./ui/cache.ts";
import { at, data, examines, first, mentions, npcs, placersOf, print, questsOf, section, shownAt, spawnsOf, variableOf } from "./ui/things.ts";

const wanted = process.argv.slice(2).join(" ").trim(), all = await npcs(), names = await namesOf("npc");
const MOST = 40, MOST_GOODS = 12;
/** Numbers of the options in the order of the menu, as `game.onNpc` names them. */
const optionsOf = (type: NpcType) => npcMenuOptions(type).flatMap((option) => (option ? [option] : []));
/** A way of standing: file 32 of the configs. Those of a monster are called like its blows, its death and all else that it does. */
const WAYS_TO_STAND = { index: 2, group: 32 }, FIGHTING = /attack|block|defen[cd]|flinch|hit|death|cast|spawn|appear/, MOST_ANIMATIONS = 24;
async function animationsOf({ bas }: NpcType): Promise<string[]> {
  const set = bas === undefined ? undefined : (await source.groupFiles(WAYS_TO_STAND.index, WAYS_TO_STAND.group)).get(bas), called = await namesOf("animation");
  if (!set) return [];
  const { stand, standVariants, walk } = decodeBasType(set), ways = [stand, ...standVariants.map(({ seq }) => seq), walk].filter((id) => called.has(id));
  const stem = (called.get(ways[0]) ?? "").replace(/[^_]*$/, "");
  const alike = stem.length > 4 ? [...called].filter(([, text]) => text.startsWith(stem) && FIGHTING.test(text)) : [];
  return [`as it stands and walks: ${ways.map((id) => `${id} ${called.get(id)}`).join(", ")}`, ...alike.slice(0, MOST_ANIMATIONS).map(([id, text]) => `${id} ${text}`), ...(alike.length > MOST_ANIMATIONS ? [`and ${alike.length - MOST_ANIMATIONS} more: node tools/inspect-ui.ts find "^${stem}" animation --all`] : [])];
}

/** What it sells: the shops that it keeps under any of its numbers, or that nobody has written down which one. */
function shopsOf(type: NpcType, ids: readonly number[]): string[] {
  const kept = SHOPS.filter(({ keepers }) => ids.some((id) => keepers.includes(id))), sells = optionsOf(type).filter((option) => TRADE_OPTIONS.some((known) => plainOption(known) === plainOption(option)));
  const lines = (container: number) => { const stock = data.container(container)?.stock ?? []; return `${stock.slice(0, MOST_GOODS).map(({ id, amount }) => `${amount} ${data.item(id)?.name ?? id}`).join(", ")}${stock.length > MOST_GOODS ? ` and ${stock.length - MOST_GOODS} more` : ""}`; };
  if (!kept.length) return sells.length ? [`"${sells.join('", "')}" finds no shop in data/rs3/wiki/shops.json, and the player reads that there is nothing to sell (docs/NPC-GUIDE.md, "Shops")`] : [];
  return kept.flatMap(({ name, container, free, currency = 0, option, needs, restock, page, read, evidence }) => [
    [`${name}, container ${container}`, currency && `paid in ${CURRENCIES[currency].many}`, option && `by "${option}"`, needs?.quest && `after ${needs.quest}`, restock && `${restock.items ? "some of it" : "all of it"} comes back over ${restock.days} day${restock.days > 1 ? "s" : ""}`, page && `wiki "${page}" revision ${read}`, evidence === "guess" && "a guess that it is this one"].filter(Boolean).join(", "),
    `  sells ${lines(container)}`, ...(free === undefined ? [] : [`  gives away (container ${free}) ${lines(free)}`]),
  ]);
}

function line(id: number) {
  const type = all.get(id)!, stand = [id, ...placersOf(all, id).map(([other]) => other)].flatMap(spawnsOf);
  print(String(id).padStart(5), (type.name ?? "(no name)").padEnd(22), `[${optionsOf(type).join(", ")}]`, type.combat ? `level ${type.combat}` : "", names.get(id), stand.length ? `stands at ${first(stand.map(at), 2)}` : "", questsOf(type.other).join(", "));
}

async function describe(id: number) {
  const type = all.get(id);
  if (!type) throw new Error(`the cache has no NPC ${id}`);
  const config = data.npc(id)!, placers = placersOf(all, id), life = JSON.parse(fs.readFileSync(path.join(root, "data/rs3/wiki/npc-life-points.json"), "utf8")).lifePoints[id];
  print(`NPC ${id}`, type.name ?? "(no name)", names.get(id));
  print("  options:", optionsOf(type).map((option) => `"${option}"`).join(", ") || "none");
  print("  examine:", examines.npcs[id] ? JSON.stringify(examines.npcs[id]) : "no text of its own");
  print(`  ${config.size} by ${config.size} tiles,`, config.wanders ? "may walk about" : "stands still", type.combat ? `level ${type.combat}` : "");
  print("  chat head:", !type.headModels?.length ? "none" : data.hasOldHead(id) ? "older make" : "newer make");
  if (life) print(`  life points ${life.lp} (wiki "${life.page}")`);
  section("Quests the cache links it to (config number):", questsOf(type.other));
  if (type.morph) section(`It shows each player another NPC, by ${await variableOf(type.morph)}:`, shownAt(all, type.morph).split("; "));
  section("Other NPCs show it; they are what stands in the world:", await Promise.all(placers.slice(0, 10).map(async ([other, { morph }]) => `${other} ${names.get(other) ?? ""} by ${await variableOf(morph!)}: ${shownAt(all, morph!)}`)));
  const stand = [id, ...placers.map(([other]) => other)].flatMap(spawnsOf);
  section("Where it stands:", stand.length ? stand.map((spawn) => `${at(spawn)}${spawn.id === id ? "" : ` as ${spawn.id}`}  data/rs3/${spawn.file}${spawn.wander && config.wanders ? `  walks up to ${spawn.wander} tiles around` : ""}`).slice(0, 20) : ["in no data file; if no content file below puts it down, use game.npcSpawn"]);
  section("Its shop:", shopsOf(type, [id, ...placers.map(([other]) => other)]));
  if (optionsOf(type).includes("Attack")) section("Its animations, as the cache names them, for `game.fighter`:", await animationsOf(type));
  section("Content files with this number:", [id, ...placers.map(([other]) => other)].flatMap((other) => mentions(other).map((file) => `${file}${other === id ? "" : ` (${other})`}`)));
  section("The same name:", [...all].filter(([other, t]) => other !== id && type.name && t.name === type.name).slice(0, 20).map(([other, t]) => `${other} [${optionsOf(t).join(", ")}] ${names.get(other) ?? ""}`));
}

const named = (fits: (name: string) => boolean) => [...all].filter(([, type]) => type.name && fits(type.name.toLowerCase())).map(([id]) => id);
try {
  if (!wanted) throw new Error("usage: node tools/npc.ts <name or number>");
  const exact = named((name) => name === wanted.toLowerCase()), found = /^\d+$/.test(wanted) ? [Number(wanted)] : exact.length ? exact : named((name) => name.includes(wanted.toLowerCase()));
  if (!found.length) throw new Error(`no NPC is called ${wanted}; the cache's own names may help: node tools/inspect-ui.ts find ${wanted.split(" ")[0]} npc`);
  if (found.length === 1) await describe(found[0]);
  else {
    found.slice(0, MOST).forEach(line);
    print(`${found.length} NPCs${found.length > MOST ? `, of which the first ${MOST}` : ""}. Give a number to see all of one.`);
  }
} catch (error) { console.error((error as Error).message); process.exitCode = 1; }
