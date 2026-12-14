// Fetches whom one can pickpocket and which stalls one can steal from, with what that gives, from the RuneScape Wiki
// (https://runescape.wiki, CC BY-NC-SA 3.0) to data/rs3/wiki/pickpocketing.json and stalls.json.
// Usage: node tools/fetch-wiki-thieving.ts
// Pages say in words what is not certain ("uncommon"): such things are only counted, and a page where most is like that is left out.
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../cache-service/src/pin.ts";
import { gameData } from "../packages/rs3-server/src/gameData.ts";

const API = "https://runescape.wiki/api.php", AGENT = "rs3-thieving-data/1.0 (private, non-commercial)", PAUSE_MS = 500, TITLES = 40, MOST_ITEMS = 1 << 16;
const root = path.resolve(import.meta.dirname, ".."), data = gameData(path.join(root, ".local/cache"));

async function ask(params: Record<string, string>) {
  const r = await fetch(`${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`, { headers: { "user-agent": AGENT } });
  if (!r.ok) throw new Error(`the wiki answers ${r.status}`);
  await new Promise((done) => setTimeout(done, PAUSE_MS));
  return r.json() as any;
}

/** Each use of a template on a page, with its named parameters. */
function templates(text: string, name: string): Record<string, string>[] {
  const found: Record<string, string>[] = [];
  for (let from = text.indexOf(`{{${name}`); from >= 0; from = text.indexOf(`{{${name}`, from + 1)) {
    const parts: string[] = [""];
    for (let i = from + 2, depth = 1; i < text.length; i++) {
      const two = text.slice(i, i + 2), opens = two === "{{" || two === "[[", closes = two === "}}" || two === "]]";
      if (opens) depth++;
      if (closes && --depth === 0) break;
      if (text[i] === "|" && depth === 1) parts.push(""); else parts[parts.length - 1] += opens || closes ? two : text[i];
      if (opens || closes) i++;
    }
    found.push(Object.fromEntries(parts.slice(1).map((p) => { const at = p.indexOf("="); return [p.slice(0, at).trim(), p.slice(at + 1).trim()]; })));
  }
  return found;
}

/** Items by name; of several the first that is not a note. */
const items = new Map<string, number>();
for (let id = 0; id < MOST_ITEMS; id++) { const item = data.item(id); if (item && item.noteTemplate < 0 && !items.has(item.name.toLowerCase())) items.set(item.name.toLowerCase(), id); }

items.set("coins", 995); // the ones that are money, of several

interface Loot { item: number; least: number; most: number; /** out of `of` */ weight?: number; of?: number }
/** What a page says one steals, before the miniquest that makes some of it better. */
function lootOf(text: string, stall: boolean): object | null {
  const always: Loot[] = [], table: Loot[] = [], unknown: string[] = [];
  // pages of people who also fight have what they drop in other templates
  for (const drop of ["DropsLineThieving", "DropsLineThiev", ...(stall ? ["DropsLine"] : [])].flatMap((name) => templates(text, name).filter((d) => d.name && !("seen" in d)))) {
    const notes = `${drop.raritynotes ?? ""}${drop.quantitynotes ?? ""}`, item = items.get(drop.name.toLowerCase());
    if (/Only (during|after|obtain)/i.test(notes)) continue;
    const quantity = /After/.test(notes) ? drop.quantity.split(",")[0] : drop.quantity;
    const [least, most] = quantity?.split(/[-–]/).map(Number) ?? [], odds = /^([\d.,]+)\/([\d.,]+)$/.exec(drop.rarity ?? "")?.slice(1).map((n) => Number(n.replaceAll(",", "")));
    const is = { item: item!, least, most: most ?? least };
    if (item === undefined || !(least >= 0) || !(is.most >= least)) unknown.push(`${drop.name} ${drop.quantity ?? ""}`.trim());
    else if (/^always$/i.test(drop.rarity ?? "")) { if (!always.some((a) => a.item === item)) always.push(is); }
    else if (odds) { if (!table.some((a) => a.item === item && a.least === least)) table.push({ ...is, weight: odds[0], of: odds[1] }); }
    else unknown.push(drop.name);
  }
  const sum = table.reduce((total, t) => total + t.weight! / t.of!, 0);
  if (unknown.some((name) => name.startsWith("Coins")) || sum > 1.001 || !(always.length + table.length)) return null; // most of it is not known
  return { ...(always.length && { always }), ...(table.length && { table }), ...(unknown.length && { unknown: new Set(unknown).size }) };
}

