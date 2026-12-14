/**
 * Everything the cache has about a quest, for who is going to write it (docs/QUEST-GUIDE.md).
 *   node tools/quest.ts <name or config number>
 *   node tools/quest.ts list [free] [easy]      all quests, those of free players, those that ask for nothing but talk and errands
 */
import type { Morph } from "../packages/rs3-formats/src/morph.ts";
import { RS3_SKILLS } from "../packages/rs3-formats/src/itemStats.ts";
import type { ListedQuest } from "../packages/rs3-server/src/gameData.ts";
import { Quest, rewardsOf } from "../packages/rs3-server/src/quests.ts";
import { nameOf } from "../packages/rs3-server/src/skills.ts";
import { namesOf, varbits } from "./ui/cache.ts";
import { at, data, first, locs, npcs, placersOf, placesOf, print, QUESTS, section, shownAt, spawnsOf, variableOf, writerOf } from "./ui/things.ts";

/** Params of a quest's config, and enums with the words for their values (cache 20261212). The server has the rest (quests.ts). */
const Param = { about: 5968, start: 7814, bring: 7815, fight: 7816, length: 7855, age: 7831, voiced: 7833, special: 7862, combat: 7859, kudos: 7860, morytania: 7861, hidden: 7838, mini: 7889, other: 7823 } as const;
const BRING = [...Array.from({ length: 10 }, (_, i) => 887 + i), 898, 948], BRING_AMOUNTS = [949, 950, 951, 952, 1212, 1270, 1330, 1360, 1361, 1362, 1363, 3291];
const Words = { difficulty: 2251, length: 13354, age: 13275 } as const;

const word = (list: number, key: unknown) => String(data.list(list)?.get(Number(key)) ?? "");
const plain = (text: unknown) => String(text ?? "").replace(/<br>/g, "\n  ").replace(/<[^>]*>/g, "");
const kindOf = ({ params }: ListedQuest) => (params[Param.mini] === 1 ? "miniquest" : params[Param.mini] === 2 ? "saga" : "quest");

/** What keeps a quest from being written with the engine as it is, in its own words; `reward` is what the cache has only in words. */
function engineOf(quest: ListedQuest): { wrong?: string; reward: string[] } {
  const check = new Quest(quest.id, { journal: () => [], picture: -1, reward() {} });
  try { check.check(data, new Map()); } catch (error) { return { wrong: (error as Error).message, reward: [] }; }
  return { wrong: quest.params[Param.special] ? `it asks for something that is not decoded (param ${Param.special} = ${quest.params[Param.special]}, client script 7087), so nobody could start it` : undefined, reward: [...rewardsOf(data, quest).rest, ...String(quest.params[Param.other] ?? "").split("<br>").filter(Boolean)] };
}
const needsOf = ({ questsNeeded, statsNeeded, pointsNeeded, params }: ListedQuest) => [
  ...questsNeeded.map((id) => data.quests.find((q) => q.id === id)?.name ?? `quest ${id}, not in the list`),
  ...statsNeeded.map(({ skill, level }) => `${nameOf(RS3_SKILLS[skill])} ${level}`), ...(pointsNeeded ? [`${pointsNeeded} quest points`] : []),
  ...(params[Param.combat] ? [`combat level ${params[Param.combat]}`] : []), ...(params[Param.kudos] ? [`${params[Param.kudos]} kudos`] : []), ...(params[Param.morytania] ? ["to be let into Morytania"] : []), ...(params[Param.special] ? [`special requirement ${params[Param.special]}`] : []),
];

function list(free: boolean, easy: boolean) {
  const shown = data.quests.filter((q) => (!free || !q.members) && (!easy || (!needsOf(q).length && !engineOf(q).wrong && !q.params[Param.fight]))).filter((q) => q.params[Param.hidden] !== 1).sort((a, b) => a.sortName.localeCompare(b.sortName) || a.name.localeCompare(b.name));
  for (const q of shown) {
    const { wrong } = engineOf(q), file = writerOf(q.id);
    print(String(q.id).padStart(4), q.name.padEnd(34), kindOf(q).padEnd(9), word(Words.difficulty, q.difficulty).padEnd(12), q.starts[0] ? at(q.starts[0]).padEnd(12) : "no place".padEnd(12), file ? `WRITTEN ${file}` : "", wrong ? "NOT POSSIBLE YET" : "", needsOf(q).length ? `needs ${needsOf(q).join(", ")}` : "", q.params[Param.fight] ? `fight: ${plain(q.params[Param.fight])}` : "");
  }
  print(`${shown.length} quests; the first number is the config's, which game.quest takes`);
}

