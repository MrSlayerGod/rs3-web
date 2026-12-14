/** Check every P3 endpoint against the pinned map. --audit also inventories the original 66 and 916 dead ends; that needs two research folders (.local/research) which are not in the repository. */
import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { WalkRegions } from "../packages/rs3-collision/src/walkRegions.ts";
import { canReach } from "../packages/rs3-collision/src/reach.ts";
import { footprint, type PlacedLoc } from "../packages/rs3-collision/src/walkMap.ts";
import { climb, passages, POCKET, roomFrom, type PassageEnd, type Tile } from "../packages/rs3-server/src/climbing.ts";
import { optionsOf } from "../packages/rs3-server/src/ground.ts";
import { configsOf, LOCS, source, store } from "./ui/cache.ts";
import { decodeLocType } from "../packages/rs3-formats/src/locType.ts";
import { decodeLocations } from "../packages/rs3-formats/src/locations.ts";

/** Every tile a loc can be used from. */
export function approaches(ground: WalkRegions, loc: PlacedLoc): Tile[] {
  const [w, h] = footprint(loc), tiles: Tile[] = [];
  for (let x = loc.x - 1; x <= loc.x + w; x++) for (let y = loc.y - 1; y <= loc.y + h; y++) if (ground.map.canStand(x, y, loc.plane) && canReach(ground.map, x, y, loc.plane, loc, ground.config(loc.id)?.closedSides)) tiles.push({ x, y, plane: loc.plane });
  return tiles;
}
export const approach = (ground: WalkRegions, loc: PlacedLoc): Tile | undefined => approaches(ground, loc)[0];
/** Whether a player who lands here is shut in behind what they climbed, though one gets away from another side of it. */
export const isPocket = (ground: WalkRegions, at: Tile, end: PlacedLoc) => roomFrom(ground, at, POCKET) < POCKET && approaches(ground, end).some((tile) => roomFrom(ground, tile, POCKET) >= POCKET);
const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y && a.plane === b.plane;
export async function checkPassages() {
  const ground = new WalkRegions(store), results: string[] = [];
  const find = (e: PassageEnd) => ground.map.near(e.x, e.y, e.plane, 0).find((l) => [e.id, ...e.aliases ?? []].includes(l.id));
  for (const r of passages) {
    await ground.loadAround(r.from.x, r.from.y); await ground.loadAround(r.to.x, r.to.y);
    await ground.loadConfigs([r.from.id, ...r.from.aliases ?? [], r.to.id, ...r.to.aliases ?? []]);
    const from = find(r.from), to = find(r.to); assert.ok(from && to, `${r.place}: both endpoints exist`);
    const start = approach(ground, from), reverseStart = approach(ground, to); assert.ok(start && reverseStart, `${r.place}: both endpoints have a reachable standing tile`);
    const usable = [r.from.id, ...r.from.aliases ?? []].find((id) => optionsOf(ground.config(id)).some((o) => o.toLowerCase().replaceAll("-", " ") === r.option.toLowerCase().replaceAll("-", " ")));
    assert.ok(usable !== undefined, `${r.place}: option exists on the endpoint or its open alias`);
    const landings = approaches(ground, from).map((at) => climb(ground, at, { ...from, id: usable }, r.option)), [result] = landings as Tile[];
    for (const at of landings) {
      assert.ok(at && at !== "loading", `${r.place}: resolves`);
      assert.equal(at.plane, r.to.plane); assert.ok(Math.abs(at.x - r.to.x) <= 5 && Math.abs(at.y - r.to.y) <= 5);
      assert.ok(ground.map.canStand(at.x, at.y, at.plane) && canReach(ground.map, at.x, at.y, at.plane, to, ground.config(to.id)?.closedSides), `${r.place}: safe reachable landing`);
      assert.ok(!isPocket(ground, at, to), `${r.place}: ${at.x},${at.y},${at.plane} is a closed pocket`);
    }
    if (!r.oneWay) assert.ok(passages.some((back) => same(back.from, r.to) && same(back.to, r.from)), `${r.place}: explicit reverse`);
    results.push(`${r.place}: ${r.from.id}@${r.from.x},${r.from.y},${r.from.plane} -> ${result.x},${result.y},${result.plane}${r.oneWay ? " (documented one-way escape)" : " (reverse also checked)"}${usable !== from.id ? " (closed on the map: content/covers.ts opens it)" : ""}`);
  }
  return results;
}

