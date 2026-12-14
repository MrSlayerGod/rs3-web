import fs from "node:fs";
import { RS3_SKILLS } from "../../../rs3-formats/src/itemStats.ts";
import { rollDrops, type DropRow } from "../../../rs3-mechanics/src/drops.ts";
import type { Player } from "../player.ts";

interface Definitions { records: { page: string; rows: DropRow[] }[]; npcs: Record<number, { page: string; rows: number[] }> }
const definitions: Definitions = JSON.parse(fs.readFileSync(new URL("../../../../data/rs3/wiki/drops.json", import.meta.url), "utf8"));
const pages = new Map(definitions.records.map((r) => [r.page, r.rows]));
/** Content owns its explicit drops. This is only the default when no such definition exists. */
export function loot(type: number, player: Player, random: () => number) {
  const npc = definitions.npcs[type];
  if (!npc) return [];
  const rows = npc.rows.map((i) => pages.get(npc.page)![i]);
  return rollDrops(rows, {
    totalLevel: RS3_SKILLS.reduce((sum, skill) => sum + player.skills.base(skill), 0),
    owns: (item) => [player.backpack, player.worn, player.bank].some((c) => c.has(item)),
    received: (item) => !!player.counters.get(`beginner-drop:${item}`),
    receivedNow: (item) => { player.counters.set(`beginner-drop:${item}`, 1); },
  }, random);
}
