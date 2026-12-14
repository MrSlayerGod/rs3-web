import type { Tile } from "../../../actor.ts";
import type { Spawn } from "../../../npc.ts";

// Where everything of "Necromancy!" is, as on the map; `run.place.at` brings it into the player's copy. CAPTURE_VERIFIED unless it says [I].

export const Person = { sword: 30250, seatedDeath: 30252, death: 30253, rasial: 30254, hermod: 30255, lupe: 30256, sostratus: 30257, malignius: 30258, ted: 30259, trolls: [30260, 30261] } as const;
export const Item = { bones: 55243, deathGuard: 55502, lantern: 55503, ectoplasm: 55336 } as const;
export const Loc = { portal: 127139, /** back to Draynor */ wayOut: 127269, pedestal: 127375, platform: 127314, questPlatform: 127224 } as const;
const SOUTH = 0, WEST = 4096, NORTH = 8192;
const onSite = (x: number, y: number): Tile => ({ x, y, plane: 1 });

/** Before the portal at Draynor. Also where one is again who leaves in the middle [I]. */
export const PORTAL: Tile = { x: 3104, y: 3311, plane: 0 };
/** In the city itself: where the quest leaves the player, and [I] where the portal leads afterwards, as no recording goes through it. */
export const CITY = onSite(1038, 1760);

/** Death's office, with two doors and a way out that can't be used now. */
export const OFFICE = {
  player: { x: 414, y: 674, plane: 0 }, death: { id: Person.seatedDeath, x: 413, y: 679, plane: 0, angle: SOUTH },
  locs: [{ id: 127392, x: 406, y: 677, plane: 0 }, { id: 104629, x: 412, y: 684, plane: 0 }, { id: 127226, x: 422, y: 677, plane: 0 }],
} as const;

/** The ritual site: where the player stands in the scenes, at what is explained, and at the well. */
export const AT = { first: onSite(1040, 1769), platform: onSite(1038, 1770), pedestal: onSite(1038, 1774), well: onSite(1038, 1782), ted: onSite(1037, 1782) } as const;
/** A step or two nearer to who speaks, for who worked on the far side. */
export const NEARER = onSite(1037, 1776);
export const PEDESTAL = onSite(1038, 1776), WELL = onSite(1038, 1788);
/** What the copy has not, and what it has besides the map. The last one can't be seen: nobody gets past it. */
export const SITE = { gone: [{ id: 127318, ...onSite(1032, 1763) }, { id: 127317, ...onSite(1033, 1762) }, { id: 5657, ...onSite(1035, 1763) }], wall: { id: 127223, ...onSite(1062, 1775) } };
/** Where the spots for glyphs and lights are, from 30501 and from 30512 on. */
const GLYPHS = [[1036, 1776], [1038, 1778], [1040, 1776], [1037, 1774], [1039, 1774], [1036, 1778], [1040, 1778], [1035, 1779], [1041, 1779], [1035, 1773], [1041, 1773]];
const LIGHTS = [[1037, 1777], [1039, 1777], [1037, 1775], [1039, 1775], [1034, 1776], [1042, 1776], [1037, 1772], [1038, 1780], [1039, 1772], [1038, 1779]];
const spots = (first: number, tiles: number[][]): Spawn[] => tiles.map(([x, y], i) => ({ id: first + i, ...onSite(x, y), angle: NORTH }));
export const SPOTS: readonly Spawn[] = [...spots(30501, GLYPHS), ...spots(30512, LIGHTS)];

const someone = (id: number, x: number, y: number, angle: number): Spawn => ({ id, ...onSite(x, y), angle });
const death = someone(Person.death, 1037, 1765, NORTH), sostratus = (angle: number) => someone(Person.sostratus, 1040, 1766, angle);
/** Who stands where, in each part. */
export const CAST = {
  rasial: [death, someone(Person.hermod, 1034, 1777, SOUTH), someone(Person.rasial, 1038, 1785, SOUTH)],
  newcomers: [death, someone(Person.lupe, 1066, 1776, WEST), someone(Person.sostratus, 1067, 1777, WEST)],
  gathered: [death, someone(Person.lupe, 1042, 1767, 2048), sostratus(WEST)],
  ritual: [death, someone(Person.malignius, 1036, 1767, NORTH), someone(Person.lupe, 1042, 1767, NORTH), sostratus(NORTH)],
  well: [death, someone(Person.malignius, 1036, 1783, 10240), someone(Person.ted, 1038, 1785, SOUTH), someone(Person.lupe, 1040, 1783, 6144), sostratus(NORTH)],
  fight: [death, someone(Person.malignius, 1036, 1783, SOUTH), someone(Person.ted, 1038, 1785, SOUTH), someone(Person.lupe, 1040, 1783, SOUTH), sostratus(NORTH)],
  farewell: [death, someone(Person.malignius, 1036, 1767, 14336), someone(Person.ted, 1035, 1769, SOUTH), someone(Person.lupe, 1042, 1767, 2048), sostratus(WEST)],
} satisfies Record<string, readonly Spawn[]>;
/** He comes by magic, against his will. */
export const MALIGNIUS_COMES = someone(Person.malignius, 1036, 1767, 10240), TED_COMES = someone(Person.ted, 1038, 1785, SOUTH);
export const NEWCOMERS_GO = { [Person.lupe]: onSite(1065, 1776), [Person.sostratus]: onSite(1065, 1777) };
export const TROLLS: readonly Spawn[] = [someone(Person.trolls[0], 1040, 1769, NORTH), someone(Person.trolls[1], 1034, 1769, NORTH)];
export { NORTH };
