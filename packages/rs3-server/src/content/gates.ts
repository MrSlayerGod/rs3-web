import type { Content } from "../content.ts";
import { openForAWhile } from "../passage.ts";

/**
 * The leaves of Varrock's castle wall gates, with the loc each one is while it stands open: the second stays what it is. The ordinary doors don't find them,
 * as the open ones say "Open" too. CAPTURE_VERIFIED at 3273,3428, recording R12: one click opens both, with the sound of a door, and they close 6 ticks
 * later by themselves without one. The live game puts a wall that is on the server only (loc 3550) where they were; who opened them walked through all the same, so there is none here.
 */
const OPEN = { 45853: 45854, 45855: 45855 }, OPEN_TICKS = 6;

export function gates(game: Content) {
  for (const id of Object.keys(OPEN).map(Number)) game.onLoc(id, "Open", (player, leaf) => openForAWhile(player, leaf, OPEN, OPEN_TICKS));
  game.onLoc(45854, "Open", () => {}); // is open, as is 45855 where `openForAWhile` put it
}
