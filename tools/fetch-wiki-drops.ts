/** Current wiki definitions, CC BY-NC-SA 3.0; ValthyronRS3/952 supplies only N identity leads.
 * node tools/fetch-wiki-drops.ts [--offline] ; raw responses are kept in our scratch directory.
 * Needs a clone of https://github.com/ValthyronRS3/952 in .local/research/valthyron-952, which is not in the repository.
 * Unknown conditions and probabilities remain visible and are refused, never renormalised.
 */
import fs from "node:fs";
import { configsOf, NPCS } from "./ui/cache.ts";
import { decodeNpcType } from "../packages/rs3-formats/src/npcType.ts";
import { decodeItemType } from "../packages/rs3-formats/src/itemType.ts";
import type { DropRow } from "../packages/rs3-mechanics/src/drops.ts";

const pages = ["Cow", "Chicken", "Goblin", "Goblin (Lumbridge)", "Giant rat", "Spider", "Giant spider", "Swamp frog", "Man", "Guard (Falador)", "Guard (Varrock)", "Guard (Edgeville)", "Imp", "Skeleton", "Zombie", "White wolf", "Grizzly bear", "Black bear", "Dark wizard", "Hill giant", "Template:BeginnerWeaponsDropLines"];
const scratch = ".local/scratch/9112/wiki.json";
type Raw = Record<string, any>;
interface Page { page: string; revision: number; text: string; rows: Raw[]; fetched?: string }
let fetched: Page[];
if (process.argv.includes("--offline")) fetched = JSON.parse(fs.readFileSync(scratch, "utf8"));
else {
  fetched = [];
  const api = async (params: Record<string, string>) => {
    const r = await fetch("https://runescape.wiki/api.php?" + new URLSearchParams({ format: "json", formatversion: "2", ...params }), { headers: { "user-agent": "rs3-web-local-preservation" } });
    if (!r.ok) throw Error(`wiki ${r.status}`);
    const answer = await r.json() as any; if (answer.error) throw Error(JSON.stringify(answer.error)); return answer;
  };
  for (const page of pages) {
    const q = await api({ action: "query", prop: "revisions", rvprop: "ids|content", rvslots: "main", titles: page });
    const revision = q.query.pages[0].revisions[0];
    const b = await api({ action: "bucket", query: `bucket('dropsline').select('page_name','drop_json').where('page_name','${page}').limit(500).run()` });
    if (b.bucket.length >= 500) throw Error(`${page}: paginate before using`);
    fetched.push({ page, revision: revision.revid, text: revision.slots.main.content, rows: b.bucket.map((r: any) => JSON.parse(r.drop_json)), fetched: new Date().toISOString().slice(0, 10) });
  }
  fs.mkdirSync(".local/scratch/9112", { recursive: true }); fs.writeFileSync(scratch, JSON.stringify(fetched, null, 2));
}
const npcs = await configsOf(NPCS, decodeNpcType), items = await configsOf({ index: 19, files: 256 }, decodeItemType);
const identityFile = ".local/scratch/9112/items.json";
let identities: Record<string, { item_id?: number[] }[]>;
if (process.argv.includes("--offline")) identities = JSON.parse(fs.readFileSync(identityFile, "utf8"));
else {
  identities = {};
  const names = [...new Set(fetched.flatMap((p) => p.rows.map((r) => r["Dropped item"] ?? r["Dropped item from RDT"])).filter(Boolean))];
  for (const name of names) {
    const query = `bucket('infobox_item').select('page_name','item_name','item_id').where('page_name','${name.replaceAll("'", "\\'")}').run()`;
    const r = await fetch("https://runescape.wiki/api.php?" + new URLSearchParams({ action: "bucket", format: "json", query }));
    if (!r.ok) throw Error(`item ${name}: ${r.status}`);
    identities[name] = (await r.json() as any).bucket;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  fs.writeFileSync(identityFile, JSON.stringify(identities, null, 2));
}
const itemByName = new Map<string, number>();
for (const [name, rows] of Object.entries(identities)) {
  const ids = rows.flatMap((r) => r.item_id ?? []).filter((id) => items.get(id)?.name?.toLowerCase() === name.toLowerCase() && items.get(id)?.certTemplate === undefined);
  if (ids.length) itemByName.set(name.toLowerCase(), Math.min(...ids));
}
const leads = fs.readFileSync(".local/research/valthyron-952/Valthyron952/resources/native950/drops-950.tsv", "utf8").split(/\r?\n/).filter((l) => l.startsWith("N\t")).map((l) => l.split("\t"));
const definitions: Record<string, { revision: number; url: string; rows: (DropRow & { from: string; levels: number[]; notes: string[]; rarity: string })[] }> = {};
for (const p of fetched.filter((p) => pages.includes(p.page))) {
  const sections: { name: string; section: string; line: string }[] = []; let section = "";
  for (const line of p.text.split("\n")) {
    if (/^=/.test(line)) section = line.replace(/=/g, "").trim();
    const name = line.match(/\{\{DropsLine\|name=([^|}]+)/)?.[1]; if (name) sections.push({ name, section, line });
  }
  const rows = p.rows.filter((r) => r["Drop type"]?.includes("combat")).map((r) => {
    const name = (r["Dropped item"] ?? r["Dropped item from RDT"]) as string;
    const named = sections.filter((s) => s.name === name), quantity = String(r["Drop Quantity"]).replaceAll("–", "-");
    const exact = named.filter((s) => s.line.includes(`quantity=${quantity}|`) && s.line.includes(`rarity=${r.Rarity}|`));
    const match = exact.length ? exact : named, tertiary = match.length && match.every((s) => /tertiary/i.test(s.section));
    const notes = [...r["Rarity Notes"] ?? [], ...r["Quantity Notes"] ?? [], ...r["Name NotesP"] ?? []].map((n) => n.content ?? String(n));
    const rarity = String(r.Rarity), fraction = rarity.replaceAll(",", "").match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
    let chance = rarity === "Always" ? 1 : fraction ? Number(fraction[1]) / Number(fraction[2]) : undefined;
    // Imp's page rounds nested denominators for display; use its stated 30/128 and 60/128 eight-way tables.
    if (p.page === "Imp" && match.some((s) => s.section === "Wizard")) chance = 30 / 128 / 8;
    if (p.page === "Imp" && match.some((s) => s.section === "Junk")) chance = 60 / 128 / 8;
    const beginner = name === "Chargebow" || name === "Staff of air" && notes.some((n) => /total level/.test(n));
    const freeOnly = match.length && match.every((s) => /F2POnly|members=np/.test(s.line));
    const condition = freeOnly ? "free players only (members world here)" : !beginner && notes.some((n) => /only|during|wearing|equipped|after |prior |not dropped|if |when |requires/i.test(n) && !/replaced.*free.to.play|only in members/i.test(n)) ? notes.join(" ") : undefined;
    const item = itemByName.get(name.toLowerCase());
    let unresolved = chance === undefined ? "UNRESOLVED: wiki chance" : item === undefined && name !== "Nothing" ? "UNRESOLVED: cache item identity" : undefined;
    if (r["Dropped item from RDT"]) unresolved = "UNRESOLVED: rare table routing and luck conditions";
    if (/noted|,/.test(String(r["Drop Quantity"]))) unresolved = "UNRESOLVED: noted or discrete quantity";
    if (r.Approx) unresolved = "UNRESOLVED: wiki approximate chance";
    if (p.page === "Zombie" && /^Grimy /.test(name)) unresolved = "UNRESOLVED: expanded herb rows do not identify their level variant";
    if (p.page === "Hill giant" && name === "Iron kiteshield") chance = 5 / 128; // page explicitly gives members' odds
    const table = beginner ? `beginner:${name}` : rarity === "Always" ? "always" : / charm$/.test(name) ? "charms" : /^Spirit (sapphire|emerald|ruby|diamond|dragonstone|onyx)$/.test(name) ? "spirit gems" : tertiary || name === "Mimic kill token" ? `extra:${name}` : "main";
    return { item, name, least: Number(r["Quantity Low"] ?? 1), most: Number(r["Quantity High"] ?? 1), chance, table, condition, unresolved, beginner: !!beginner || undefined, from: r["Dropped from"], levels: r["Drop level"]?.[0] ?? [], notes, rarity,
      alternativeRarities: r["Alt Rarities"], quantity: r["Drop Quantity"], nameNotes: r["Name Notes"] };
  });
  definitions[p.page] = { revision: p.revision, url: `https://runescape.wiki/w/${encodeURIComponent(p.page)}?oldid=${p.revision}`, rows };
}
const mappings: Record<number, { page: string; name: string; level: number; rows: number[]; unresolved?: string }> = {};
for (const [, idText, , , version, cacheName] of leads) {
  const id = Number(idText), page = version.split("#")[0], npc = npcs.get(id), def = definitions[page];
  if (!npc || !def || npc.name !== cacheName) continue;
  const indices = def.rows.flatMap((r, i) => !r.levels.length || r.levels.includes(npc.combat ?? -1) ? [i] : []);
  mappings[id] = { page, name: npc.name!, level: npc.combat ?? 0, rows: indices };
}
// Current ids absent from the older identity leads: verify against the page's infobox and our cache.
for (const p of fetched) {
  if (!definitions[p.page]) continue;
  for (const match of p.text.matchAll(/^\|id\d*\s*=([^\n]+)/gm)) for (const idText of match[1].split(",")) {
    const id = Number(idText.trim()), npc = npcs.get(id);
    if (!npc || mappings[id] || npc.name?.toLowerCase() !== p.page.toLowerCase()) continue;
    mappings[id] = { page: p.page, name: npc.name, level: npc.combat ?? 0, rows: definitions[p.page].rows.flatMap((r, i) => !r.levels.length || r.levels.includes(npc.combat ?? -1) ? [i] : []) };
  }
}
// Replacements in build 952 are absent from the older N leads and the wiki's old id list.
// Their cache name and level identify the documented young (9) and bearded (11) variants.
for (const id of [33006, 33007, 33008, 33009]) {
  const npc = npcs.get(id)!;
  if (npc.name !== "Dark wizard") throw Error(`changed replacement identity ${id}`);
  const rows = definitions["Dark wizard"].rows;
  mappings[id] = { page: "Dark wizard", name: npc.name, level: npc.combat!, rows: rows.flatMap((r, i) => !r.from.includes("#") || id === 33006 && r.from.endsWith("#Young") || id === 33007 && r.from.endsWith("#Bearded") ? [i] : []),
    unresolved: id >= 33008 ? "UNRESOLVED: new wizard variant; only page-wide drops used" : "DERIVED: replacement cache name and level match wiki variant" };
}
for (const mapping of Object.values(mappings)) {
  if (mapping.page === "Goblin") {
    const id = Number(Object.keys(mappings).find((id) => mappings[Number(id)] === mapping));
    const variant = [4262, 4272, 4273, 4274, 4275, 4276, 13095].includes(id) ? "Table 2" : "Table 1";
    mapping.rows = mapping.rows.filter((i) => !definitions.Goblin.rows[i].from.includes("#") || definitions.Goblin.rows[i].from.endsWith(variant));
  }
  const groups = new Map<string, number>();
  for (const i of mapping.rows) { const r = definitions[mapping.page].rows[i]; if (r.table !== "always" && !r.beginner && !r.condition && !r.unresolved) groups.set(r.table, (groups.get(r.table) ?? 0) + r.chance!); }
  for (const [table, mass] of groups) if (mass > 1 + 1e-10) {
    mapping.unresolved = `UNRESOLVED: ${table} mass ${mass}; ambiguous variants or wiki probabilities; refused table`;
    mapping.rows = mapping.rows.filter((i) => definitions[mapping.page].rows[i].table !== table);
  }
}
const doc = {
  about: "Default members-world monster drops and NPC/page mappings. NPC identity leads only via ValthyronRS3/952 N rows; no old probabilities used. Cache pin 20261212.",
  licence: "CC BY-NC-SA 3.0", fetched: fetched[0].fetched ?? "2026-12-14",
  evidence: Object.fromEntries(Object.entries(definitions).map(([page, d]) => [page, { revision: 952, source: `wiki ${page}, revision ${d.revision}; ${d.url}; current dropsline and cache item identity checks`, confidence: "DOCUMENTED" }])),
  records: Object.entries(definitions).map(([page, d]) => ({ page, ...d, evidence: page })), npcs: mappings,
};
fs.writeFileSync("data/rs3/wiki/drops.json", JSON.stringify(doc, null, 2) + "\n");
const report = ["# P2 unresolved drop rows", "", "Retained conditions and unknowns are refused by the default roller; their probability is not redistributed.", "", "| Page and revision | Item | Rarity | Refusal / condition |", "|---|---|---|---|"];
for (const [page, definition] of Object.entries(definitions)) for (const r of definition.rows) if (r.unresolved || r.condition) report.push(`| ${page} (${definition.revision}) | ${r.name} | ${r.rarity} | ${[r.unresolved, r.condition].filter(Boolean).join("; ").replaceAll("|", "/")} |`);
fs.writeFileSync(".local/scratch/9112/drop-unresolved.md", report.join("\n") + "\n");
console.log(`${Object.keys(definitions).length} pages; ${Object.keys(mappings).length} NPCs; ${Object.values(mappings).filter((m) => m.unresolved?.includes("refused table")).length} refused tables`);