async function describe(quest: ListedQuest) {
  const { id, key, name, progress, params } = quest, inner = (await namesOf("quest")).get(id) ?? "", file = writerOf(id), { wrong, reward } = engineOf(quest);
  print(name, `config ${id}`, `number in the list ${key}`, inner, kindOf(quest), quest.members ? "members" : "free");
  print(" ", file ? `WRITTEN: ${file}` : wrong ? `NOT POSSIBLE YET: ${wrong}` : "not written yet; the engine can do it");
  print(" ", ["difficulty", word(Words.difficulty, quest.difficulty)].join(" "), `length ${word(Words.length, params[Param.length])}`, word(Words.age, params[Param.age]), params[Param.voiced] ? "voice acted" : "");
  section("What it is about (the game's words: to read, not to copy):", [plain(params[Param.about])]);
  section("Start:", [...quest.starts.map(at), plain(params[Param.start])].filter(Boolean));
  section("Needs:", needsOf(quest));
  section("Items to bring:", [...BRING.flatMap((param, i) => (param in params ? [`${params[BRING_AMOUNTS[i]] ?? 1} x ${data.item(Number(params[param]))?.name} (${params[param]})`] : [])), plain(params[Param.bring])].filter(Boolean));
  section("Fights:", params[Param.fight] ? [plain(params[Param.fight])] : []);
  const { lines, items } = rewardsOf(data, quest);
  section("Rewards:", [...lines.map(plain), ...(items.length ? [`(the items are ${items.map((item) => item.id).join(", ")})`] : []), ...(reward.length ? [`Only words, so the file has to see to it: ${reward.map(plain).join("; ")}`] : [])]);

  const bits = await varbits(), [varpNames, varbitNames] = [await namesOf("varp"), await namesOf("varbit")];
  const varpOf = (p: { kind: string; id: number }) => (p.kind === "varp" ? p.id : bits.get(p.id)?.parent ?? -1);
  section("Progress:", progress.map((p) => `${p.kind} ${p.id} ${(p.kind === "varp" ? varpNames : varbitNames).get(p.id) ?? ""}: below ${p.started} not begun, ${p.started} begun, ${p.done} done${p.kind === "varbit" ? ` (of varp ${varpOf(p)})` : ""}`));
  // its other variables: in the same varp, or with a name that begins like the quest's or its variable's
  const stems = [inner, ...progress.map((p) => (varpNames.get(varpOf(p)) ?? "").split("_")[0])].filter((stem) => stem.length > 4), like = (text = "") => stems.some((stem) => text.startsWith(stem));
  const others = [...bits].filter(([bit, { domain, parent }]) => domain === 0 && !progress.some((p) => p.kind === "varbit" && p.id === bit) && (progress.some((p) => varpOf(p) === parent) || like(varbitNames.get(bit)) || like(varpNames.get(parent))));
  section("Its other variables, by name and place:", others.slice(0, 60).map(([bit, { parent, from, to }]) => `varbit ${bit} ${varbitNames.get(bit) ?? ""}  bits ${from} to ${to} of varp ${parent} ${varpNames.get(parent) ?? ""}`));

  const own = new Set([...progress.filter((p) => p.kind === "varbit").map((p) => p.id), ...others.map(([bit]) => bit)]), varps = new Set(progress.filter((p) => p.kind === "varp").map((p) => p.id)), has = (morph?: Morph): morph is Morph => !!morph && (own.has(morph.varbit) || varps.has(morph.varp));
  const people = await npcs(), things = await locs(), npcNames = await namesOf("npc"), locNames = await namesOf("loc");
  const stand = (npc: number) => { const spots = [npc, ...placersOf(people, npc).map(([other]) => other)].flatMap(spawnsOf); return spots.length ? `stands at ${first(spots.map(at), 3)}` : "stands nowhere in our data"; };
  section("NPCs that change with these variables:", await Promise.all([...people].filter(([, t]) => has(t.morph)).map(async ([npc, { morph }]) => `${npc} ${npcNames.get(npc) ?? ""}  by ${await variableOf(morph!)}: ${shownAt(people, morph!)}; ${stand(npc)}`)));
  section("NPCs that the cache links to the quest:", [...people].filter(([, t]) => (t.other[QUESTS] as number[] | undefined)?.includes(id)).map(([npc, { name: called, combat }]) => `${npc} ${called ?? ""} ${npcNames.get(npc) ?? ""}${combat ? `  level ${combat}` : ""}; ${stand(npc)}`));
  const changing = [...things].filter(([, t]) => has(t.morph)), linked = [...things].filter(([loc, t]) => (t.other[QUESTS] as number[] | undefined)?.includes(id) && !changing.some(([other]) => other === loc)), places = await placesOf(new Set([...changing, ...linked].map(([loc]) => loc)));
  const lies = (loc: number) => { const spots = places.get(loc); return spots ? `at ${first(spots.map(at), 3)}` : "nowhere on the map"; };
  section("Locs that change with them:", await Promise.all(changing.map(async ([loc, { morph }]) => `${loc} ${locNames.get(loc) ?? ""}  by ${await variableOf(morph!)}: ${shownAt(things, morph!)}; ${lies(loc)}`)));
  section("Locs that the cache links to the quest:", linked.slice(0, 40).map(([loc, { name: called }]) => `${loc} ${called ?? ""} ${locNames.get(loc) ?? ""}; ${lies(loc)}`));
  const itemNames = await namesOf("item");
  section("Items with a name like the quest's:", [...itemNames].filter(([, text]) => like(text)).slice(0, 30).map(([item, text]) => `${item} ${text}`));
  const after = data.quests.filter((q) => q.questsNeeded.includes(id));
  section("Quests that ask for it:", after.length ? [after.map((q) => q.name).join(", ")] : []);
  section("Next:", [`node tools/wiki-page.ts "${name}" "${name}/Quick guide"`, "docs/QUEST-GUIDE.md, part 2"]);
}

const args = process.argv.slice(2), wanted = args.join(" ").trim().toLowerCase();
try {
  if (!wanted) throw new Error("usage: node tools/quest.ts <name or config number>, or: list [free] [easy]");
  if (args[0] === "list") list(args.includes("free"), args.includes("easy"));
  else {
    const exact = data.quests.filter((q) => String(q.id) === wanted || q.name.toLowerCase() === wanted), found = exact.length ? exact : data.quests.filter((q) => q.name.toLowerCase().includes(wanted));
    if (!found.length) throw new Error(`the quest list has no "${wanted}"${/^\d+$/.test(wanted) ? ": either no quest has this config number, or it is an old double of one in the list. Try the name" : ""}`);
    if (found.length === 1) await describe(found[0]);
    else for (const q of found) print(q.id, q.name);
  }
} catch (error) { console.error((error as Error).message); process.exitCode = 1; }
