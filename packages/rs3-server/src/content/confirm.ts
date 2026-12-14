import type { Player } from "../player.ts";

const WINDOW = 847, PLACE = "1477:781", SET_UP = 3959, YES = "847:22", NO = "847:13";
/** The last numbers of the script: no second picture, two that were always 0, one that was always 1, and the number by which the window takes the keys. */
const REST = [-1, 0, 0, 1, 48];

/**
 * Asks in the game's own window; false for who says no, and the script ends for who closes it. `picture` is a sprite, `box` the text of the box to
 * tick (847:23 with a tick in it instead of 847:22 is not looked at yet). CAPTURE_VERIFIED (R13 T640, and once more without a picture).
 */
export async function confirm(player: Player, title: string, text: string, { yes = "Yes", no = "No", box = "", picture = -1 } = {}): Promise<boolean> {
  const { screen } = player;
  screen.openModal(WINDOW, PLACE);
  screen.script(SET_UP, title, text, yes, no, box, picture, ...REST);
  const { component } = await player.click(YES, NO);
  screen.close(PLACE);
  return component === YES;
}
