import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { decodeSeqType } from "../src/animation.ts";
import { decodeLocType } from "../src/locType.ts";
import { decodeSoundStream, locSounds, MUSIC_INDEX, sequenceSounds, SOUND_INDEX } from "../src/sound.ts";

const u32 = (...values: number[]) => values.flatMap((v) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const MAGIC = [...Buffer.from("JAGA")];

test("a sound is its chunks: bytes that are in it, or the group that has them", () => {
  const data = [...MAGIC, ...u32(0, 300, 22050, 2, 3), ...u32(2, 0), ...u32(9, 77), ...u32(1, 0), 10, 11, 12];
  assert.deepEqual(decodeSoundStream(Uint8Array.from(data)), { samples: 300, sampleRate: 22050, channels: 2, chunks: [Uint8Array.of(10, 11), 77, Uint8Array.of(12)] });
  assert.throws(() => decodeSoundStream(Uint8Array.from([...data, 0])), /trailing/);
  assert.throws(() => decodeSoundStream(Uint8Array.from([...Buffer.from("OggS"), ...data.slice(4)])), /magic/);
});

test("the sounds of an animation, each with its own volume and rate", () => {
  const seq = decodeSeqType(Uint8Array.from([
    13, 0, 3, /* none */ 0, /* 1 */ 2, 1, 0, (2 << 5) | 7, 1, 1, /* 2 */ 1, 2, 0, 5,
    119, 0, 1, 100, 119, 0, 2, 50, 120, 0, 1, 0, 200, 1, 44, 0,
  ]));
  assert.deepEqual([...sequenceSounds(seq)], [
    [1, { sounds: [256, 257], range: 7, loops: 2, volume: 100, rate: [200, 300] }],
    [2, { sounds: [512], range: 5, loops: 0, volume: 50, rate: [256, 256] }],
  ]);
});

const PLAIN = decodeLocType(Uint8Array.of(0));
test("the sounds of a loc", () => {
  assert.equal(locSounds(PLAIN), undefined);
  assert.deepEqual(locSounds({ ...PLAIN, sound: { sound: 5, range: 10 }, randomSounds: { minDelay: 20, maxDelay: 40, range: 6, sounds: [7, 8] }, soundVolume: 90, soundFullRange: 3 }), {
    fullRange: 3,
    endless: { sounds: [5], range: 10, loops: 1, volume: 90, rate: [256, 256] },
    random: { sounds: [7, 8], range: 6, loops: 1, volume: 90, rate: [256, 256], minDelay: 20, maxDelay: 40 },
  });
});

/** The sample count an Ogg file ends with, after checking that it is one whole Vorbis file. */
function samplesOf(ogg: Uint8Array): number {
  const data = Buffer.from(ogg);
  assert.equal(data.toString("latin1", 29, 35), "vorbis");
  let at = 0, last = 0;
  while (at < data.length) {
    assert.equal(data.toString("latin1", at, at + 4), "OggS");
    last = at;
    const segments = data[at + 26];
    at += 27 + segments + data.subarray(at + 27, at + 27 + segments).reduce((a, b) => a + b, 0);
  }
  assert.equal(at, data.length);
  assert.equal(data[last + 5] & 4, 4, "ends its stream");
  return Number(data.readBigInt64LE(last + 6));
}

test("every chunk of the game's own sounds is a whole Ogg Vorbis file", async (t) => {
  const root = path.resolve(import.meta.dirname, "../../../.local/cache"), store = new GroupStore(root, { offline: true });
  const groups = [[SOUND_INDEX, 3937], [SOUND_INDEX, 16469], [MUSIC_INDEX, 70073], [MUSIC_INDEX, 33928]]; // one chunk, four; a jingle, a song
  const there = await Promise.all(groups.map(([index, group]) => store.getGroup(index, group).catch(() => null)));
  if (there.includes(null)) return t.skip("not in the local cache");
  for (const [i, [index, group]] of groups.entries()) {
    const { samples, chunks } = decodeSoundStream(decompressContainer(there[i]!));
    let sum = 0;
    for (const chunk of chunks) sum += samplesOf(typeof chunk === "number" ? decompressContainer(await store.getGroup(index, chunk)) : chunk);
    assert.equal(sum, samples, `${index}.${group}`);
  }
});
