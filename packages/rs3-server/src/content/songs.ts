import type { Tile } from "../actor.ts";
import type { Content } from "../content.ts";
import { definitions } from "../definitions.ts";
import type { SongPlace } from "../songs.ts";

/** A place has either map squares or an area, on every plane. */
interface Place { name: string; songs: number[]; also?: number[]; squares?: [x: number, y: number][]; area?: { from: { x: number; y: number }; to: { x: number; y: number } } }

/** CAPTURE_VERIFIED: the songs a new account knows on the tutorial island, 202 of them, as the variables that hold them (recording R03, T1). */
const KNOWN: Record<number, number> = {
  37: 8520225, 38: -1877901304, 39: 638582784, 40: 411264, 41: -2017034232, 42: -771718037, 43: 272, 45: 2, 46: 1342177280, 47: 1076953098, 48: 34079488, 49: 406847490, 51: -2013251072, 52: 536870916,
  53: 2532, 54: 2048, 55: 67633152, 56: 67174408, 57: 1024, 58: 25165824, 59: -2147016704, 60: 2051, 61: 65535, 62: 65535, 63: 65535, 65: 100673544, 66: 393216, 67: 40632322, 68: 256, 70: 1536,
  3551: 184614656, 4263: 16777728, 5019: 1103102976, 5868: 268502912, 6448: 163840, 6920: 256, 7035: 260128768, 7923: 33554432, 8282: 2048, 8661: 8192, 9681: 65536, 10620: -536444928, 11995: 264,
};

/** The songs of places (songs.ts), from data/rs3/mechanics/songs.json: those that were recorded. UNRESOLVED: what the buttons of the music window do. */
export function songs(game: Content) {
  const places = definitions<Place>("mechanics/songs").map((place) => ({ ...place, own: !!place.area })), squares = new Map<string, SongPlace>();
  for (const place of places) for (const [x, y] of place.squares ?? []) squares.set(`${x},${y}`, place);
  const areas = places.filter((place) => place.area);
  game.songsAt = ({ x, y }: Tile) => areas.find(({ area }) => x >= area!.from.x && x <= area!.to.x && y >= area!.from.y && y <= area!.to.y) ?? squares.get(`${x >> 6},${y >> 6}`);
  game.onDefaults(({ vars }) => vars.setAll(KNOWN)); // who was here before there were songs has them too: nothing is saved of these variables yet
  game.onEnter((player) => player.songs.begin());
}
