import type { CacheClient } from "../../rs3-formats/src/client.ts";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { ClientOption, FULL_LOGIN_VOLUME, FULL_VOLUME, type ClientOptions } from "../../rs3-ui/src/hud/options.ts";
import type { Rs3ThreeWorldRenderer } from "../../rs3-render/src/world/Rs3ThreeWorldRenderer.ts";
import { AnimationSounds, type Performer } from "./audio/animationSounds.ts";
import { Effects, type Playing, type Sound } from "./audio/effects.ts";
import { FilmSound } from "./audio/filmSound.ts";
import { Music } from "./audio/music.ts";
import { NearbySounds } from "./audio/nearbySounds.ts";
import type { Listener } from "./audio/place.ts";
import { SoundFiles } from "./audio/soundFiles.ts";

/** The rate of nearly all music, so that it is played exactly as it was made. */
const SAMPLE_RATE = 44100;
const FULL_SONG = 255;
/** Varbits with which the game mutes the music, the effects and the surroundings, as during its films. */
export const MUTED = [38838, 38839, 38840] as const;

/** Plays the game's sounds and music (docs/formats/audio.md). */
export class AudioPlayer {
  private readonly songs = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "playback" });
  private readonly sounds = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
  private readonly outputs = {
    song: output(this.songs), jingle: output(this.sounds), effects: output(this.sounds), ambient: output(this.sounds),
  };
  private readonly files: SoundFiles;
  /** which of MUTED are on */
  private muted: readonly boolean[] = [];
  private followed?: { options: ClientOptions; inGame: boolean };
  private readonly effects: Effects;
  private readonly music: Music;
  private readonly nearby: NearbySounds;
  private readonly animations: AnimationSounds;

  constructor(cache: CacheClient, world: Rs3ThreeWorldRenderer, onSongEnd: (id: number) => void) {
    const files = this.files = new SoundFiles(cache);
    this.effects = new Effects(this.sounds, files, this.outputs);
    this.music = new Music(this.songs, this.sounds, files, this.outputs, onSongEnd);
    this.nearby = new NearbySounds(world, cache, this.effects);
    this.animations = new AnimationSounds(cache, this.effects);
    this.startOnFirstInput();
  }

  receive(packet: ServerPacket) {
    if (packet.type === "sound") this.play({ ...packet, at: packet.at.length ? packet.at.map(({ x, y, plane, range }) => ({ point: { x: x + 0.5, y: y + 0.5, plane }, range })) : undefined });
    else if (packet.type === "music") { if (packet.jingle) this.music.playJingle(packet.id, packet.volume); else this.music.playSong(packet.id, packet.volume); }
  }

  /** The song of the login screen, over and over, or none. */
  loginSong(id: number) { this.music.playSong(id, FULL_SONG, true); }

  /** Once per drawn frame: where the player stands, who is drawn, and which of them is the player. */
  update(passedMs: number, listener: Listener, performers: Performer[], me: string) {
    this.effects.update(listener);
    this.nearby.update(listener);
    this.animations.update(performers, me, passedMs);
  }

  play(sound: Sound): Playing | undefined { return this.effects.play(sound); }
  group(group: number, plays: boolean) { if (plays) this.effects.startGroup(group); else this.effects.stopGroup(group); }

  /** As loud as the player wants it; the login screen has a volume of its own for everything. */
  follow(options: ClientOptions, inGame: boolean) {
    this.followed = { options, inGame };
    const volume = (option: number, muted = false) => (muted ? 0 : inGame ? options.get(option) / FULL_VOLUME : options.get(ClientOption.LoginVolume) / FULL_LOGIN_VOLUME);
    const { outputs: { song, jingle, effects, ambient }, muted: [noMusic, noEffects, noAmbient] } = this;
    song.gain.value = jingle.gain.value = volume(ClientOption.MusicVolume, noMusic);
    effects.gain.value = volume(ClientOption.SoundVolume, noEffects);
    ambient.gain.value = volume(ClientOption.AmbientVolume, noAmbient);
  }
  mute(muted: readonly boolean[]) { this.muted = muted; if (this.followed) this.follow(this.followed.options, this.followed.inGame); }

  /** For a film of pictures. None of what MUTED stands for; that it is as loud as voices are is our guess [I]. */
  filmSound() { return new FilmSound(this.files, () => this.followed?.options.get(ClientOption.SpeechVolume) ?? FULL_VOLUME); }

  /** Browsers play nothing before the first click or key. The song that was asked for meanwhile starts then, from its beginning. */
  private startOnFirstInput() {
    const events = ["pointerdown", "keydown"] as const;
    const start = () => {
      if (this.sounds.state !== "running") for (const context of [this.songs, this.sounds]) context.resume();
      for (const event of events) removeEventListener(event, start, true);
    };
    for (const event of events) addEventListener(event, start, true);
  }
}

function output(context: AudioContext): GainNode {
  const gain = new GainNode(context);
  gain.connect(context.destination);
  return gain;
}
