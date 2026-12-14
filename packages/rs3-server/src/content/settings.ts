import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import type { Content } from "../content.ts";
import type { Player } from "../player.ts";
import { onWindowOpened, openBigWindow } from "./bigWindows.ts";

/** The button in the menu behind Esc, and the number of the big window. */
const OPEN = "1433:15", SETTINGS = 9;
/** Variable with the chosen page. The window draws itself again when it comes, which it must once it has its size. */
const PAGE = 8172;
/**
 * The checkboxes and lists of a page. Their children are numbered in steps of 256 from 4096 by page, from 1. A config
 * enum has the database row of every page, whose column has the config structs of its settings in that order.
 */
const CONTROLS = { on: "365:19", first: 4096, perPage: 256 } as const, PAGES = 14569, PAGE_SETTINGS = 2;
/** Varbit: the minimap is round. It then has a panel with its ring and the button for the adventure guide. New accounts have it. */
export const ROUND_MAP = { varbit: 60446, place: "1465:7", group: 1319 } as const;
/**
 * The button for edit mode, where windows can be moved and resized, and the window whose scripts do that. Its children
 * of `save` are the layouts to save as; the scripts then do that with a layout's number, or leave without.
 */
const EDIT = "1433:22", EDIT_MODE = { place: "1477:857", group: 1475, save: "1475:48", close: "1475:20", layouts: 20 } as const;
/** The padlock on the ribbon, and the varbit that says windows are locked. */
const LOCK = { button: "1477:67", varbit: 19925 } as const;
const SAVE_LAYOUT = 8743, LEAVE_EDIT_MODE = 8745;

/** The settings window and edit mode, which the game's own scripts run. */
export function settings(game: Content) {
  game.onButton(OPEN, (player) => openBigWindow(player, SETTINGS));
  game.onButton(CONTROLS.on, (player, { child, item: entry }) => {
    const { vars, world: { data } } = player, at = (child ?? 0) - CONTROLS.first, page = data.list(PAGES)?.get(Math.floor(at / CONTROLS.perPage) + 1);
    const setting = data.column(Number(page ?? -1), PAGE_SETTINGS)[at % CONTROLS.perPage], varbit = data.settingVarbit(Number(setting ?? -1));
    if (varbit === undefined) return;
    const { from, to } = data.varbit(varbit)!, value = entry ?? 1 - vars.bit(varbit);
    if (value >= 0 && value < 2 ** (to - from + 1)) vars.setBit(varbit, value);
    if (varbit === ROUND_MAP.varbit) frameMap(player);
  });
  game.onEnter(frameMap);
  game.onCharacterMade(frameMap);
  game.onButton(LOCK.button, ({ vars }) => vars.setBit(LOCK.varbit, 1 - vars.bit(LOCK.varbit)));
  game.onButton(EDIT, (player) => {
    const { screen } = player;
    player.closeModals();
    screen.openModal(EDIT_MODE.group, EDIT_MODE.place);
    screen.events(EDIT_MODE.save, IfEvent.op(1), 0, EDIT_MODE.layouts);
  });
  game.onButton(EDIT_MODE.save, ({ screen }, { child }) => { if (child !== null) screen.script(SAVE_LAYOUT, child); });
  game.onButton(EDIT_MODE.close, ({ screen }) => screen.script(LEAVE_EDIT_MODE, 0));
  onWindowOpened(SETTINGS, ({ screen, vars, world }) => {
    screen.events(CONTROLS.on, IfEvent.op(1), CONTROLS.first, CONTROLS.first + (world.data.list(PAGES)?.size ?? 0) * CONTROLS.perPage);
    vars.resend(PAGE);
  });
}

function frameMap({ screen, vars }: Player) {
  const round = vars.bit(ROUND_MAP.varbit) === 1;
  if (round && !screen.isOpen(ROUND_MAP.group)) screen.open(ROUND_MAP.place, ROUND_MAP.group);
  if (!round && screen.isOpen(ROUND_MAP.group)) screen.close(ROUND_MAP.place);
}