async function audit() {
  fs.mkdirSync(".local/scratch/9113", { recursive: true });
  const ground = new WalkRegions(store), config = await configsOf(LOCS, decodeLocType);
  const options = (id: number) => { let t = config.get(id); if (t?.morph) t = config.get(t.morph.ids.find((i) => i >= 0) ?? -1) ?? t; return optionsOf(t); };
  const up = /^(climb|walk)[- ]?up$/i, down = /^(climb|walk)[- ]?down$/i;
  const all: (Tile & { id: number })[] = [];
  for (const [group, entry] of (await store.refTable(5)).groups) if (entry.childIds.includes(0)) for (const l of decodeLocations((await source.groupFiles(5, group)).get(0)!)) if (options(l.id).some((o) => up.test(o) || down.test(o) || /^climb$/i.test(o))) all.push({ id: l.id, x: (group % 128) * 64 + l.x, y: Math.floor(group / 128) * 64 + l.z, plane: l.plane });
  const grid = new Map<string, typeof all>();
  const key = (x: number, y: number, plane: number) => `${x >> 3},${y >> 3},${plane}`;
  for (const loc of all) { const k = key(loc.x, loc.y, loc.plane); grid.set(k, [...grid.get(k) ?? [], loc]); }
  const near = (x: number, y: number, plane: number) => {
    const found: typeof all = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const l of grid.get(key(x + dx * 8, y + dy * 8, plane)) ?? []) if (Math.abs(l.x - x) <= 4 && Math.abs(l.y - y) <= 4) found.push(l);
    return found;
  };
  const baselineEnd = (l: typeof all[number], direction: number) => {
    const at = (y: number, plane: number) => near(l.x, y, plane).filter((o) => options(o.id).some((s) => (direction > 0 ? down : up).test(s) || /^climb$/i.test(s))).sort((a, b) => Math.abs(a.x - l.x) + Math.abs(a.y - y) - Math.abs(b.x - l.x) - Math.abs(b.y - y))[0];
    return at(l.y, l.plane + direction) ?? (l.plane === 0 ? at(l.y - direction * 6400, 0) : undefined);
  };
  const missing = all.flatMap((l) => [1, -1].filter((d) => options(l.id).some((o) => (d > 0 ? up : down).test(o)) && !baselineEnd(l, d)).map((direction) => ({ ...l, direction })));
  const lines = ["# Baseline missing climbing directions, by map square", "", "Local accessibility means a standable adjacent tile can interact with the real collision-plane object. It does not prove a global route through quest doors or instances. A missing raw-plane object may be bridge-shifted; it is not guessed accessible.", "", "| Place (map square) | Object | Option | Approach | Current result |", "|---|---|---|---|---|"];
  let accessible = 0, fixed = 0;
  for (const l of missing.sort((a, b) => (a.x >> 6) - (b.x >> 6) || (a.y >> 6) - (b.y >> 6) || a.plane - b.plane)) {
    await ground.loadAround(l.x, l.y);
    const loc = ground.map.near(l.x, l.y, l.plane, 0).find((o) => o.id === l.id), start = loc && approach(ground, loc);
    const option = options(l.id).find((o) => (l.direction > 0 ? up : down).test(o))!;
    let result: ReturnType<typeof climb> = null;
    if (loc && start) {
      accessible++; result = climb(ground, start, loc, option);
      if (result === "loading") {
        const r = passages.find((r) => same(r.from, l) && r.from.id === l.id);
        if (r) await ground.loadAround(r.to.x, r.to.y); else await ground.loadAround(l.x, Math.max(0, l.y - l.direction * 6400));
        result = climb(ground, start, loc, option);
      }
      if (result && result !== "loading") fixed++;
    }
    lines.push(`| ${l.x >> 6},${l.y >> 6} | ${l.id} ${config.get(l.id)?.name ?? "unnamed"} @ ${l.x},${l.y},${l.plane} | ${option} | ${start ? `${start.x},${start.y},${start.plane}` : "UNRESOLVED: no local approach on raw plane"} | ${result && result !== "loading" ? `${result.x},${result.y},${result.plane}` : "refused: no verified destination"} |`);
  }
  fs.writeFileSync(".local/scratch/9113/missing-by-place.md", lines.join("\n") + "\n");
  // The earlier report identifies the 66 cases; legacy source rows supply no destinations here.
  const report = fs.readFileSync(".local/research/valthyron-compare/systems-check3.out.txt", "utf8").split("OURS HAS NONE 66")[1].split("NOT A CLIMB")[0];
  const old = report.split(/\r?\n/).flatMap((line) => { const m = line.match(/^\s*(\d+) (.+) (\d+),(\d+),(\d+) \[([^\]]+)\]/); return m ? [{ id: +m[1], name: m[2], x: +m[3], y: +m[4], plane: +m[5], option: m[6] }] : []; });
  const cases = ["# Disposition of all 66 earlier dead ends", "", "| Object | Place | Result / reason |", "|---|---|---|"];
  const leads = fs.readFileSync(".local/research/valthyron-952/Valthyron952/resources/native950/object-navigation-950.tsv", "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
  let repaired = 0;
  for (const l of old) {
    const r = passages.find((r) => same(r.from, l) && r.from.id === l.id);
    await ground.loadAround(l.x, l.y);
    const loc = ground.map.near(l.x, l.y, l.plane, 0).find((o) => o.id === l.id), start = loc && approach(ground, loc);
    const lead = leads.find((s) => +s[0] === l.id && +s[4] === l.x && +s[5] === l.y && +s[6] === l.plane);
    const shifted = [0, 1, 2, 3].filter((p) => p !== l.plane && ground.map.near(l.x, l.y, p, 0).some((o) => o.id === l.id));
    const reason = lead?.some((v) => /legacy/i.test(v)) ? "UNRESOLVED: excluded legacy row; no independent wiki/map connection established" : lead?.[15] ? `UNRESOLVED: access requirement ${lead[15]} needs owning quest/content` : !loc ? `UNRESOLVED: absent on the stated collision plane${shifted.length ? `; present on plane ${shifted.join(", ")} (bridge shift)` : ""}` : !start ? "UNRESOLVED: no standable interaction tile" : "UNRESOLVED: no unique verified reciprocal endpoint; closed covers or quest access need content";
    if (r) repaired++;
    cases.push(`| ${l.id} ${l.name} | ${l.x},${l.y},${l.plane} | ${r ? `verified table: ${r.place}${r.oneWay ? "; one-way escape" : ""}` : reason} |`);
  }
  assert.equal(old.length, 66);
  fs.writeFileSync(".local/scratch/9113/dead-ends-66.md", cases.join("\n") + "\n");
  console.log(`Baseline ${all.length} climbable placements, ${missing.length} missing directions; ${accessible} locally approachable; ${fixed} now resolve. Of the 66 earlier cases: ${repaired} table repairs, ${66 - repaired} explicit unresolved reasons.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const checked = await checkPassages(); console.log(checked.join("\n")); console.log(`${checked.length} passage directions checked`);
  if (process.argv.includes("--audit")) await audit();
}
