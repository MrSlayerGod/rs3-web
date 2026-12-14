import { FULL_VOLUME } from "../../../rs3-ui/src/hud/options.ts";
import type { SoundFiles } from "./soundFiles.ts";

/** The clock of the sound stands still for a moment when it starts or goes on. After this long there is no sound device, and the film goes by the frames. */
const PATIENCE_SECONDS = 2;

/**
 * The sound of one film, and its clock: pictures that follow what is heard can't drift away from it. It has a context of
 * its own, so that it can wait for pictures without the game's other sounds waiting too.
 */
export class FilmSound {
  private readonly files: SoundFiles;
  private readonly volume: () => number;
  /** made once the browser allows sound; null when that brought nothing */
  private out: { context: AudioContext; gain: GainNode } | null | undefined;
  /** what was begun, whether it can be heard or not */
  private readonly begun = new Map<number, AudioBufferSourceNode>();
  private heardAt = 0;
  private still = 0;

  /** `volume` is asked all the time, 0 to FULL_VOLUME. */
  constructor(files: SoundFiles, volume: () => number) { this.files = files; this.volume = volume; }

  load(id: number) { return this.files.whole(id); }

  /** Seconds since the last call, when that many went by in frames. */
  passed(inFrames: number): number {
    if (this.out === undefined && navigator.userActivation?.hasBeenActive !== false) {
      const context = new AudioContext(), gain = new GainNode(context);
      gain.connect(context.destination);
      this.out = { context, gain };
      this.heardAt = context.currentTime;
    }
    if (!this.out) return inFrames;
    const { context, gain } = this.out, by = context.currentTime - this.heardAt;
    if (context.state === "suspended") void context.resume();
    gain.gain.value = this.volume() / FULL_VOLUME;
    this.heardAt = context.currentTime;
    this.still = by > 0 ? 0 : this.still + inFrames;
    if (this.still > PATIENCE_SECONDS) { this.end(); return this.still; }
    return by;
  }

  /** Plays a sound from `at` seconds after its beginning, if that has not been done yet. */
  play(id: number, buffer: AudioBuffer, at: number) {
    if (!this.out || this.begun.has(id) || at >= buffer.duration) return;
    const source = new AudioBufferSourceNode(this.out.context, { buffer });
    source.connect(this.out.gain);
    source.start(0, Math.max(0, at));
    this.begun.set(id, source);
  }
  stop(id: number) { this.begun.get(id)?.stop(); this.begun.delete(id); }

  /** The film waits for something: so does its sound. */
  wait() { if (this.out?.context.state === "running") void this.out.context.suspend(); }

  end() {
    if (this.out && this.out.context.state !== "closed") void this.out.context.close();
    this.out = null;
  }
}
