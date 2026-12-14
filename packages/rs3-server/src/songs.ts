import type { Tile } from "./actor.ts";
import type { ComponentName } from "./components.ts";
import type { Player } from "./player.ts";

/** The piece of music without a sound, a minute long, the song in the list that stands for it, and how the window names it. */
export const SILENCE = 2167;
const SILENT_SONG = 523, NO_NAME = " ";
/** How loud a song is that the cache says nothing of, and the minute of silence between two songs of a place. */
const VOLUME = 150, PAUSE_VOLUME = 255;
/** Config enums by the number of a song: its name, its piece of music and its volume. CAPTURE_VERIFIED: they give every song of 15 recordings as it was sent. */
const NAMES = 1345, TRACKS = 1351, VOLUMES = 9923;
/** Varbits: the song that plays; whether the place has one to itself, and which; a film plays. */
const PLAYING = 202, HAS_OWN = 204, OWN = 205, FILM = 207;
/** Where the two forms of the music window name the song. */
const NAMED_IN = { 1416: "1416:7", 187: "187:6" } as const satisfies Record<number, ComponentName>;
/** The varps with a bit for each song that is unlocked, 32 in each (script 837); those of the 28th bank are unlocked for everybody. */
const BANKS = [...Array.from({ length: 27 }, (_, i) => 37 + i), null, ...Array.from({ length: 8 }, (_, i) => 64 + i), 3551, 3691, 4263, 5019, 5868, 6221, 6448, 6920, 7035, 7923, 8282, 8661, 9681, 10620, 11995];

/** The songs of a place, by their numbers in the list, and those that `also` play there for who has them, though one does not get them there; with `own` it has one to itself, as the Fort does. */
export interface SongPlace { songs: readonly number[]; also?: readonly number[]; own?: boolean }
interface Playing { track: number; volume: number }

/**
 * What a player hears. CAPTURE_VERIFIED: a place has some songs. Who comes there unlocks them one tick later, and one of
 * them begins, unless one of them plays already. A song plays once: the only one of a place begins again at its end, and
 * where there are several a minute of silence comes first. The client says when a song is over.
 *
 * UNRESOLVED: once, in R11, the song did not change at the fort, neither by the lodestone nor by the gate, though
 * the place was named on the tick it was entered: the old one went on to its end. R12 changed at once, also to
 * songs known before. Nothing sent tells the two apart, so here it always changes at once.
 *
 * What a script plays goes before that: until the player comes to the next place, or with `playHere` as long as it says.
 */
export class Songs {
  private readonly player: Player;
  private now: Playing = { track: SILENCE, volume: VOLUME };
  /** its number in the list; in the pause after a song still that of the song */
  private song: number | undefined;
  private title = NO_NAME;
  /** what a script plays for as long as the player is somewhere, and what there was before */
  private scene: { here(): boolean; before: Playing } | null = null;
  /** the last place with songs they came to, and the tick in which that counts */
  private place: SongPlace | undefined;
  private due = 0;
  /** where they were when a script chose the song; null when no script did */
  private chosenAt: SongPlace | undefined | null = null;
  private windowOpen = false;

  constructor(player: Player) { this.player = player; }

  /** A script plays something, by the number of the piece of music. */
  play(track: number, volume = VOLUME) {
    if (this.scene && !this.scene.here()) this.scene = null; // they have left, and whoever brought them out chose this one
    this.chosenAt = this.around;
    this.start(track, volume);
  }
  /** The same for as long as `here` says so: then the songs of the place they are in by then go on, however they left. */
  playHere(track: number, here: () => boolean, volume?: number) {
    const before = this.scene?.before ?? this.now;
    this.scene = null;
    this.play(track, volume);
    this.scene = { here, before };
  }

  /** They enter the game: no waiting. */
  begin() { this.place = this.around; if (this.place) this.arrive(this.place); }

