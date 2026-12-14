import { ByteReader, UnknownFormatError } from "./bytes.ts";

/** Films of pictures: index 66, group = the film's number. Spec: docs/formats/films.md */
export const FILM_INDEX = 66;
const VERSION = 1;

/** What something is at some moments, in seconds since its element began; between two of them it goes over evenly. */
export type Keys = readonly (readonly [time: number, ...values: number[]])[];
/** A picture that moves. Its middle is at `position` and it is `size` times as large as `width` and `height`, in pixels of the film. */
export interface FilmLayer { name: string; width: number; height: number; sprite: number; alpha: Keys; /** degrees, clockwise */ turn: Keys; position: Keys; size: Keys }
export interface FilmSound { name: string; id: number }
/** One line of the film's `texts`, in seconds of the film. */
export interface FilmSubtitle { name: string; line: number; start: number; end: number }
/** Part of a film from `start` to before `end`, in seconds. The first layer lies on top of the others, but a later element over an earlier one. */
export interface FilmElement { name: string; start: number; end: number; layers: FilmLayer[]; sounds: FilmSound[]; subtitles: FilmSubtitle[] }
export interface Film2d { width: number; height: number; /** config enum with the words of the subtitles */ texts: number; elements: FilmElement[] }

export function decodeFilm2d(data: Uint8Array): Film2d {
  const r = new ByteReader(data), list = <T>(read: () => T) => Array.from({ length: r.u8() }, read);
  const text = () => { const before = r.u8(); if (before !== 0) throw new UnknownFormatError("film", `a text that begins with ${before}`); return r.cstring(); };
  const keys = (values: number): Keys => list(() => [r.f32(), ...Array.from({ length: values }, () => r.f32())] as [number, ...number[]]);
  const version = r.u8();
  if (version !== VERSION) throw new UnknownFormatError("film", `version ${version}`);
  const film: Film2d = { width: r.u16(), height: r.u16(), texts: r.u16(), elements: list(() => ({
    name: text(), start: r.f32(), end: r.f32(),
    layers: list(() => ({ name: text(), width: r.u16(), height: r.u16(), sprite: r.u32(), alpha: keys(1), turn: keys(1), position: keys(2), size: keys(2) })),
    sounds: list(() => ({ name: text(), id: r.u32() })),
    subtitles: list(() => ({ name: text(), line: r.u32(), start: r.f32(), end: r.f32() })),
  })) };
  if (r.bytes(r.remaining).some(Boolean)) throw new UnknownFormatError("film", "something after the last element"); // the first one is filled up with zeros
  return film;
}

/** Seconds until it is over. */
export const filmLength = (film: Film2d) => Math.max(0, ...film.elements.map(({ end }) => end));

/** The values at a time: before the first key as in that, after the last as in the last. */
export function valuesAt(keys: Keys, time: number): number[] {
  const next = keys.findIndex(([at]) => at > time), [, ...after] = keys.at(next < 0 ? -1 : next)!;
  if (next <= 0) return after;
  const [from, ...before] = keys[next - 1], part = (time - from) / (keys[next][0] - from);
  return before.map((value, i) => value + (after[i] - value) * part);
}

/** What lasts for some time of the film and is there at `time`. */
export const isOn = ({ start, end }: { start: number; end: number }, time: number) => start <= time && time < end;

/** The pictures that can be seen at a time, the lowest first. */
export const layersAt = ({ elements }: Film2d, time: number) => elements.filter((element) => isOn(element, time)).flatMap(({ start, layers }) => layers.toReversed().map((layer) => ({ layer, since: time - start })));

/** The subtitles at a time, as numbers of lines. */
export const subtitlesAt = ({ elements }: Film2d, time: number) => elements.flatMap(({ subtitles }) => subtitles.filter((subtitle) => isOn(subtitle, time)).map(({ line }) => line));

/** Everything the film needs, the first first, at some time from `time` until `ahead` seconds later. */
export function neededFrom({ elements }: Film2d, time: number, ahead: number) {
  const soon = elements.filter(({ start, end }) => start <= time + ahead && end > time).sort((a, b) => a.start - b.start);
  return { sprites: new Set(soon.flatMap(({ layers }) => layers.map(({ sprite }) => sprite))), sounds: new Set(soon.flatMap(({ sounds }) => sounds.map(({ id }) => id))) };
}
