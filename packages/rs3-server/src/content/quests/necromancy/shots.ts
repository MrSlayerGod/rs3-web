import { leaning, PLAYER_VIEW, tile, VIEWS, type Shot } from "../../cutscene.ts";

// Where the camera stands in "Necromancy!", on the map; `shotIn` brings a shot into a copy of it. CAPTURE_VERIFIED
// (R13): every one is a cut, and comes in the tick of the click that brings the next page.

const { wide, mid, narrow } = VIEWS;
type Point = readonly [x: number, y: number, height: number];
/** In tiles, heights in 1/512 above the sea. */
const shot = (view: number, [x, y, height]: Point, [toX, toY, toHeight]: Point): Shot =>
  ({ view, place: { x: x * 512, y: y * 512, height }, target: { x: toX * 512, y: toY * 512, height: toHeight } });

/** The scenes at the ritual site of the City of Um, on plane 1. */
export const SCENES = {
  site: shot(wide, [1039.5, 1763.5, 8400], [1036.5, 1785.5, 7400]),
  death: shot(narrow, [1035.5, 1769.5, 8400], [1046.5, 1761.5, 8000]),
  rasial: shot(narrow, [1038.5, 1781.5, 7000], [1038.5, 1789.5, 8500]),
  fromEast: shot(wide, [1056.5, 1776.5, 8500], [1024.5, 1776.5, 8500]),
  fromNorth: shot(wide, [1035.5, 1772.5, 7800], [1043.5, 1762.5, 7800]),
  newcomers: shot(wide, [1048.5, 1776.5, 9000], [1064.5, 1776.5, 8000]),
  gathered: shot(narrow, [1046.5, 1781.5, 8400], [1040.5, 1769.5, 7400]),
  afterRitual: shot(narrow, [1044.5, 1782.5, 8400], [1038.5, 1770.5, 7400]),
  well: shot(narrow, [1038.5, 1776.5, 8200], [1038.5, 1790.5, 7800]),
  atWell: shot(wide, [1039.5, 1778.5, 7800], [1037.5, 1788.5, 7400]),
  trolls: shot(mid, [1038.5, 1782.5, 8800], [1038.5, 1766.5, 8000]),
} satisfies Record<string, Shot>;

/** Shots by tile keep the player's own view, and never look down less than 22.5 degrees; the grounds are from the map. */
const onTiles = (place: ReturnType<typeof tile>, target: ReturnType<typeof tile>) => leaning({ place, target, view: PLAYER_VIEW });
/** Death's sword beside the portal at Draynor. */
export const SWORD = onTiles(tile(3103, 3307, 448, 500), tile(3103, 3312, 448, 250));
/** What is explained of the ritual site: the pedestal, a glyph, a light. */
export const EXPLAINED = {
  pedestal: onTiles(tile(1038, 1773, 6816, 500), tile(1038, 1776, 6784, 0)),
  glyph: onTiles(tile(1037, 1771, 6912, 200), tile(1037, 1774, 6784, 0)),
  light: onTiles(tile(1037, 1772, 6880, 200), tile(1037, 1775, 6784, 0)),
};
/** The stops of the tour through the city, by the row of their text, in order; it ends with the first one again (row 7709). The player keeps varp 1114 as it is here. */
export const TOUR = [
  { row: 7707, player: { x: 1088, y: 1768 }, shot: onTiles(tile(1090, 1776, 5760, 650), tile(1108, 1776, 3856, 650)) },
  { row: 7711, player: { x: 1099, y: 1776 }, shot: onTiles(tile(1097, 1786, 3864, 650), tile(1095, 1797, 4064, 650)) },
  { row: 7713, player: { x: 1077, y: 1725 }, shot: onTiles(tile(1070, 1724, 320, 450), tile(1064, 1726, 320, 400)) },
  { row: 7715, player: { x: 1133, y: 1720 }, shot: onTiles(tile(1133, 1728, 3520, 850), tile(1140, 1731, 3840, 850)) },
  { row: 7717, player: { x: 1121, y: 1729 }, shot: onTiles(tile(1119, 1707, 0, 1400), tile(1130, 1707, 1600, 1100)) },
] as const;
