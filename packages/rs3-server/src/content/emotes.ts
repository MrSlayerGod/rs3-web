import type { Content } from "../content.ts";

/**
 * What everybody can do from the start, in the order of the window's list (config enum 3874). The cache has their names
 * but not which animation belongs to each: these are the ones its tools call emote_2013_<name>, and emote_<name> for the
 * dances. CAPTURE_VERIFIED for the wave alone, of the tutorial's guide. What has to be unlocked is not here.
 */
const EMOTES: readonly number[] = [
  21979, 21980, 21981, 21984, 21983, 21985, 21986, 21987, 21988, 21989, 21990, // yes, no, bow, angry, think, wave, shrug, cheer, beckon, laugh, jump for joy
  21991, 866, 2106, 2107, 2108, 21992, 21995, 21994, 22000, 21997, 21993, // yawn, dance, jig, twirl, headbang, cry, blow kiss, panic, raspberry, clap, salute
];
const BOW = 2, BLOW_KISS = 17, CURTSY = 21982, KISS = 4418, OTHER = 2;

/** The window with emotes: the player does them and everyone near sees it. */
export function emotes(game: Content) {
  game.onButton("590:8", (player, { child, option }) => {
    const animation = child === null ? undefined : EMOTES[child];
    if (player.locked) return;
    if (animation === undefined) { player.message("You can't do that one here yet."); return; }
    if (player.enemy) { player.message("You can't do that while you are fighting."); return; }
    player.interrupt();
    // women see the curtsy first and the bow second (script 4717)
    player.animate(child === BOW && (option === OTHER) !== player.look.female ? CURTSY : animation);
    if (child === BLOW_KISS) player.graphic(KISS);
  });
}
