// Fetches where the RuneScape Wiki's maps have NPCs into data/rs3/wiki/npc-pins.json: one line for each NPC id and page, with its tiles.
// Also which ids the wiki says are no longer in the game, which are on free worlds too, and which of these pages are about somebody of a quest or of a holiday's event. Wiki content is CC BY-NC-SA 3.0 (https://runescape.wiki), see data/rs3/wiki/NOTICE.txt.
// Usage: node tools/fetch-wiki-npc-pins.ts
import fs from "node:fs";

const API = "https://runescape.wiki/api.php", UA = "rs3-web-local-preservation (one-off data fetch)", MOST = 5000;
const ask = async (query: Record<string, string>) => await (await fetch(`${API}?${new URLSearchParams({ format: "json", ...query })}`, { headers: { "user-agent": UA } })).json();
const rest = () => new Promise((r) => setTimeout(r, 300)); // be polite
async function bucket<Row>(name: string, fields: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const query = `bucket('${name}').select(${fields.map((f) => `'${f}'`)}).limit(${MOST}).offset(${rows.length}).run()`;
    const { bucket, error } = await ask({ action: "bucket", query }) as { bucket?: Row[]; error?: string };
    if (!bucket) throw new Error(`${name}: ${error}`);
    rows.push(...bucket);
    if (bucket.length < MOST) return rows;
    await rest();
  }
}

/** Pins of somebody, and of each of many. */
const KIND: Record<string, string | undefined> = { npc: "person", generic: "creature", monster: "creature" };
/** The pages of a category. */
async function members(category: string) {
  const titles: string[] = [];
  for (let more: Record<string, string> | undefined = {}; more;) {
    const { query, continue: next } = await ask({ action: "query", list: "categorymembers", cmtitle: `Category:${category}`, cmlimit: "500", ...more }) as { query: { categorymembers: { title: string }[] }; continue?: Record<string, string> };
    titles.push(...query.categorymembers.map(({ title }) => title));
    more = next;
    await rest();
  }
  return titles;
}

interface Page { page_name: string; page_name_sub: string }
const pins = new Map<string, { id: number; page: string; kind: string; at: Set<string> }>();
for (const { title = "", type, x = [], y = [], plane = 0, page_name: page } of await bucket<Page & { title?: string; type: string; x?: number[]; y?: number[]; plane?: number }>("coordinates", ["page_name", "title", "type", "x", "y", "plane"])) {
  const id = Number(/NPC IDs?\s*:\s*(\d+)/.exec(title.replaceAll("&#58;", ":").replaceAll("'''", ""))?.[1] ?? NaN);
  const kind = KIND[type];
  if (Number.isNaN(id) || !kind) continue; // a pin of something else, or without an id
  const key = `${id} ${kind} ${page}`, pin = pins.get(key) ?? { id, page, kind, at: new Set<string>() };
  x.forEach((tileX, i) => pin.at.add(`${Math.floor(tileX)},${Math.floor(y[i])},${plane}`));
  pins.set(key, pin);
}

/** An id is gone when every version of its pages was taken out. */
const gone = new Set((await bucket<Page & { year?: number }>("removal_date", ["page_name", "page_name_sub", "year"])).filter((r) => r.year).map((r) => r.page_name_sub)), ids = new Map<number, boolean>();
for (const { id = [], page_name_sub } of await bucket<Page & { id?: number[] }>("npc_id", ["page_name_sub", "id"])) for (const i of id) ids.set(i, (ids.get(i) ?? true) && gone.has(page_name_sub));
const removed = [...ids].filter(([, all]) => all).map(([id]) => id).sort((a, b) => a - b);

/** Who is on free worlds too, as one of its pages says. */
const free = new Set<number>();
for (const box of ["infobox_npc", "infobox_monster"]) for (let offset = 0, n = MOST; n === MOST; offset += MOST) {
  const query = `bucket('${box}').select('page_name_sub','is_members_only','npc_id.id').join('npc_id','${box}.page_name_sub','npc_id.page_name_sub').limit(${MOST}).offset(${offset}).run()`;
  const { bucket: rows, error } = await ask({ action: "bucket", query }) as { bucket?: { is_members_only?: unknown; "npc_id.id"?: number | number[] }[]; error?: string };
  if (!rows) throw new Error(`${box}: ${error}`);
  for (const { is_members_only, "npc_id.id": id = [] } of rows) if (is_members_only === undefined) for (const i of [id].flat()) free.add(i);
  n = rows.length;
  await rest();
}

const all = [...pins.values()].sort((a, b) => a.id - b.id || a.page.localeCompare(b.page)), count = all.reduce((n, { at }) => n + at.size, 0);
const here = new Set(all.map(({ page }) => page)), only = (titles: string[]) => [...new Set(titles)].filter((title) => here.has(title)).sort();
const years = (await ask({ action: "query", list: "allcategories", acprefix: "20", aclimit: "500" }) as { query: { allcategories: { "*": string }[] } }).query.allcategories.map((c) => c["*"]);
/** Besides the holidays of each year: what comes back every summer, what is out of the game, and the war at Lumbridge, whose crater is a forest again since November 2025. */
const GONE = ["Recurring content", "Removed content", "The Beach", "Battle of Lumbridge"];
const events: string[] = [];
for (const category of [...years.filter((c) => /^20\d\d\b.*(events?|fools)$|anniversary/i.test(c)), ...GONE]) events.push(...await members(category));
const people = { quest: only(await members("Quest NPCs")), event: only(events) };
const source = `RuneScape Wiki (https://runescape.wiki), buckets coordinates, npc_id, removal_date, infobox_npc and infobox_monster, and categories; CC BY-NC-SA 3.0. Fetched ${new Date().toISOString().slice(0, 10)}; not part of the code.`;
const lines = all.map(({ id, page, kind, at }) => JSON.stringify({ id, page, kind, at: [...at].map((t) => t.split(",").map(Number)) }));
fs.writeFileSync("data/rs3/wiki/npc-pins.json", `{\n"_source": ${JSON.stringify(source)},\n"removed": ${JSON.stringify(removed)},\n"free": ${JSON.stringify([...free].sort((a, b) => a - b))},\n"quest": ${JSON.stringify(people.quest)},\n"event": ${JSON.stringify(people.event)},\n"pins": [\n${lines.join(",\n")}\n]\n}\n`);
console.log(`${count} pins of ${all.length} NPCs and pages; ${removed.length} ids no longer in the game; ${people.quest.length} pages of quests and ${people.event.length} of events`);
