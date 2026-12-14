import type { ComponentName } from "./components.ts";

/**
 * The panels of the game screen, as the live game opens them for a player who enters.
 * Read off a recording of the live game; numbers are places in the game screen (group 1477) and interface groups.
 */
export interface Panel {
  /** number of its window, for the game's script that says whether the player can use it yet */
  window?: number;
  open: [place: ComponentName, group: number][];
  /** what may be done with a component's children `from` to `to` (-1: itself), as bits of IfEvent */
  events?: [on: ComponentName, from: number, to: number, events: number][];
  /** scripts that fill it, run before its window becomes usable */
  scripts?: number[];
}

/** Lists that scripts make per section number their children in steps of 256 from 4096, after the first section. */
const sections = (on: ComponentName, count: number, last: number, events: number): Panel["events"] =>
  Array.from({ length: count }, (_, i) => { const first = i && 4096 + (i - 1) * 256; return [on, first, first + last, events]; });
/** The five chat windows besides the main one are alike. */
const chat = (place: ComponentName, group: number, lines: number, buttons: number, tabs: number, menu: number): Panel =>
  ({ open: [[place, group]], events: [[`${group}:${lines}`, 0, 99, 0x700], [`${group}:${buttons}`, 0, 11, 0x7e], [`${group}:${tabs}`, 0, 7, 0x7e], [`${group}:${menu}`, 0, 2, 0x2]] });
/** Books of abilities: their buttons, then the filters at the top. */
const abilities = (group: number, buttons: number, filters = 7): Panel["events"] => [[`${group}:1`, 0, 266, buttons], [`${group}:${filters}`, 7, 16, 0x2]];

const panels = <N extends string>(all: Record<N, Panel>) => all;

/** The windows a player can have or not have, e.g. while the tutorial has not come to them. */
export const PANELS = panels({
  skills: { window: 0, open: [["1477:302", 1466]], events: [["1466:7", 0, 29, 0x1e]] },
  backpack: {
    window: 2, open: [["1477:105", 1473]],
    events: [["1473:5", -1, -1, 0x200000], ["1473:5", 0, 27, 0xeb7d8e], ["1473:21", 0, 17, 0x58e], ...sections("1473:10", 7, 1, 0x2007fe)!],
  },
  worn: { window: 3, open: [["1477:116", 1464]], events: [...sections("1464:20", 5, 1, 0x7fe)!, ["1464:15", 0, 18, 0xa407fe]] },
  prayer: { window: 4, open: [["1477:138", 1458]], events: [["1458:41", 0, 45, 0x800002]] },
  abilities: {
    window: 5, open: [["1477:171", 1617], ["1617:6", 1461], ["1617:4", 1460], ["1617:5", 1452], ["1617:7", 1219], ["1617:8", 1883]],
    events: [
      ["1617:0", 0, 39, 0x2], ...abilities(1461, 0x9d7c4e)!, ...abilities(1460, 0x9d7c06, 5)!, ...abilities(1452, 0x9d7c06)!,
      ...abilities(1219, 0x9d7c06)!, ...abilities(1883, 0x9d7c06)!, ["1461:7", 7, 10, 0x17802], ["1219:7", 7, 10, 0x17802], ["1883:7", 7, 10, 0x17802],
    ],
  },
  combatSettings: { window: 48, open: [["1477:558", 1503]], events: [["1503:63", -1, -1, 0x2], ["1503:67", -1, -1, 0x2]], scripts: [3407] },
  friends: { window: 14, open: [["1477:503", 550]], events: [["550:9", 0, 500, 0x7fe], ["550:53", 0, 500, 0x6]] },
  friendsChat: { window: 15, open: [["1477:580", 1427]], events: [["1427:31", 0, 600, 0x410]] },
  clan: { window: 16, open: [["1477:514", 1110]], events: [["1110:30", 0, 200, 0x2], ["1110:87", 0, 600, 0x2], ["1110:85", 0, 600, 0x410], ["1110:41", 0, 600, 0x410]] },
  emotes: { window: 9, open: [["1477:411", 590]], events: [["590:8", 0, 229, 0x6]] }, // [I]: no recording has its events
  music: { window: 10, open: [["1477:313", 1416]], events: [["1416:19", 0, 3259, 0x3e], ["1416:21", 0, 99, 0x240026], ["1416:21", 100, 199, 0x4], ["1416:21", 200, 200, 0x200000]] },
  notes: { window: 11, open: [["1477:547", 1417]], events: [...sections("1417:9", 30, 0, 0x28001e)!, ...sections("1417:14", 3, 1, 0x2007fe)!] },
  group: { window: 27, open: [["1477:525", 1519]] },
  metrics: { window: 28, open: [["1477:345", 1588]] },
  dropLog: { window: 29, open: [["1477:356", 1678], ["1678:17", 1622]] },
  graph: { window: 30, open: [["1477:367", 1732]], events: [["1732:41", 0, 32, 0x2]] },
  quests: { window: 31, open: [["1477:378", 190]], events: [["190:7", 0, 375, 0xe]] },
  achievements: { window: 32, open: [["1477:389", 1854]], events: [["1854:8", 0, 1, 0x2], ...sections("1854:14", 3, 1, 0x2007fe)!, ...sections("1854:9", 6, 37, 0x442)!] },
  plugins: { window: 47, open: [["1477:591", 1623]], events: sections("1623:11", 3, 1, 0x2007fe) },
  hero: { window: 49, open: [["1477:569", 1656]] },
});
export type PanelName = keyof typeof PANELS;

