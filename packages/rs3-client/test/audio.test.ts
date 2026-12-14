import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreOf, soundsBetween } from "../src/audio/animationSounds.ts";
import { Effects } from "../src/audio/effects.ts";
import { Music } from "../src/audio/music.ts";
import { loudness, panning, type Listener } from "../src/audio/place.ts";

const listener: Listener = { x: 10, y: 10, plane: 0, heading: 0 };
const point = (x: number, y: number, plane = 0) => ({ x, y, plane });
const about = (value: number, expected: number) => assert.ok(Math.abs(value - expected) < 1e-9, `${value} is not ${expected}`);

test("a sound fades with distance, from the end of its full range to its range", () => {
  const at = (tiles: number) => loudness(listener, { point: point(10 + tiles, 10), range: 10, fullRange: 2 });
  assert.deepEqual([0, 2, 6, 10, 11].map(at), [1, 1, 0.5, 0, 0]);
  assert.equal(loudness(listener, { point: point(10, 10, 1), range: 10 }), 0, "another floor");
  assert.equal(loudness(listener, { point: point(11, 10), range: 0 }), 0, "no range");
});

test("a sound comes from where it is, as the camera sees it", () => {
  about(panning(listener, point(30, 10)), 1);
  about(panning(listener, point(-10, 10)), -1);
  about(panning(listener, point(10, 30)), 0);
  about(panning({ ...listener, heading: Math.PI / 2 }, point(30, 10)), 0); // looking east at it
  about(panning({ ...listener, heading: Math.PI }, point(30, 10)), -1);
  const near = panning(listener, point(11, 10));
  assert.ok(near > 0.2 && near < 1, `close by it is nearer the middle: ${near}`);
  assert.equal(panning(listener, point(10, 10)), 0);
});

test("an animation's sounds are heard once each time it passes them", () => {
  const sounds = [13, 0, 3, 1, 0, 7, 0, 0, 1, 0, 9, 0]; // sound 7 at index 0, 9 at index 2
  const score = scoreOf(Uint8Array.from([1, 0, 3, 0, 10, 0, 5, 0, 5, ...Array(12).fill(0), ...sounds, 0])); // frames of 200, 100 and 100 ms
  assert.deepEqual(score.map(({ ms, cue }) => [ms, cue.sounds[0]]), [[0, 7], [300, 9]]);
  assert.deepEqual(scoreOf(Uint8Array.from([...sounds, 0])).map(({ ms }) => ms), [0, 40], "without frames the index is time");

  const heard = (from: number, to: number) => soundsBetween(score, from, to, 20).map((cue) => cue.sounds[0]);
  assert.deepEqual(heard(-20, 0), [7]); // it starts
  assert.deepEqual(heard(0, 20), []);
  assert.deepEqual(heard(290, 300), [9]);
  assert.deepEqual(heard(295, 5), [7, 9]); // it starts again, with the end of the last time
  assert.deepEqual(heard(0, 5000), [], "what is long past after a pause");
});

test("a group of sounds waits until it is started and ends when it is stopped, the others playing on", async (t) => {
  const playing = new Set<number>(), node = { connect: (to: unknown) => to, disconnect() {}, gain: { value: 1, setTargetAtTime() {} } };
  class Source { onended() {} private readonly id: number; constructor(_: unknown, { buffer }: { buffer: { id: number } }) { this.id = buffer.id; } connect() {} start() { playing.add(this.id); } stop() { playing.delete(this.id); this.onended(); } }
  const before = { GainNode: globalThis.GainNode, AudioBufferSourceNode: globalThis.AudioBufferSourceNode };
  t.after(() => Object.assign(globalThis, before));
  Object.assign(globalThis, { GainNode: function () { return node; }, AudioBufferSourceNode: Source });
  const effects = new Effects({ state: "running", currentTime: 0 } as AudioContext, { effect: async (id: number) => ({ id }) } as never, { effects: node, ambient: node } as never);
  const now = async () => { await new Promise((r) => setImmediate(r)); return [...playing].sort(); };
  effects.play({ id: 1 }); effects.play({ id: 2, group: 0 }); effects.play({ id: 3, group: 1 }); effects.play({ id: 4, group: 1 });
  assert.deepEqual(await now(), [1]);
  effects.startGroup(1);
  assert.deepEqual(await now(), [1, 3, 4]);
  effects.stopGroup(1); effects.stopGroup(0); effects.startGroup(0);
  assert.deepEqual(await now(), [1]);
});

