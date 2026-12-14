import { inside, type Area } from "../../content.ts";
import { component } from "../../components.ts";
import { PANELS, type PanelName } from "../../panels.ts";
import type { Player } from "../../player.ts";
import { hasTool, onToolbelt } from "../../toolbelt.ts";
import { pointAt, pointedAt, stopPointing } from "./arrow.ts";
import { isShown, showPanel } from "../guidePanel.ts";
import { Item } from "./ids.ts";
import { whatNext } from "./whatNext.ts";

/**
 * How far a player is in the tutorial, and everything that follows from it: windows, objective, arrow, what blinks.
 * The numbers of the steps are the game's own (docs/formats/tutorial.md); its scripts in the cache know them too.
 */
const STEP = 39917;
/** Varbit: 100 once the player has left the island. */
export const AFTER_TUTORIAL = 49044, LEFT = 100;
export const stepOf = (player: Player) => player.vars.bit(STEP);
export const inTutorial = (player: Player) => player.vars.bit(AFTER_TUTORIAL) !== LEFT;

const ISLAND: Area = { from: { x: 3744, y: 4192 }, to: { x: 3871, y: 4319 }, plane: 0 }, MINE: Area = { from: { x: 3648, y: 4288 }, to: { x: 3711, y: 4351 }, plane: 0 };
export const onIsland = (player: Player) => inside(ISLAND, player);
export const inMine = (player: Player) => inside(MINE, player);

/** Goes on with a step; its objectives follow each other, the last one stays. What points the way goes, unless it stays right. */
export function go(player: Player, step: number, ...objectives: number[]) {
  player.vars.setBit(STEP, step);
  for (const id of objectives) setObjective(player, id);
  const { arrow } = next(player), now = pointedAt(player);
  if (arrow?.x !== now?.x || arrow?.y !== now?.y) stopPointing(player);
  highlightItems(player, []);
  arrangeWindows(player);
}

/** A script that ends with showing what to do next, also when the player walks off halfway. */
export function guided<A extends unknown[]>(script: (player: Player, ...args: A) => unknown) {
  return async (player: Player, ...args: A) => { try { await script(player, ...args); } finally { guide(player); } };
}

/** What the player can do only later. The live game's own answer was not recorded. */
export function notYet(player: Player) { player.message("You can't do that yet. Follow the arrow, or talk to your tutor again."); }

/** Gives the items, or [item, amount], that the player does not have any more; returns whether one was missing. */
export function provide(player: Player, ...items: (number | [item: number, amount: number])[]) {
  const missing = items.map((i): [number, number] => (typeof i === "number" ? [i, 1] : i)).filter(([item]) => !hasTool(player, item));
  for (const [item, amount] of missing) player.give(item, amount);
  return missing.length > 0;
}

// --- the objective

/** Player variables: what the objectives window shows, and the objective in its third place; its lowest bits say what kind it is. */
const Objective = { current: 7124, tracked: 6901, path: 7123, redraw: 8740 }, GUIDANCE = 3;
/** Player variable: the windows with the paths' counters draw again when it changes. */
const REDRAW_COUNTER = 8731;
/** Varbits: how many objectives are done, and the last four with the newest first, each one higher than its number. */
const DONE_COUNT = 5161, LAST_DONE = [35407, 35408, 35409, 35410];

export const objectiveOf = ({ vars }: Player) => vars.get(Objective.current);
/** Shows another objective; the one before is done. */
export function setObjective({ vars }: Player, id: number) {
  const before = vars.get(Objective.current);
  if (id === before) return;
  vars.set(Objective.tracked, 0);
  vars.set(Objective.current, id);
  if (id) vars.set(Objective.tracked, GUIDANCE | (id << 9));
  vars.resend(Objective.redraw);
  if (!before) return;
  vars.setBit(DONE_COUNT, vars.bit(DONE_COUNT) + 1);
  const last = [before + 1, ...LAST_DONE.map((b) => vars.bit(b))];
  LAST_DONE.forEach((b, i) => vars.setBit(b, last[i]));
}
/** The counter behind the objective, such as (1/2): its varbit, and the variable that has the game's script draw it again. */
export function countObjective({ vars }: Player, counter: number, count: number) {
  vars.setBit(counter, count);
  vars.set(REDRAW_COUNTER, count);
}
export function stopObjectives(player: Player) {
  setObjective(player, 0);
  player.vars.set(Objective.path, 0);
}

