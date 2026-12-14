// Fetches how long making things takes, where it is done, and what it leaves behind from the RuneScape
// Wiki's recipe templates into data/rs3/wiki/production.json. The cache has the rest of a recipe (recipes.ts), but not
// these. Wiki content is CC BY-NC-SA 3.0 and stays apart from the code (docs/SOURCES.md).
// Usage: node tools/fetch-wiki-production.ts   (needs the local cache mirror)
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../cache-service/src/pin.ts";
import { gameData } from "../packages/rs3-server/src/gameData.ts";
import { recipeOf, type Recipe } from "../packages/rs3-server/src/recipes.ts";

const API = "https://runescape.wiki/api.php", UA = "rs3-production-data/1.0 (one-off data fetch)", PAGE = 500, TITLES = 50;
/** Cache enum with the categories of the make-X window: an enum of products each, and the skill it belongs to. */
const CATEGORIES = 13284, /** bolts and incense sticks, which are in the window but not in that enum */ OTHER_CATEGORIES = [6967, 3531];
const root = path.resolve(import.meta.dirname, ".."), data = gameData(path.join(root, ".local/cache"));

const ask = async (params: Record<string, string>) => {
  await new Promise((r) => setTimeout(r, 400)); // be polite
  return (await fetch(`${API}?${new URLSearchParams({ format: "json", ...params })}`, { headers: { "user-agent": UA } })).json() as any;
};
async function bucket(name: string, fields: string[]) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const answer = await ask({ action: "bucket", query: `bucket('${name}').select(${fields.map((f) => `'${f}'`)}).limit(${PAGE}).offset(${offset}).run()` });
    if (answer.error) throw new Error(answer.error);
    rows.push(...answer.bucket);
    if (answer.bucket.length < PAGE) return rows;
  }
}

interface Amount { name: string; page: string; quantity: string }
interface Row { page: string; ticks: string; facility?: string; outputs: Amount[]; materials: Amount[] }
const named = new Map<string, Set<number>>(), plain = (name: string) => name.toLowerCase().replace(/_/g, " ");
for (const { item_name, page_name, item_id } of await bucket("infobox_item", ["item_name", "page_name", "item_id"]))
  for (const name of [item_name, page_name]) if (name) for (const id of item_id ?? []) named.set(plain(name), (named.get(plain(name)) ?? new Set()).add(id));
const idsOf = ({ name, page }: Amount) => [...new Set([name, page].flatMap((n) => [...named.get(plain(n ?? "")) ?? []]))];

const rowsOf = new Map<number, Row[]>();
for (const { page_name, production_json } of await bucket("recipe", ["page_name", "production_json"])) {
  const row = { page: page_name, ...JSON.parse(production_json) } as Row;
  if (row.outputs?.length) for (const id of idsOf(row.outputs[0])) rowsOf.set(id, [...rowsOf.get(id) ?? [], row]);
}

interface Found { item: number; name: string; ticks: number; at?: string; leaves?: { item: number; amount: number; of?: number }[]; page: string }
const found: Found[] = [];
const products = new Set([...data.list(CATEGORIES)!.keys(), ...OTHER_CATEGORIES].flatMap((category) => [...data.list(category)?.values() ?? []].map(Number)));
for (const item of [...products].sort((a, b) => a - b)) {
  const recipe = recipeOf(data, item), name = data.item(item)?.name;
  if (!recipe || !name) continue;
  const isOneOf = (material: Amount, choices: Recipe["materials"][number]) => choices.some((c) => named.get(plain(material.name))?.has(c.item) || [material.name, material.page].some((n) => plain(n ?? "") === plain(data.item(c.item)?.name ?? "")));
  const fits = [...rowsOf.get(item) ?? [], ...rowsOf.get(recipe.item) ?? []].filter((row) => /^\d+$/.test(row.ticks) && recipe.materials.every((choices) => row.materials.some((m) => isOneOf(m, choices))));
  const best = fits.find((row) => Number(row.outputs[0].quantity) === recipe.amount) ?? fits[0];
  if (!best) continue;
  // the vessels of water each have a row of their own, so what is left of one is named with it
  const vessels = fits.filter((row) => row.outputs.length > 1 && row.outputs.length === best.outputs.length && row.outputs[0].quantity === best.outputs[0].quantity);
  const left = new Set(vessels.map((row) => row.outputs[1].name));
  const leaves = (left.size > 1 ? vessels : vessels.slice(0, 1)).flatMap((row) => row.outputs.slice(1).map((output) => {
    const of = left.size > 1 ? recipe.materials.flat().find((c) => plain(data.item(c.item)!.name).startsWith(`${plain(output.name)} `)) : undefined;
    return { item: Math.min(...idsOf(output)), amount: Number(output.quantity), ...(of && { of: of.item }) };
  }));
  found.push({ item, name, ticks: Number(best.ticks), ...(best.facility && { at: best.facility }), ...(leaves.length && { leaves: leaves.filter((l, i) => leaves.findIndex((o) => o.item === l.item && o.of === l.of) === i) }), page: best.page });
}

const revisions = new Map<string, number>(), pages = [...new Set(found.map((f) => f.page))];
for (let i = 0; i < pages.length; i += TITLES) {
  const { query } = await ask({ action: "query", prop: "revisions", rvprop: "ids", titles: pages.slice(i, i + TITLES).join("|") });
  for (const p of Object.values<any>(query.pages)) if (p.revisions) revisions.set(p.title, p.revisions[0].revid);
}
const file = {
  about: "How long making a thing takes in ticks, where it is done (`at`) and what its materials leave (`leaves`; `of` one material only). By tools/fetch-wiki-production.ts.",
  licence: "RuneScape Wiki, CC BY-NC-SA 3.0 (https://runescape.wiki); kept apart from the code",
  evidence: { recipe: { revision: PINNED_CACHE.build.major, source: `RuneScape Wiki, recipe templates (Bucket:Recipe revision 36968114), read ${new Date().toISOString().slice(0, 10)}; \`page\` and \`read\` are each record's page and its revision`, confidence: "DOCUMENTED" } },
};
const lines = found.map((f) => JSON.stringify({ ...f, read: revisions.get(f.page), evidence: "recipe" }));
fs.writeFileSync(path.join(root, "data/rs3/wiki/production.json"), `${JSON.stringify(file, null, 1).slice(0, -2)},\n "records": [\n  ${lines.join(",\n  ")}\n ]\n}\n`);
console.log(`${products.size} products of the window, ${found.length} with the time they take, ${pages.length} pages`);