  tick() {
    const { now } = this.player.world, open = this.player.screen.isOpen(1416);
    if (open && !this.windowOpen) this.tell(); // an interface remembers nothing once it is closed
    this.windowOpen = open;
    if (this.scene && !this.scene.here()) this.endScene();
    if (this.player.vars.bit(FILM)) return;
    const around = this.around;
    if (around && around !== this.place) { this.place = around; this.due = now + 1; }
    else if (this.due && now >= this.due) { this.due = 0; this.arrive(this.place!); }
  }

  /** The client has played a piece of music to its end. */
  ended(track: number) {
    const { place, now } = this;
    if (track !== now.track) return; // another one began meanwhile
    const isOver = place && !this.scene && this.playsOneOf(place) && !this.player.vars.bit(FILM);
    if (!isOver) this.send(now, this.title); // what a script plays goes on and on, also its silence
    else if (track === SILENCE || place.songs.length === 1) this.playOneOf(place);
    else this.send({ track: SILENCE, volume: PAUSE_VOLUME }, NO_NAME);
  }

  isUnlocked(song: number) { const bank = BANKS[song >> 5]; return bank === null || (bank !== undefined && (this.player.vars.get(bank) >>> (song & 31) & 1) === 1); }
  unlock(song: number) {
    const bank = BANKS[song >> 5], { vars } = this.player;
    if (bank == null || this.isUnlocked(song)) return;
    vars.set(bank, vars.get(bank) | (1 << (song & 31)));
    this.player.message(`<col=ff0000>New song in your music list: ${this.nameOf(song)}.`);
  }

  /** The songs of where they stand; a copy of the map sounds like the map. UNRESOLVED: what plays where nothing was recorded; there everything goes on as it is. */
  private get around() { const { player } = this; return player.world.content.songsAt(player.instance?.home<Tile>(player) ?? player); }

  private arrive(place: SongPlace) {
    const { vars } = this.player, locked = place.songs.filter((song) => !this.isUnlocked(song));
    for (const song of locked) this.unlock(song);
    if (place.own) vars.setBit(OWN, place.songs[0]);
    vars.setBit(HAS_OWN, Number(!!place.own));
    if (this.scene || this.chosenAt === place || this.playsOneOf(place)) return;
    this.playOneOf(place, locked.at(-1));
  }

  private endScene() {
    const { before } = this.scene!;
    this.scene = null;
    if (this.now.track === SILENCE) this.chosenAt = this.around; // they were brought out to some silence
    else if (this.around) { this.chosenAt = null; this.place = undefined; } else this.start(before.track, before.volume);
  }

  /** CAPTURE_VERIFIED: one that was just unlocked, the last of them. Otherwise by chance [I]: the recordings show no order. */
  private playOneOf({ songs, also = [] }: SongPlace, chosen?: number) {
    const all = [...songs, ...also.filter((song) => this.isUnlocked(song))], song = chosen ?? all[Math.floor(this.player.world.random() * all.length)];
    const { data } = this.player.world, track = data.list(TRACKS)?.get(song);
    if (track === undefined) return;
    this.chosenAt = null;
    this.start(Number(track), Number(data.list(VOLUMES)?.get(song) ?? VOLUME), song);
  }
  private playsOneOf({ songs, also = [] }: SongPlace) { return this.song !== undefined && (songs.includes(this.song) || also.includes(this.song)); }

  private start(track: number, volume: number, song = this.numberOf(track)) {
    this.song = song;
    if (song !== undefined) this.player.vars.setBit(PLAYING, song);
    this.send({ track, volume }, song === undefined ? "" : this.nameOf(song));
  }
  private send(now: Playing, title: string) {
    this.now = now;
    this.title = title;
    this.player.send({ type: "music", id: now.track, volume: now.volume, jingle: false });
    this.tell();
  }
  /** The first in the list with this piece of music; a few have the same. */
  private numberOf(track: number) { return track === SILENCE ? SILENT_SONG : [...this.player.world.data.list(TRACKS) ?? []].find(([, of]) => of === track)?.[0]; }
  private nameOf(song: number) { return String(this.player.world.data.list(NAMES)?.get(song) ?? ""); }
  private tell() { const { screen } = this.player; for (const [group, on] of Object.entries(NAMED_IN)) if (screen.isOpen(Number(group))) screen.text(on, this.title); }
}
