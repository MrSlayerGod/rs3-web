import type { Content } from "../content.ts";

/** Log Out and, for us the same, Exit to Lobby in the window that Esc opens. The player is saved and leaves as with any connection that ends. */
export function session(game: Content) {
  for (const button of ["1433:86", "1433:69"] as const) game.onButton(button, (player) => player.session.loggedOut());
}
