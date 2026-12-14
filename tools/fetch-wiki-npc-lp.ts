// Fetches what RS3 monsters are worth in a fight (life points, levels, experience, aggression) from the RuneScape Wiki's infobox_monster bucket into data/rs3/wiki/npc-life-points.json.
// Wiki content is CC BY-NC-SA 3.0 (https://runescape.wiki); it is kept in data/rs3/wiki/ with attribution, apart from
// the code, (docs/SOURCES.md). Usage: node tools/fetch-wiki-npc-lp.ts
import fs from "node:fs";

const API = "https://runescape.wiki/api.php";
const UA = "rs3-web-local-preservation (one-off data fetch)";
type Row = { page_name?: string; name?: string; id?: number[] | number; is_aggressive?: string } & Partial<Record<"life_points" | "combat_level" | "combat_experience" | "attack_level" | "ranged_level" | "magic_level" | "defence_level", number | string>>;
const rows: Row[] = [];
for (let offset = 0; ; offset += 500) {
  const q = `bucket('infobox_monster').select('page_name','name','id','life_points','combat_level','combat_experience','attack_level','ranged_level','magic_level','defence_level','is_aggressive').limit(500).offset(${offset}).run()`;
  const res = await fetch(`${API}?action=bucket&format=json&query=${encodeURIComponent(q)}`, { headers: { "user-agent": UA } });
  const j = await res.json() as { bucket?: Row[]; error?: string };
  if (j.error) throw new Error(j.error);
  rows.push(...(j.bucket ?? []));
  if (!j.bucket || j.bucket.length < 500) break;
  await new Promise((r) => setTimeout(r, 500)); // be polite
}
/** A number of a row, or nothing when the wiki does not say. */
const number = (value: number | string | undefined) => { const n = Number(value); return value === undefined || value === "" || !Number.isFinite(n) ? undefined : n; };
const byId: Record<string, { lp: number; level: number | null; name: string; page: string; attack?: number; ranged?: number; magic?: number; defence?: number; xp?: number; aggressive?: true }> = {};
let conflicts = 0;
for (const r of rows) {
  const lp = Number(r.life_points);
  if (!Number.isFinite(lp) || lp <= 0) continue;
  const ids = Array.isArray(r.id) ? r.id : r.id !== undefined ? [r.id] : [];
  for (const id of ids) {
    const key = String(id);
    if (byId[key] && byId[key].lp !== lp) conflicts++;
    byId[key] ??= { lp, level: Number.isFinite(Number(r.combat_level)) ? Number(r.combat_level) : null, name: r.name ?? "", page: r.page_name ?? "",
      attack: number(r.attack_level), ranged: number(r.ranged_level), magic: number(r.magic_level), defence: number(r.defence_level), xp: number(r.combat_experience), aggressive: /^(yes|true)/i.test(r.is_aggressive ?? "") || undefined };
  }
}
const doc = {
  _source: "RuneScape Wiki (https://runescape.wiki), bucket infobox_monster (schema revision 37134235), fields id/name/life_points/combat_level/combat_experience/*_level/is_aggressive; CC BY-NC-SA 3.0. Fetched " + new Date().toISOString().slice(0, 10) + "; not part of the code.",
  rows: rows.length, npcs: Object.keys(byId).length, conflictsKeptFirst: conflicts,
  lifePoints: byId,
};
fs.mkdirSync("data/rs3/wiki", { recursive: true });
fs.writeFileSync("data/rs3/wiki/npc-life-points.json", JSON.stringify(doc, null, 1));
console.log(`rows ${rows.length}, npc ids ${doc.npcs}, conflicting duplicates ${conflicts}`);
