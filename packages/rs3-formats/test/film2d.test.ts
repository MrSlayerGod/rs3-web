import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { SyncMirror } from "../../rs3-collision/src/syncMirror.ts";
import { Index, locateFile } from "../src/archive.ts";
import { decodeEnumType } from "../src/enumType.ts";
import { decodeFilm2d, FILM_INDEX, filmLength, layersAt, neededFrom, subtitlesAt, valuesAt, type Film2d } from "../src/film2d.ts";

const cacheDir = path.resolve(import.meta.dirname, "../../../.local/cache"), NECROMANCY = 2;
const skip = !fs.existsSync(path.join(cacheDir, String(PINNED_CACHE.id), "255/255.dat")) && "no local mirror";
const cache = skip ? null : new SyncMirror(cacheDir), bytes = (id: number) => cache!.groupFiles(FILM_INDEX, id)!.values().next().value!;

test("a value goes evenly from one key to the next, and stays as it is before the first and after the last", () => {
  const keys = [[1, 0, 10], [3, 1, 20], [4, 1, 0]] as const;
  assert.deepEqual([0, 1, 2, 3, 3.5, 4, 9].map((t) => valuesAt(keys, t)), [[0, 10], [0, 10], [0.5, 15], [1, 20], [1, 10], [1, 0], [1, 0]]);
  assert.deepEqual(valuesAt([[0, 1], [0, 5]], 0), [5], "two at once: the later one");
});

test("an element is there from its start until before its end, its first layer on top; what is needed is known ahead", () => {
  const layer = (name: string, sprite: number) => ({ name, width: 1, height: 1, sprite, alpha: [], turn: [], position: [], size: [] });
  const film: Film2d = { width: 10, height: 10, texts: 1, elements: [
    { name: "late", start: 4, end: 8, layers: [layer("c", 3)], sounds: [{ name: "s", id: 7 }], subtitles: [] },
    { name: "first", start: -1, end: 4, layers: [layer("a", 1), layer("b", 2)], sounds: [], subtitles: [{ name: "x", line: 5, start: 1, end: 2 }] },
  ] };
  const names = (time: number) => layersAt(film, time).map(({ layer, since }) => `${layer.name}${since}`);
  assert.deepEqual([names(0), names(3.5), names(4), names(8)], [["b1", "a1"], ["b4.5", "a4.5"], ["c0"], []]);
  assert.deepEqual([0.9, 1, 1.9, 2].map((t) => subtitlesAt(film, t)), [[], [5], [5], []]);
  const needs = (time: number) => { const { sprites, sounds } = neededFrom(film, time, 2.5); return [[...sprites], [...sounds]]; };
  assert.deepEqual([needs(0), needs(2), needs(4)], [[[1, 2], []], [[1, 2, 3], [7]], [[3], [7]]], "what comes first, first");
  assert.equal(filmLength(film), 8);
});

test("all nine films of the cache are read to their last byte, and have words for all their subtitles and pictures that are there", { skip }, () => {
  const lengths = [10, 78.4, 35.54, 35.54, 35.54, 61, 61, 61, 98.1];
  for (const [i, seconds] of lengths.entries()) {
    const film = decodeFilm2d(bytes(i + 1)), at = locateFile(Index.Enums, film.texts), { values } = decodeEnumType(cache!.groupFiles(at.major, at.group)!.get(at.file)!);
    assert.deepEqual([film.width, film.height], [1920, 1080]);
    assert.ok(Math.abs(filmLength(film) - seconds) < 0.01, `film ${i + 1}: ${filmLength(film)}`);
    for (const { name, subtitles, layers } of film.elements) {
      for (const { line } of subtitles) assert.equal(typeof values.get(line), "string", `film ${i + 1}, ${name}, line ${line}`);
      for (const layer of layers) for (const keys of [layer.alpha, layer.turn, layer.position, layer.size]) assert.ok(keys.length, `${layer.name} has a key for everything`);
    }
  }
});

test("a film of another version, cut off or with more after it is refused", { skip }, () => {
  const whole = bytes(NECROMANCY), with0 = (n: number) => Uint8Array.from([...whole, ...new Array(n).fill(0)]);
  assert.deepEqual(decodeFilm2d(with0(3)), decodeFilm2d(whole), "zeros fill one up");
  assert.throws(() => decodeFilm2d(Uint8Array.from([...whole, 1])), /after the last element/);
  assert.throws(() => decodeFilm2d(whole.subarray(0, 2000)), RangeError);
  assert.throws(() => decodeFilm2d(Uint8Array.from([2, ...whole.subarray(1)])), /version 2/);
});
