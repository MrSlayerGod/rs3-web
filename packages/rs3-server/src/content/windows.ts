import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import { nameOf } from "../components.ts";
import type { Content } from "../content.ts";

/** Config enum with the config struct of every window of the game screen, by its number, and the struct's parts of one. */
const WINDOWS = 7716, Part = { window: 3503, border: 3506, close: 3507 };
/** Windows from this number on lie over the game; nothing can be dropped on them, except on the extra action bars. */
const OVERLAYS = 1005, ACTION_BARS = [1032, 1033, 1034, 1035];
/** The children of a border that a window is moved and resized by: its edges and corners, and its title. */
const HANDLES = [[0, 7], [11, 13]], DRAG_WITHIN_GAME = 3 << 18;
/** The varbit that keeps every window at its fixed place, and the script that arranges windows as one of the layouts, here the player's own. */
const CLASSIC = 27169, ARRANGE = 20347, OWN_LAYOUT = 8;

/** Windows can be moved, resized and closed; the game's own scripts do that, and say when. */
export function windows(game: Content) {
  game.onEnter(({ screen, vars, world }) => {
    for (const [number, struct] of world.data.list(WINDOWS) ?? []) {
      const parts = world.data.struct(Number(struct)) ?? {}, part = (param: number) => param in parts ? nameOf(Number(parts[param])) : undefined;
      const window = part(Part.window), border = part(Part.border), close = part(Part.close);
      if (border) for (const [from, to] of HANDLES) screen.events(border, DRAG_WITHIN_GAME | IfEvent.DragRoot, from, to);
      if (window && (number < OVERLAYS || ACTION_BARS.includes(number))) screen.events(window, IfEvent.DragTarget);
      if (close) screen.events(close, IfEvent.op(1), 0, 1);
    }
    if (!vars.bit(CLASSIC)) screen.script(ARRANGE, OWN_LAYOUT);
  });
}
