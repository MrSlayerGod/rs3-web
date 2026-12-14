import type { Content } from "../content.ts";
import type { Player } from "../player.ts";
import { TICK_MS } from "../world.ts";
import { hideLayer, showLayer, type Layer } from "./cutscene.ts";

const FILM: Layer = { place: "1477:789", group: 1197, number: 7 };
/** Scripts that get the window ready, with the number of the film and whether there is a button to skip it, and that give the keys back. */
const PREPARE = 17562, GIVE_KEYS_BACK = 17563;
/** The film that plays, -1 for none. */
const PLAYING = 10954;
/** Varbits that mute the music, the effects and the surroundings, each with the one that remembers that the film did it and not the player. */
const MUTES = [[38838, 53300], [38839, 53301], [38840, 53302]] as const;
/** The client may be this many ticks ahead of us, and as many behind before it goes on without it. */
const EARLY = 2, LATE = 5;

/**
 * Plays one of the game's films of pictures (docs/formats/films.md), which covers everything, and waits for its end: until the client
 * says so, or until it must be over. CAPTURE_VERIFIED for film 2, "Necromancy!" (R13 T919 to T1050). What comes
 * next belongs into the same tick, or the world is seen for a moment: `fade(player, -3, { force: true })`, or `black`'s kind of change.
 *
 * `skip` gives the player the game's own button to skip it. UNRESOLVED: whether the live game has that for some film; the recorded one had none.
 */
export async function film(player: Player, id: number, { skip = false } = {}) {
  const { screen, vars, world } = player, seconds = world.data.filmSeconds(id);
  if (seconds === undefined) throw new Error(`there is no film ${id}`);
  const ticks = Math.ceil((seconds * 1000) / TICK_MS - 0.01); // its times are not exact: 78.4000015
  const play = () => player.tidyAfter(async () => {
    for (const [mute, byFilm] of MUTES) if (!vars.bit(mute)) { vars.setBit(mute, 1); vars.setBit(byFilm, 1); }
    vars.set(PLAYING, id);
    showLayer(player, FILM);
    screen.script(PREPARE, id, Number(skip));
    const begun = world.now;
    let isOver = false;
    // too early is no player who has seen it
    player.filmEnded = (ended) => { isOver ||= ended === id && (skip || world.now >= begun + ticks - EARLY); };
    player.send({ type: "film_play", id });
    await player.until(() => isOver || world.now >= begun + ticks + LATE);
  }, () => {
    player.filmEnded = null;
    for (const [mute, byFilm] of MUTES) if (vars.bit(byFilm)) { vars.setBit(mute, 0); vars.setBit(byFilm, 0); }
    vars.set(PLAYING, -1);
    hideLayer(player, FILM);
    screen.script(GIVE_KEYS_BACK);
  });
  await (player.locked === "everything" ? play() : player.uninterrupted(play)); // a cutscene around it goes on uninterrupted
}

/** The mutes are saved and what remembers them is not. Nothing else sets them yet, so whoever comes back from a film that the server did not end hears everything again. */
export function films(game: Content) {
  game.onEnter(({ vars }) => { for (const [mute] of MUTES) vars.setBit(mute, 0); });
}