export const ACTION_SLOTS = [66, 79, 92, 105, 118, 131, 144, 157, 170, 183, 196, 209, 222, 235];
/** The rest of the game screen, which everybody always has. */
export const ALWAYS: Panel[] = [
  { open: [["1477:32", 1482]] },
  { open: [], scripts: [21138] }, // before the ribbon
  { // the ribbon with buttons that open windows
    open: [["1477:66", 1431], ["1477:726", 568]],
    events: [["1477:67", 1, 1, 0x2], ["1431:0", 0, 52, 0x6], ["568:5", 0, 52, 0x6], ["1431:0", 18, 18, 0x3e], ["568:5", 18, 18, 0x3e]],
  },
  { open: [["1477:97", 1465], ["1477:98", 1919]], events: [["1477:101", 1, 1, 0x6], ["1465:19", -1, -1, 0x800000]] }, // minimap and compass; a round one also gets 1319 (content/settings.ts)
  { // action bar
    open: [["1477:72", 1430]],
    events: [
      ["1477:73", 1, 1, 0x4], ["1430:66", -1, -1, 0xab7ffe], ["1430:69", -1, -1, 0xab7ffe],
      ...ACTION_SLOTS.slice(1).flatMap((s): NonNullable<Panel["events"]> => [[`1430:${s}`, -1, -1, 0x200400], [`1430:${s + 3}`, -1, -1, 0x200400]]),
      ["1430:19", -1, -1, 0x800000], ["1430:13", -1, -1, 0x840006], ["1430:26", -1, -1, 0x800000], ["1430:18", -1, -1, 0x7fe], ["1430:59", -1, -1, 0x840002],
      ["1430:261", -1, -1, 0x7c0], ["1430:260", -1, -1, 0x7c0], ["1430:259", -1, -1, 0x7c0], ["1430:258", -1, -1, 0x1c0], ["1430:38", -1, -1, 0x2],
    ],
    scripts: [15997],
  },
  { open: [["1477:851", 1433]], events: [["1433:6", 0, 7, 0x2]] }, // menu behind Esc
  chat("1477:422", 137, 86, 62, 65, 59), chat("1477:433", 1467, 192, 180, 183, 185), chat("1477:443", 1472, 193, 187, 190, 192),
  chat("1477:453", 1471, 193, 181, 184, 186), chat("1477:463", 1470, 193, 181, 184, 186), chat("1477:473", 464, 193, 181, 184, 186),
  chat("1477:483", 1529, 192, 180, 183, 185),
  { open: [["1477:675", 182]], events: [["182:0", 0, 99, 0x300]] }, // private messages
  { open: [["1477:661", 745], ["1477:644", 284], ["1477:640", 291]] }, // status, buffs, debuffs
  { open: [["1477:695", 1213], ["1477:750", 1448], ["1477:860", 1488], ["1477:44", 994], ["1477:959", 1847]], events: [["1477:752", 0, 1, 0x2], ["1477:763", 0, 1, 0x2], ["1477:959", 0, 0, 0x2]] },
];
/** Windows of things we don't have; without this they show empty. */
export const HIDDEN_WINDOWS = [12, 41, 45, 46, 1025];
