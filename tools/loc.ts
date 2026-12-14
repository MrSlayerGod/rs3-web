/**
 * Everything the project knows about a loc: an object of the map, such as a door or a chest (docs/QUEST-GUIDE.md, part 2).
 *   node tools/loc.ts <name or number>      a name that several have gives a list to pick from
 */
import { type LocType } from "../packages/rs3-formats/src/locType.ts";
import { namesOf } from "./ui/cache.ts";
import { at, examines, first, locs, mentions, placersOf, placesOf, print, questsOf, section, shownAt, variableOf } from "./ui/things.ts";

const wanted = process.argv.slice(2).join(" ").trim(), all = await locs(), names = await namesOf("loc");
const MOST = 40, PLACES = 20;
/** As `game.onLoc` names them. */
const optionsOf = (type: LocType) => (type.options ?? []).flatMap((option) => (option ? [option] : []));

async function list(ids: readonly number[]) {
  const shown = ids.slice(0, MOST), places = await placesOf(new Set(shown));
  for (const id of shown) { const type = all.get(id)!, spots = places.get(id); print(String(id).padStart(6), (type.name ?? "(no name)").padEnd(22), `[${optionsOf(type).join(", ")}]`, names.get(id), spots ? `at ${first(spots.map(at), 2)}` : "", questsOf(type.other).join(", ")); }
  print(`${ids.length} locs${ids.length > MOST ? `, of which the first ${MOST}` : ""}. Give a number to see all of one.`);
}

async function describe(id: number) {
  const type = all.get(id);
  if (!type) throw new Error(`the cache has no loc ${id}`);
  const placers = placersOf(all, id), ids = [id, ...placers.map(([other]) => other)], places = await placesOf(new Set(ids));
  print(`loc ${id}`, type.name ?? "(no name)", names.get(id));
  print("  options:", optionsOf(type).map((option) => `"${option}"`).join(", ") || "none");
  print("  examine:", examines.locs[id] ? JSON.stringify(examines.locs[id]) : "no text of its own");
  print(`  ${type.width ?? 1} by ${type.length ?? 1} tiles`);
  section("Quests the cache links it to (config number):", questsOf(type.other));
  if (type.morph) section(`It shows each player another loc, by ${await variableOf(type.morph)}:`, shownAt(all, type.morph).split("; "));
  section("Other locs show it; they are what is on the map:", await Promise.all(placers.slice(0, 10).map(async ([other, { morph }]) => `${other} ${names.get(other) ?? ""} by ${await variableOf(morph!)}: ${shownAt(all, morph!)}`)));
  const spots = ids.flatMap((other) => (places.get(other) ?? []).map((spot) => `${at(spot)}${other === id ? "" : ` as ${other}`}`));
  section("Where the map has it (its south-west corner):", spots.length ? [...spots.slice(0, PLACES), ...(spots.length > PLACES ? [`and ${spots.length - PLACES} more`] : [])] : ["nowhere; content puts it there, e.g. the open one of a closed chest"]);
  section("Content files with this number:", ids.flatMap((other) => mentions(other).map((file) => `${file}${other === id ? "" : ` (${other})`}`)));
  section("Names that begin like its own, such as the open one of a closed one:", like(id));
}
/** The cache's name without its last word finds the others that belong to it. */
function like(id: number) {
  const stem = names.get(id)?.replace(/_[^_]*$/, "_");
  return stem?.endsWith("_") ? [...names].filter(([other, name]) => other !== id && all.has(other) && name.startsWith(stem)).slice(0, PLACES).map(([other, name]) => `${other} ${name} ${all.get(other)!.name ?? "(no name)"} [${optionsOf(all.get(other)!).join(", ")}]`) : [];
}

const named = (fits: (name: string) => boolean) => [...all].filter(([, type]) => type.name && fits(type.name.toLowerCase())).map(([id]) => id);
try {
  if (!wanted) throw new Error("usage: node tools/loc.ts <name or number>");
  const exact = named((name) => name === wanted.toLowerCase()), found = /^\d+$/.test(wanted) ? [Number(wanted)] : exact.length ? exact : named((name) => name.includes(wanted.toLowerCase()));
  if (!found.length) throw new Error(`no loc is called ${wanted}; the cache's own names may help: node tools/inspect-ui.ts find ${wanted.split(" ")[0]} loc`);
  if (found.length === 1) await describe(found[0]); else await list(found);
} catch (error) { console.error((error as Error).message); process.exitCode = 1; }
