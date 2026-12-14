/**
 * Saves pages of the RuneScape Wiki with the revision to cite, for reading up on an NPC or a quest (docs/QUEST-GUIDE.md, part 2).
 *   node tools/wiki-page.ts "Cook's Assistant" "Cook's Assistant/Quick guide"
 * They go to .local/wiki, which is not tracked: facts go from there into our files, sentences do not.
 */
import fs from "node:fs";
import path from "node:path";

const API = "https://runescape.wiki/api.php", FOLDER = path.resolve(import.meta.dirname, "../.local/wiki"), BETWEEN_MS = 700;
interface Page { title: string; missing?: boolean; revisions?: { revid: number; timestamp: string; slots: { main: { content: string } } }[] }

const titles = process.argv.slice(2);
if (!titles.length) { console.error('usage: node tools/wiki-page.ts "<title>" ...'); process.exitCode = 1; }
fs.mkdirSync(FOLDER, { recursive: true });
for (const [i, title] of titles.entries()) {
  if (i) await new Promise((r) => setTimeout(r, BETWEEN_MS)); // be polite
  const query = new URLSearchParams({ action: "query", prop: "revisions", rvprop: "ids|timestamp|content", rvslots: "main", format: "json", formatversion: "2", redirects: "1", titles: title });
  const answer = await fetch(`${API}?${query}`, { headers: { "user-agent": "generic-wiki-reader/1.0" } });
  if (!answer.ok) throw new Error(`${title}: the wiki answers ${answer.status}`);
  const [{ title: found, revisions }] = (await answer.json() as { query: { pages: Page[] } }).query.pages;
  if (!revisions) { console.log(`no page "${title}"`); process.exitCode = 1; continue; }
  const [{ revid, timestamp, slots }] = revisions, file = path.join(FOLDER, `${found.replace(/[^\w]+/g, "_")}.txt`);
  fs.writeFileSync(file, slots.main.content);
  console.log(`"${found}" revision ${revid} of ${timestamp.slice(0, 10)}: ${path.relative(process.cwd(), file).replaceAll("\\", "/")}`);
}
