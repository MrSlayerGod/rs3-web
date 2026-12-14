import type { SoundFiles } from "./soundFiles.ts";

/** Music is fetched and decoded this far ahead of what is heard. */
const AHEAD_SECONDS = 8;
const CHECK_MS = 500;
/** How the game goes from one song to the next: the old one fades out while the new one starts a little later. */
const FADE_OUT_SECONDS = 1.2, NEXT_AFTER_SECONDS = 0.5, FADE_IN_SECONDS = 1.5;
const MAX_VOLUME = 255;

/** The current song and jingles, for which the song waits. Each has its own clock, so the song can stand still. */
export class Music {
  private readonly songs: AudioContext;
  private readonly jingles: AudioContext;
  private readonly files: SoundFiles;
  private readonly outputs: { song: AudioNode; jingle: AudioNode };
  private song: Track | null = null;
  private jingle: Track | null = null;
  /** jingles that came before the one above was heard, as a new level and the end of a quest do in one tick */
  private waiting: { id: number; volume: number }[] = [];
  /** a song was heard to its end; the server says what comes next */
  private readonly onEnd: (id: number) => void;

  constructor(songs: AudioContext, jingles: AudioContext, files: SoundFiles, outputs: { song: AudioNode; jingle: AudioNode }, onEnd: (id: number) => void = () => {}) {
    this.onEnd = onEnd;
    this.songs = songs;
    this.jingles = jingles;
    this.files = files;
    this.outputs = outputs;
  }

  /** The song that plays already goes on; a negative id stops it. With `endless` it begins again by itself, as before anybody is in the game. */
  playSong(id: number, volume: number, endless = false) {
    if (id === this.song?.id) return;
    const heard = this.songs.state === "running", old = this.song;
    old?.stop(heard ? FADE_OUT_SECONDS : 0);
    this.song = null;
    if (id < 0) return;
    const fade = heard && old ? { after: NEXT_AFTER_SECONDS, seconds: FADE_IN_SECONDS } : undefined;
    const song = this.song = new Track(this.songs, this.files, this.outputs.song, id, volume / MAX_VOLUME, { endless, fade });
    song.ended.then(() => {
      if (this.song !== song) return;
      this.song = null;
      if (song.wasHeard) this.onEnd(id); // one that was not found is over at once: to ask for the next would never end
    });
  }

  /**
   * One that is heard already makes way for the next; else none would be heard of those that come together, so they play one after the other. The live game
   * sends two in one tick as well [C], recording R13 T605 and T630. UNRESOLVED: how its client plays them.
   */
  playJingle(id: number, volume: number) {
    if (id === this.jingle?.id) return;
    if (this.jingle && !this.jingle.wasHeard && id >= 0) { if (!this.waiting.some((w) => w.id === id)) this.waiting.push({ id, volume }); return; }
    this.jingle?.stop(0);
    this.jingle = null;
    this.waiting = [];
    this.startJingle(id, volume);
  }
  private startJingle(id: number, volume: number) {
    if (id < 0 || volume === 0 || this.jingles.state !== "running") { this.songGoesOn(); return; }
    const jingle = this.jingle = new Track(this.jingles, this.files, this.outputs.jingle, id, volume / MAX_VOLUME, { onStart: () => this.songs.suspend() });
    jingle.ended.then(() => {
      if (this.jingle !== jingle) return;
      this.jingle = null;
      const next = this.waiting.shift();
      if (next) this.startJingle(next.id, next.volume); else this.songGoesOn();
    });
  }

  private songGoesOn() { if (this.jingles.state === "running") this.songs.resume(); }
}

interface TrackOptions { endless?: boolean; fade?: { after: number; seconds: number }; onStart?(): void }

/** One piece of music, played chunk after chunk while the next ones are still on their way. */
export class Track {
  readonly id: number;
  /** when it is over, was stopped or could not be found */
  readonly ended: Promise<void>;
  private readonly context: AudioContext;
  private readonly files: SoundFiles;
  private readonly gain: GainNode;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private stopped = false;
  wasHeard = false;

  constructor(context: AudioContext, files: SoundFiles, output: AudioNode, id: number, volume: number, options: TrackOptions = {}) {
    this.context = context;
    this.files = files;
    this.id = id;
    this.gain = new GainNode(context, { gain: volume });
    this.gain.connect(output);
    this.ended = this.play(volume, options);
  }

  stop(fadeSeconds: number) {
    this.stopped = true; // nothing more is fetched
    const now = this.context.currentTime, { gain } = this.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now).linearRampToValueAtTime(0, now + fadeSeconds);
    for (const source of this.sources) source.stop(now + fadeSeconds);
  }

  private async play(volume: number, { endless = false, fade, onStart }: TrackOptions) {
    const { context, gain: { gain } } = this, asked = context.currentTime;
    const stream = await this.files.music(this.id);
    /** when the next chunk starts; chunks join exactly because this stays on whole samples */
    let at = 0, heard: boolean;
    do {
      heard = false;
      for (let n = 0; n < (stream?.chunks.length ?? 0); n++) {
        while (!this.stopped && at - context.currentTime > AHEAD_SECONDS) await wait(CHECK_MS);
        const chunk = this.stopped ? null : await this.files.musicChunk(stream!, n);
        if (this.stopped) return;
        if (!chunk) continue;
        heard = this.wasHeard = true;
        if (at === 0) {
          at = soon(Math.max(context.currentTime, asked + (fade?.after ?? 0)), context.sampleRate);
          if (fade) gain.setValueAtTime(0, context.currentTime).setValueAtTime(0, at).linearRampToValueAtTime(volume, at + fade.seconds);
          onStart?.();
        } else if (at < context.currentTime) at = soon(context.currentTime, context.sampleRate); // it came too late
        this.schedule(chunk, at);
        at += chunk.duration;
      }
    } while (endless && heard);
    while (!this.stopped && context.currentTime < at) await wait(CHECK_MS / 5);
    this.gain.disconnect();
  }

  private schedule(buffer: AudioBuffer, at: number) {
    const source = new AudioBufferSourceNode(this.context, { buffer });
    source.connect(this.gain);
    source.onended = () => {
      source.disconnect();
      this.sources.delete(source);
      if (this.stopped && !this.sources.size) this.gain.disconnect();
    };
    this.sources.add(source);
    source.start(at);
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** A moment later, so that it is not in the past once the source starts, and on a whole sample. */
const soon = (seconds: number, sampleRate: number) => Math.ceil((seconds + 0.02) * sampleRate) / sampleRate;