const titles: string[] = [];
for (let more: Record<string, string> | undefined = {}; more;) {
  const r = await ask({ action: "query", list: "embeddedin", eititle: "Template:Thieving info", eilimit: "500", einamespace: "0", ...more });
  titles.push(...r.query.embeddedin.map((p: any) => p.title));
  more = r.continue;
}
const people: object[] = [], stalls: object[] = [];
for (let i = 0; i < titles.length; i += TITLES) {
  const { query } = await ask({ action: "query", prop: "revisions", rvprop: "ids|content", rvslots: "main", titles: titles.slice(i, i + TITLES).join("|") });
  for (const { title, revisions: [{ revid, slots }] } of query.pages) {
    const text: string = slots.main.content, says = templates(text, "Thieving info"), ids = [...new Set([...text.matchAll(/^\|\s*id(\d*)\s*=\s*([\d, ]+)/gm)].flatMap((m) => m[2].split(",").map(Number)).filter((id) => id > 0))];
    const loot = { page: title, read: revid, evidence: "page" };
    const pocket = says.find((s) => /^pickpocket$/i.test(s.type ?? "") && !s.tool), damage = /^(\d+) \+ ([\d.]+)%/.exec(pocket?.damage ?? "");
    const npcs = ids.filter((id) => data.npc(id)?.options.some((o) => /^pickpocket$/i.test(o ?? "")));
    const pocketed = pocket && lootOf(text, false);
    if (pocketed && damage && npcs.length && Number(pocket.xp) > 0)
      people.push({ npcs, level: Number(pocket.level), xp: Number(pocket.xp), damage: Number(damage[1]), percent: Number(damage[2]), ...(/true|y/i.test(pocket.multiloot ?? "") && { more: true }), ...pocketed, ...loot });
    const stall = says.find((s) => /^stall$/i.test(s.type ?? "")), seconds = /^([\d.]+)/.exec(stall?.time ?? "");
    const stolen = stall && lootOf(text, true);
    if (stolen && seconds && Number(seconds[1]) > 0 && Number(stall.xp) > 0) stalls.push({ stalls: ids, level: Number(stall.level), xp: Number(stall.xp), seconds: Number(seconds[1]), ...stolen, ...loot });
  }
}

const write = (name: string, about: string, records: object[]) => {
  const head = { about: `${about} By tools/fetch-wiki-thieving.ts.`, licence: "RuneScape Wiki, CC BY-NC-SA 3.0 (https://runescape.wiki); kept apart from the code",
    evidence: { page: { revision: PINNED_CACHE.build.major, source: `RuneScape Wiki, thieving and drop templates (Thieving revision 37237960), read ${new Date().toISOString().slice(0, 10)}; \`page\` and \`read\` are each record's page and its revision`, confidence: "DOCUMENTED" } } };
  fs.writeFileSync(path.join(root, `data/rs3/wiki/${name}.json`), `${JSON.stringify(head, null, 1).slice(0, -2)},\n "records": [\n  ${records.map((r) => JSON.stringify(r)).join(",\n  ")}\n ]\n}\n`);
  console.log(`${name}: ${records.length} of ${titles.length} pages`);
};
write("pickpocketing", "Whom one can pickpocket: the damage of getting caught is `damage` and a `percent` of the base life points; `more`: a high level steals more at once; `table` has `weight` out of `of`, the rest is nothing; `unknown` is how many more things there are whose odds nobody knows.", people);
write("stalls", "Stalls one can steal from; `seconds` until they are full again. `stalls` may have the number of the empty one too.", stalls);