test("a song plays once and then asks for the next; the one before anybody is in the game goes on, and one that is missing asks for nothing", async (t) => {
  const node = { connect: (to: unknown) => to, disconnect() {}, gain: { value: 1, setValueAtTime() { return this; }, linearRampToValueAtTime() { return this; }, cancelScheduledValues() {} } };
  const clock = { state: "running", currentTime: 0, sampleRate: 44100 }, started: number[] = [], ended: number[] = [];
  const before = { GainNode: globalThis.GainNode, AudioBufferSourceNode: globalThis.AudioBufferSourceNode };
  t.after(() => Object.assign(globalThis, before));
  Object.assign(globalThis, { GainNode: function () { return node; }, AudioBufferSourceNode: class { connect() {} start(at: number) { started.push(at); } stop() {} } });
  const files = { music: async (id: number) => (id === 9 ? null : { chunks: [0] }), musicChunk: async () => ({ duration: 10 }) };
  const music = new Music(clock as never, { state: "running" } as never, files as never, { song: node, jingle: node } as never, (id) => ended.push(id));
  const later = async (seconds: number) => { await new Promise((r) => setTimeout(r, 20)); clock.currentTime += seconds; await new Promise((r) => setTimeout(r, 700)); };
  music.playSong(5, 150); await later(5);
  assert.deepEqual([started.length, ended], [1, []]);
  music.playSong(5, 150); await later(6);
  assert.deepEqual([started.length, ended], [1, [5]], "the same one goes on, and is over");
  music.playSong(5, 150); await later(1);
  assert.equal(started.length, 2, "asked for again it begins again");
  music.playSong(9, 150); await later(0);
  assert.deepEqual(ended, [5]);
  music.playSong(7, 255, true); await later(9); await later(9);
  assert.ok(started.length >= 4 && ended.length === 1);
  music.playSong(-1, 0);
});

test("jingles that come together are heard one after the other, and one that is heard already makes way for the next", async (t) => {
  const gain = { value: 1, setValueAtTime() { return this; }, linearRampToValueAtTime() { return this; }, cancelScheduledValues() {} }, node = { connect: (to: unknown) => to, disconnect() {}, gain }, NOT_THERE = 9;
  const clock = { state: "running", currentTime: 0, sampleRate: 44100 }, heard: number[] = [], before = { GainNode: globalThis.GainNode, AudioBufferSourceNode: globalThis.AudioBufferSourceNode };
  t.after(() => Object.assign(globalThis, before));
  Object.assign(globalThis, { GainNode: function () { return node; }, AudioBufferSourceNode: class { id: number; constructor(_: unknown, { buffer }: { buffer: { id: number } }) { this.id = buffer.id; } connect() {} start() { heard.push(this.id); } stop() {} } });
  const files = { music: async (id: number) => (id === NOT_THERE ? null : { chunks: [0], id }), musicChunk: async ({ id }: { id: number }) => ({ duration: 4, id }) };
  const songs = { state: "running", suspend() { this.state = "suspended"; }, resume() { this.state = "running"; } }, music = new Music(songs as never, clock as never, files as never, { song: node, jingle: node } as never);
  const later = async (seconds: number) => { await new Promise((r) => setTimeout(r, 20)); clock.currentTime += seconds; await new Promise((r) => setTimeout(r, 250)); };
  const LEVEL = 1, QUEST = 2, OTHER = 3;
  music.playJingle(LEVEL, 160); music.playJingle(QUEST, 160); music.playJingle(LEVEL, 160); await later(1);
  assert.deepEqual([heard, songs.state], [[LEVEL], "suspended"]);
  await later(4); assert.deepEqual([heard, songs.state], [[LEVEL, QUEST], "suspended"]);
  music.playJingle(OTHER, 160); await later(1);
  assert.deepEqual(heard, [LEVEL, QUEST, OTHER], "at once");
  await later(4); assert.equal(songs.state, "running", "the song goes on");
  music.playJingle(NOT_THERE, 160); music.playJingle(LEVEL, 160); await later(1);
  assert.equal(heard.at(-1), LEVEL, "one that is missing keeps nobody waiting");
  music.playJingle(-1, 0);
});
