import { decodeSeqType } from "../../../rs3-formats/src/animation.ts";
import { Index } from "../../../rs3-formats/src/archive.ts";
import type { CacheClient } from "../../../rs3-formats/src/client.ts";
import { sequenceSounds, type SoundCue } from "../../../rs3-formats/src/sound.ts";
import type { Effects } from "./effects.ts";
import type { Point } from "./place.ts";
import { pick, pickBetween } from "./random.ts";

/** Someone, or something that plays on them, and how far their animation is. */
export interface Performer extends Point { key: string; pose?: { seq: number; ms: number } }

/** What an animation sounds like: each sound with the moment it starts, in ms. */
export type Score = { ms: number; cue: SoundCue }[];

/** After a pause (a hidden page) older sounds are left out. */
const LATE_MS = 250;
const UNIT_MS = 20;

export function scoreOf(data: Uint8Array): Score {
  const seq = decodeSeqType(data);
  // sounds are given by frame; animations without frames count time instead
  const startOf = (index: number) => (seq.frames ? seq.frames.slice(0, index).reduce((sum, { duration }) => sum + duration, 0) : index) * UNIT_MS;
  return [...sequenceSounds(seq)].map(([index, cue]) => ({ ms: startOf(index), cue }));
}

/** The sounds between two moments of an animation, the last one included. If it went back it has started again. */
export function soundsBetween(score: Score, from: number, to: number, passedMs: number): SoundCue[] {
  const again = to < from, start = again ? to - passedMs : Math.max(from, to - LATE_MS);
  return score.filter(({ ms }) => (ms > start && ms <= to) || (again && ms > from)).map(({ cue }) => cue);
}

/** Plays what animations sound like, as they are drawn. */
export class AnimationSounds {
  private readonly cache: CacheClient;
  private readonly effects: Effects;
  private readonly scores = new Map<number, Score | undefined>();
  /** by key: which animation, until when it was heard, and where, which sounds that still play follow */
  private heard = new Map<string, { seq: number; ms: number; point: Point }>();

  constructor(cache: CacheClient, effects: Effects) { this.cache = cache; this.effects = effects; }

  /** Once per drawn frame. The sounds of `me` and of what plays on me do not come from a place. */
  update(performers: Performer[], me: string, passedMs: number) {
    const heard: typeof this.heard = new Map();
    for (const { key, pose, x, y, plane } of performers) {
      const before = this.heard.get(key), point = Object.assign(before?.point ?? {}, { x, y, plane });
      if (!pose) continue;
      const from = before?.seq === pose.seq ? before.ms : pose.ms - passedMs, score = this.score(pose.seq);
      heard.set(key, { seq: pose.seq, ms: score === undefined ? from : pose.ms, point });
      const mine = key === me || key.startsWith(`${me} `);
      for (const { sounds, range, loops, volume, rate } of soundsBetween(score ?? [], from, pose.ms, passedMs)) {
        this.effects.play({ id: pick(sounds), volume, loops, rate: pickBetween(...rate), at: mine ? undefined : [{ point, range }] });
      }
    }
    this.heard = heard;
  }

  /** Undefined while it loads. */
  private score(seq: number): Score | undefined {
    if (!this.scores.has(seq)) {
      this.scores.set(seq, undefined);
      this.cache.fileById(Index.Sequences, seq).then((data) => (data ? scoreOf(data) : []), (): Score => [])
        .then((score) => this.scores.set(seq, score));
    }
    return this.scores.get(seq);
  }
}
