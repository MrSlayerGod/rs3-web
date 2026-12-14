/** DERIVED from our pinned cache. ValthyronRS3/952 npcanim2-drawn-950.tsv is a lead for the model/weapon join only.
 * No source animation numbers are imported. node tools/build-monster-animations.ts [--check]
 */
import fs from "node:fs";
import assert from "node:assert/strict";
import { configsOf, namesOf, NPCS, source, structOf } from "./ui/cache.ts";
import { decodeNpcType } from "../packages/rs3-formats/src/npcType.ts";
import { decodeItemType } from "../packages/rs3-formats/src/itemType.ts";
import { decodeBasType } from "../packages/rs3-formats/src/basType.ts";
import { Content } from "../packages/rs3-server/src/content.ts";
import { monsters } from "../packages/rs3-server/src/content/monsters.ts";
const npcs = await configsOf(NPCS, decodeNpcType), items = await configsOf({ index: 19, files: 256 }, decodeItemType), names = await namesOf("animation"), sets = await source.groupFiles(2, 32);
const byName = new Map([...names].map(([id, name]) => [name, id]));
interface Movement { attack?: number; flinch?: number; death?: number; evidence: string[]; unresolved?: string }
const structs = new Map<number, Awaited<ReturnType<typeof structOf>>>();
async function weapon(id: number) {
  if (!structs.has(id)) structs.set(id, await structOf(id));
  const p = structs.get(id)!;
  return { attack: typeof p[2914] === "number" && p[2914] >= 0 ? p[2914] : undefined, flinch: typeof p[2917] === "number" && p[2917] >= 0 ? p[2917] : undefined };
}
const modelWeapons = new Map<number, Set<number>>();
for (const item of items.values()) {
  const family = item.params[686]; if (typeof family !== "number") continue;
  for (const model of [...item.maleModels, ...item.femaleModels]) if (model !== undefined) modelWeapons.set(model, (modelWeapons.get(model) ?? new Set()).add(family));
}
const rows: Record<number, Movement> = {};
for (const [id, npc] of npcs) {
  if (!npc.combat || !npc.options.includes("Attack")) continue;
  const b = npc.bas !== undefined && sets.get(npc.bas), bas = b ? decodeBasType(b) : undefined;
  const idle = bas && [bas.stand, ...bas.standVariants.map((s) => s.seq), bas.walk].map((id) => names.get(id)).find((n) => n && /_(ready|idle|walk|run|stand)/.test(n));
  const family = idle?.replace(/_(ready|idle|walk|run|stand).*$/, ""), human = family && /^(human|combat_2012|player)/.test(family);
  const row: Movement = { evidence: [] };
  if (typeof npc.params[2816] === "number") { Object.assign(row, await weapon(npc.params[2816])); row.evidence.push(`NPC param 2816 -> struct ${npc.params[2816]} params 2914/2917`); }
  if (family && !human) {
    // Exact family/variant first; never choose the first broad substring match (sergeants, babies, specials).
    const find = (suffixes: string[]) => [family, ...(family.startsWith("slice_surface_goblin_") ? ["slice_surface_goblin"] : [])].flatMap((stem) => suffixes.map((suffix) => byName.get(`${stem}_${suffix}`))).find((id) => id !== undefined);
    const attack = find(["attack", "unarmed_attack"]), flinch = find(["defend", "flinch", "block", "unarmed_defend"]), death = find(["death"]);
    row.attack ??= attack; row.flinch ??= flinch; row.death = death;
    row.evidence.push(`DERIVED: bas ${npc.bas}, ${idle}, exact family ${family}`);
  }
  if (human && row.attack === undefined) {
    const families = new Set((npc.models ?? []).flatMap((model) => [...modelWeapons.get(model) ?? []]));
    if (families.size === 1) { const family = [...families][0]; const found = await weapon(family); row.attack ??= found.attack; row.flinch ??= found.flinch; row.evidence.push(`DERIVED: human bas ${npc.bas}; worn model -> item param 686 -> struct ${family}`); }
    else row.evidence.push(`UNRESOLVED: human worn models identify ${families.size} weapon families`);
  }
  if (row.attack === undefined || row.flinch === undefined || row.death === undefined) row.unresolved = "UNRESOLVED: missing roles refused; special attacks, ambiguous family variants and name-only chicken candidates are not selected";
  rows[id] = row;
}
assert.deepEqual([rows[11240].attack, rows[11240].flinch, rows[11240].death], [6184, 6183, 6182]);
assert.deepEqual([rows[20500].attack, rows[20500].flinch, rows[20500].death], [33928, 33923, 33929]);
for (const row of Object.values(rows)) for (const role of ["attack", "flinch", "death"] as const) if (row[role] !== undefined) assert.ok(names.has(row[role]!), `${role} ${row[role]} has no cache name`);
const doc = {
  about: "Default monster movement roles. Explicit game.fighter fields always win; missing roles are refused.",
  evidence: { cache: { revision: 952, source: "Cache pin 20261212: NPCs, bas including weighted standing variants, animation names, worn item models and weapon structs; reproduced by tools/build-monster-animations.ts. ValthyronRS3/952 suggested the worn-model join only.", confidence: "DERIVED" } },
  records: Object.entries(rows).map(([npc, { evidence: provenance, ...row }]) => ({ npc: Number(npc), ...row, provenance, evidence: "cache" })),
};
const file = "data/rs3/mechanics/monster-animations.json", serialized = JSON.stringify(doc, null, 2) + "\n";
if (process.argv.includes("--check")) assert.equal(fs.readFileSync(file, "utf8"), serialized, "every animation row must reproduce from cache");
else fs.writeFileSync(file, serialized);
const local = new Map<number, number>();
for (const f of ["captures", "cache", "list", "virtue"]) {
  const data = JSON.parse(fs.readFileSync(`data/rs3/spawns/${f}.json`, "utf8"));
  const spawns = Object.values(data).find((v) => Array.isArray(v) && Array.isArray(v[0])) as number[][] | undefined;
  for (const [id, x, y] of spawns ?? []) if (x > 2880 && x < 3330 && y > 3140 && y < 3520 && (npcs.get(id)?.combat ?? 0) > 0) local.set(id, (local.get(id) ?? 0) + 1);
}
const content = new Content(); monsters(content);
const report = ["# P2 local animation coverage", "", "2026-12-14; Falador–Al Kharid bounds: 2880 < x < 3330, 3140 < y < 3520. All four spawn sources, as critic-family.ts. DERIVED unless explicit recorded content says otherwise.", "", "| ID | Name | Spawns | Attack | Flinch | Death | Evidence / unresolved |", "|---|---|---|---|---|---|---|"];
let complete = 0;
for (const [id, count] of [...local].sort(([a], [b]) => a - b)) {
  const explicit = content.fighters.get(id), row = rows[id], values = (["attack", "flinch", "death"] as const).map((role) => explicit?.[role] ?? row?.[role]);
  if (values.every((v) => v !== undefined)) complete++;
  report.push(`| ${id} | ${npcs.get(id)?.name ?? "unnamed"} | ${count} | ${values[0] ?? "—"} | ${values[1] ?? "—"} | ${values[2] ?? "—"} | ${explicit ? "explicit fields first; " : ""}${row?.evidence.join("; ") ?? "UNRESOLVED: no attackable definition"}${values.includes(undefined) ? "; UNRESOLVED missing roles" : ""} |`);
}
fs.mkdirSync(".local/scratch/9112", { recursive: true }); fs.writeFileSync(".local/scratch/9112/animation-coverage.md", report.join("\n") + "\n");
console.log(`${Object.keys(rows).length} animation records checked; ${local.size} local kinds, ${complete} with all three roles`);
