import { ByteReader, UnknownFormatError } from "./bytes.ts";
import type { SeqType } from "./animation.ts";
import type { LocType } from "./locType.ts";

/** Spec: docs/formats/audio.md */
export const SOUND_INDEX = 14, MUSIC_INDEX = 40;
const MAGIC = 0x4a414741; // "JAGA"

/** A sound or piece of music: chunks to be played one after the other, each a complete Ogg Vorbis file. */
export interface SoundStream {
  samples: number;
  sampleRate: number;
  channels: number;
  /** the bytes, or the group of the same index that holds them */
  chunks: (Uint8Array | number)[];
}

export function decodeSoundStream(data: Uint8Array): SoundStream {
  const r = new ByteReader(data);
  const magic = r.u32(), version = r.u32();
  if (magic !== MAGIC || version !== 0) throw new UnknownFormatError("sound", `magic ${magic.toString(16)} version ${version}`);
  const samples = r.u32(), sampleRate = r.u32(), channels = r.u32();
  const entries = Array.from({ length: r.u32() }, () => ({ length: r.u32(), group: r.u32() }));
  const chunks = entries.map(({ length, group }) => group || r.bytes(length));
  if (r.remaining) throw new UnknownFormatError("sound", `${r.remaining} trailing bytes`);
  return { samples, sampleRate, channels, chunks };
}

/** Sounds of an animation or a loc: one of `sounds` at a time. Distances are in tiles, `rate` 256 is normal speed. */
export interface SoundCue { sounds: number[]; range: number; loops: number; volume: number; rate: [number, number] }

const NORMAL_RATE: [number, number] = [256, 256], FULL_VOLUME = 255;

/** What an animation plays, by frame; for skeletal animations by time in units of 20 ms. */
export function sequenceSounds(seq: SeqType): Map<number, SoundCue> {
  const entries = (seq.other[13] ?? []) as number[][];
  const volumes = new Map(((seq.other[119] ?? []) as number[][]).map(([index, volume]) => [index, volume]));
  const rates = new Map(((seq.other[120] ?? []) as number[][]).map(([index, min, max]) => [index, [min, max] as [number, number]]));
  return new Map(entries.flatMap(([sound, packed, ...variants], index) => (sound === undefined ? [] : [[index, {
    sounds: [sound, ...variants], range: packed & 31, loops: packed >> 5,
    volume: volumes.get(index) ?? FULL_VOLUME, rate: rates.get(index) ?? NORMAL_RATE,
  }] as const])));
}

/** What a loc plays for as long as someone is near: one sound without end, and now and then one of some others. */
export interface LocSounds {
  endless?: SoundCue;
  /** the pause between two sounds, in units of 20 ms */
  random?: SoundCue & { minDelay: number; maxDelay: number };
  /** up to here they are at full volume */
  fullRange: number;
}

export function locSounds(loc: LocType): LocSounds | undefined {
  const { sound, randomSounds, soundVolume: volume = FULL_VOLUME, soundRate: rate = NORMAL_RATE, soundFullRange: fullRange = 0 } = loc;
  if (!sound && !randomSounds) return undefined;
  const out: LocSounds = { fullRange };
  if (sound) out.endless = { sounds: [sound.sound], range: sound.range, loops: 1, volume, rate };
  if (randomSounds) out.random = { ...randomSounds, loops: 1, volume, rate };
  return out;
}