// --- windows

const BRING_TO_FRONT = 8310;
/** The three varps with the locks of the tabs of big windows, a bit for each and nothing else (docs/formats/tutorial.md 2.8). */
const LOCKS = 3711, MORE_LOCKS = 4334, LAST_LOCKS = 12431, UNLOCKED = 64;
const LOCKED = { [LOCKS]: 1268908010, [MORE_LOCKS]: -276762650, [LAST_LOCKS]: 411 }, QUEST_LOCK = 19020;
export const unlockWindows = (player: Player) => player.vars.setAll({ [LOCKS]: UNLOCKED, [MORE_LOCKS]: 16777222, [LAST_LOCKS]: 0 });
/** The dragon has been, and all windows are there. */
export const allUnlocked = (player: Player) => player.vars.get(LOCKS) === UNLOCKED;
export function lockWindows(player: Player) {
  player.vars.setAll(LOCKED);
  if (stepOf(player) >= 42) player.vars.setBit(QUEST_LOCK, 0);
}

function windowsAt(player: Player): PanelName[] {
  const step = stepOf(player);
  if (allUnlocked(player)) return (Object.keys(PANELS) as PanelName[]).filter((name) => step < 98 || name !== "metrics");
  const given: [PanelName, boolean][] = [
    ["skills", step >= 10],
    ["backpack", step === 11 || step > 12 || onToolbelt(player, Item.net)], // 12 comes both before and after 11
    ["quests", step >= 42],
    // the mine and the village above it show everything for a moment
    ["worn", step === 48 || step >= 66],
    ["prayer", step === 48 || step === 72 || step >= 80],
    ["abilities", step === 48 || step === 72 || step >= 95],
  ];
  return ["achievements", ...given.flatMap(([name, has]) => (has ? [name] : []))];
}
/** Opens the windows the player has by now, or only these, and closes the others. */
export function arrangeWindows(player: Player, names = windowsAt(player)) {
  const { screen } = player;
  for (const name of Object.keys(PANELS) as PanelName[]) {
    const open = screen.isOpen(PANELS[name].open[0][1]), wanted = names.includes(name);
    if (wanted && !open) screen.openPanel(name);
    if (!wanted && open) screen.closePanel(name);
  }
}
/** Brings a window to the front. */
export function bringUp({ screen }: Player, name: PanelName) { screen.script(BRING_TO_FRONT, PANELS[name].window!); }

// --- what points the way

export const ARROW_SLOT = 3, MAP_LABEL = "Path objective";
/** Client variables with the backpack slots that blink, each followed by one for the slot number. */
const BLINKING = [1957, 1959], SLOTS = component("1473:4");

const next = (player: Player) => whatNext(player, stepOf(player), inMine(player));

/** Shows what to do now: the arrow, the items that blink and the panel. */
export function guide(player: Player) {
  if (!inTutorial(player)) return;
  const { arrow, items = [], panel } = next(player);
  if (arrow) pointAt(player, ARROW_SLOT, { plane: 0, ...arrow }, MAP_LABEL); else stopPointing(player);
  highlightItems(player, items);
  if (panel && !isShown(player, panel)) showPanel(player, panel);
}

function highlightItems(player: Player, items: readonly number[]) {
  BLINKING.forEach((id, i) => {
    const slot = items[i] === undefined ? -1 : player.backpack.slots.findIndex((s) => s?.id === items[i]);
    player.vars.setClient(id, slot < 0 ? -1 : SLOTS);
    player.vars.setClient(id + 1, slot);
  });
  if (items.length) bringUp(player, "backpack");
}
