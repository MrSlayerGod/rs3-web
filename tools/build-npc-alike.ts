// Monsters for which the wiki has no life points, but has them for others of the same name and combat level, all the
// same: "this id is like that one", for data/rs3/wiki/npc-life-points-alike.json. Run it after tools/fetch-wiki-npc-lp.ts.
//
// Usage: node tools/build-npc-alike.ts
import fs from "node:fs";
import type { MonsterFacts } from "../packages/rs3-server/src/npcStats.ts";
import { fighters, nameOf, typeOf } from "./spawns/npcs.ts";

const { lifePoints } = JSON.parse(fs.readFileSync("data/rs3/wiki/npc-life-points.json", "utf8")) as { lifePoints: Record<string, MonsterFacts> };
const kind = (id: number) => `${nameOf(id)} ${typeOf(id)?.combat ?? 0}`;
const known = Map.groupBy(Object.keys(lifePoints).map(Number), kind);
const alike: string[] = [];
for (const id of fighters()) {
  const others = known.get(kind(id));
  if (!lifePoints[id] && others && new Set(others.map((o) => lifePoints[o].lp)).size === 1) alike.push(`"${id}": ${others[0]}`);
}
const source = "Derived: the same name and combat level in the cache as NPCs of npc-life-points.json, which all have the same life points. RuneScape Wiki (https://runescape.wiki), CC BY-NC-SA 3.0, see NOTICE.txt";
fs.writeFileSync("data/rs3/wiki/npc-life-points-alike.json", `{\n"_source": ${JSON.stringify(source)},\n"alike": {\n${alike.join(",\n")}\n}\n}\n`);
console.log(`${alike.length} monsters like others`);
