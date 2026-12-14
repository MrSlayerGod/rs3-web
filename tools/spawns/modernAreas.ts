// The list of NPCs of the City of Um, Anachronia, Menaphos and the dig sites (.local/spawns/modern-areas.txt): pins of the
// RuneScape Wiki that ValthyronRS3/952 put together (modern-area-npcs-950.tsv) for a server that can't place shells, so it has their children instead.
import type { Spawn } from "./npcs.ts";
import { faceOf, fights, stays } from "./npcs.ts";

/** The shell that belongs there, from the id that the wiki's pin has; where there are several, in the order of the list. Each shows its NPC to whom it is there for, or somebody else at that place. */
const SHELLS: Record<number, number | number[]> = {
  1925: 1924, 2300: 2299, 13119: 13109, 13130: 13121, 13131: 13122, 13142: 13133, 13143: 13134, 13154: 13145, 13155: 13146, 15910: 24653, 21822: 21821, 22942: 22966, 22946: 22967,
  24406: 24405, 24643: 24641, 24647: 24648, 24659: 24658, 24664: [24662, 24667], 24666: 24661, 24775: 24774, 26399: 26398, 26402: 26400, 26406: 26405, 26408: 26407, 26410: 26409,
  26412: 26411, 26414: 26413, 26417: 26416, 26419: 26418, 26421: 26420, 26423: 26422, 26425: 26424, 26427: 26426, 26429: 26428, 26843: 26923, 26931: 26929, 26933: 26927, 26934: 26928,
  26983: [26975, 26976, 26977, 26978, 26979, 26980], 26984: [26981, 26982], 26993: 26994, 26995: 26996, 28973: 28972, 30170: 30291, 30183: 30182, 30186: 30185, 30190: 30189,
  30194: 30193, 30204: 30203, 30259: 30290, 30294: 30293, 30297: 30296, 30299: 30298, 30310: 30309, 30312: 30311, 30316: 30315, 30318: 30317, 30324: 30323, 30326: 30325,
  30337: [30329, 30330, 30331, 30332, 30333, 30334, 30335, 30336], 30340: 30339, 30342: 30341, 30344: 30343, 30346: 30345, 30348: 30347, 30350: 30349, 30352: 30351, 30356: 30355,
  30386: 30385, 30387: 24726, 30389: 30388, 30391: 30390, 30396: 30395, 30400: 30399, 30402: 30401, 30404: 30403, 30406: 30405, 30408: 30407, 30410: 30409, 30412: 30411, 30414: 30413,
  30799: 20629, 30801: 30800,
};
/** One who buys now and then under a wrong id; two guards of a quest's end; one taken out on 2 December 2026, and one when Archaeology came; a quest's Wise Old Man. */
const NOT_THERE = new Set(["26548 5201,2372", "24495 2151,6940", "24495 2151,6946", "24763 3224,2729", "26381 3325,3381", "2567 2953,3224"]);
/** What the same pins have and the list does not: who buys animals, the Giles that a newcomer sees, and Galgalar. */
const FORGOTTEN: Spawn[] = [[26728, 5201, 2372], [26403, 5426, 2339], [28970, 5211, 2358]].map(([id, x, y]) => ({ id, x, y, plane: 0, walk: 0, face: faceOf(id) }));
/** Of the wiki's pins in these areas only these belong besides the list: the shops, smith and bank of Um and the trolls below it, crocodiles and skillchompas by Menaphos. The others are there for a quest, a tutorial or an event. */
export const FORGOTTEN_PINS = new Set([30257, 30303, 30304, 30306, 30308, 30425, 30426, 1993, 19443]);
/** How far a creature goes that its maker left standing, though it can walk: as far as their others. */
const CREATURE_WALK = 2;

/** Lines of `npcId x y plane wanderRadius name area`, and `#` before remarks. */
export function readModernAreas(text: string): (Spawn & { area: string })[] {
  const used = new Map<number, number>();
  const rows = text.split(/\r?\n/).filter((l) => l && !l.startsWith("#")).flatMap((line) => {
    const [npc, x, y, plane, radius, , area] = line.split("\t"), id = Number(npc), nth = used.get(id) ?? 0, shell = [SHELLS[id] ?? id].flat();
    if (NOT_THERE.has(`${id} ${x},${y}`)) return [];
    used.set(id, nth + 1);
    const placed = shell[nth % shell.length], walk = stays(id) ? 0 : Number(radius) || (fights(id) ? CREATURE_WALK : 0);
    return [{ id: placed, x: Number(x), y: Number(y), plane: Number(plane), walk, face: faceOf(placed) ?? faceOf(id), area }];
  });
  return [...rows, ...FORGOTTEN.map((s) => ({ ...s, area: "anachronia" }))];
}
