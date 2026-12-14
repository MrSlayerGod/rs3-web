import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import type { Content } from "../content.ts";
import type { Player } from "../player.ts";
import { WINDOW_NUMBER } from "../screen.ts";

/** Config enum with the config struct of every big window; parameters with the struct of each tab, and of a tab with the interface of each part. */
const WINDOWS = 7699, TAB = 3448, TAB_COUNT = 6, PART = 3456, PART_STEP = 5, PART_COUNT = 5;
/** The varbit with the open tab of each window, from 1, as script 441 has them. */
const OPEN_TAB: Record<number, number> = {
  0: 18995, 1: 29607, 2: 18997, 3: 18998, 4: 18999, 5: 19000, 7: 19002, 8: 30609, 9: 19001, 13: 62195, 14: 14865, 15: 14866,
  16: 14867, 17: 14868, 18: 14869, 19: 14870, 20: 14871, 21: 14872, 22: 14873,
};
/** The tabs of either frame of the big window, with four children each. */
const TABS = ["1477:749", "1477:760"] as const, TAB_CHILDREN = 4, LAST_CHILD = 24;
/** Config enums from a button of the menu behind Esc to the number the ribbon has for a window, and from that to the big window's. */
const MENU = 13320, WINDOW_OF = 13321;

/** Tells a window what it needs once it is open; those without this run on what the player's variables say. */
const opened = new Map<number, (player: Player, tab: number) => void>();

/** Opens a big window on a tab, or on the one that was open last. */
export function openBigWindow(player: Player, number: number, tab = player.vars.bit(OPEN_TAB[number]) || 1) {
  const { screen, vars, world } = player, at = (struct: number, param: number) => Number(world.data.struct(struct)?.[param] ?? 0);
  const shown = at(Number(world.data.list(WINDOWS)?.get(number) ?? -1), TAB + tab - 1);
  if (!shown) return;
  if (player.trade) player.closeModals(); // it would go on unseen behind the window
  vars.setBit(WINDOW_NUMBER, number);
  vars.setBit(OPEN_TAB[number], tab);
  screen.openWindow(number, ...Array.from({ length: PART_COUNT }, (_, i) => at(shown, PART + i * PART_STEP)).filter((group) => group > 0));
  for (const tabs of TABS) screen.events(tabs, IfEvent.op(1), 0, LAST_CHILD);
  opened.get(number)?.(player, tab);
}
export const openFromMenu = (player: Player, button: number) => {
  const { data } = player.world, number = data.list(WINDOW_OF)?.get(Number(data.list(MENU)?.get(button) ?? -1));
  if (number !== undefined) openBigWindow(player, Number(number));
};

export function bigWindows(game: Content) {
  for (const tabs of TABS) game.onButton(tabs, (player, { child }) => {
    const tab = Math.floor((child ?? -1) / TAB_CHILDREN) + 1, number = player.vars.bit(WINDOW_NUMBER);
    if (player.screen.hasModal && number in OPEN_TAB && tab >= 1 && tab <= TAB_COUNT) openBigWindow(player, number, tab);
  });
}
export const onWindowOpened = (number: number, then: (player: Player, tab: number) => void) => opened.set(number, then);
