import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import type { Content } from "../content.ts";

const RENDER = "1477:32", MAP = 1421, CONTROLS = 1422, MODAL = "1477:846", GAMEWORLD = 1482;
/** The window that asks before a teleport to a lodestone (lodestones.ts): the scripts fill and show it. */
const CONFIRM = 1612, CONFIRM_PLACE = "1422:77", YES = "1612:11", NUMBERS = 35;
const PLAYER_COORD = 674, FOCUS = 622, CLOSE = 8105;

export function worldMap(game: Content) {
  game.onButton("1465:11", (player, { option, child }) => {
    if (option !== 1 || child !== null || player.screen.isOpen(CONTROLS)) return;
    player.interrupt();
    const { screen, vars } = player, { x, y, plane } = player.instance?.home(player) ?? player; // a copy of a place is off the map
    const tile = (plane << 28) | (x << 14) | y;
    vars.setClient(PLAYER_COORD, tile);
    vars.setClient(FOCUS, tile);
    screen.open(RENDER, MAP);
    screen.openModal(CONTROLS, MODAL, () => {
      screen.script(CLOSE);
      screen.close(RENDER);
      vars.setClient(FOCUS, -1);
      vars.setClient(PLAYER_COORD, -1);
      screen.open(RENDER, GAMEWORLD);
    });
    screen.open(CONFIRM_PLACE, CONFIRM);
    screen.events(YES, IfEvent.op(1), 1, NUMBERS);
  });
  game.onButton("1422:112", (player, { option, child }) => {
    if (option === 1 && child === null) player.closeModals();
  });
}
