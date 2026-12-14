import type { Player } from "../../player.ts";

/** The game's script that shows a line over the screen for a moment. CAPTURE_VERIFIED: T613, T615, T627: with the text without its tags, and 1 for bad news. */
const SHOW_BANNER = 17050;
/** Says something in the chat window and over the screen. */
export function announce(player: Player, text: string, wrong = false) {
  player.message(text);
  player.screen.script(SHOW_BANNER, text.replace(/<[^>]*>/g, ""), Number(wrong));
}
