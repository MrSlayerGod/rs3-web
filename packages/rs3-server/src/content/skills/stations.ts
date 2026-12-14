import { definitions } from "../../definitions.ts";
import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";

/** Where metal is worked. `for`: the items made there: 0 the ordinary ones, 1 burial armour, 2 barbarian spears, 4 dragonkin, 5 Imcando. */
interface Station { kind: "furnace" | "anvil" | "forge"; for: number; locs: number[] }
const STATIONS = definitions<Station>("mechanics/smithing-stations"), byLoc = new Map(STATIONS.flatMap((s) => s.locs.map((loc) => [loc, s] as const)));

export const stationsOf = (kind: Station["kind"]) => STATIONS.filter((s) => s.kind === kind).flatMap((s) => s.locs);
export const ALL_STATIONS = [...byLoc.keys()];
export const isFurnace = (loc: number) => byLoc.get(loc)?.kind === "furnace";

/** Varp: the loc whose window is open. Client script 2646 compares its kind with what an item asks for. */
export const WORKED_AT = 8334;
/** The items that can be made at a loc. One that is not listed, as in the tutorial, is an ordinary one. */
export const worksOn = (loc: number) => byLoc.get(loc)?.for ?? 0;
/** The needs of recipes that the place answers. DOCUMENTED: client scripts 7163 and 2646. The others (masterwork, dragonkin, Imcando ...) are not known and stay refused. */
const NEEDS: Record<number, number> = { 187: 0, 188: 1, 190: 2 }, MANY_THINGS = 62;

export function stations(game: Content) {
  for (const [need, kind] of Object.entries(NEEDS)) game.unlock(MANY_THINGS, Number(need), ({ vars }: Player) => vars.get(WORKED_AT) > 0 && worksOn(vars.get(WORKED_AT)) === kind);
}
