import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { Index } from "../../rs3-formats/src/archive.ts";
import { decodeEnumType } from "../../rs3-formats/src/enumType.ts";
import { decodeFilm2d, FILM_INDEX, filmLength, isOn, layersAt, neededFrom, subtitlesAt, valuesAt, type Film2d } from "../../rs3-formats/src/film2d.ts";
import { decodeSprite } from "../../rs3-formats/src/sprite.ts";
import { css } from "../../rs3-ui/src/canvas.ts";
import type { Pen } from "../../rs3-ui/src/hud/fonts.ts";
import { cutLines } from "../../rs3-ui/src/hud/text.ts";
import type { Rect } from "../../rs3-ui/src/layout.ts";
import type { FilmSound } from "./audio/filmSound.ts";

const SPRITES = 8;
/** So much of what comes is fetched before it is needed, as the live client does. */
const AHEAD_SECONDS = 2.5;
/** The window should open with the film; after this long without it nobody is to see it any more. */
const UNSEEN_MS = 10_000;
/** The lines between the film and the bars beside or above it. */
const EDGE = 0x222222;
/** Pixels of the interface: the box behind the subtitles, and how far above the film's lower edge their text ends. */
const BOX_SIDE = 30, BOX_ABOVE = 20, BOX_BELOW = 20, TEXT_FROM_BOTTOM = 50, BOX_COLOUR = "rgb(0 0 0 / 40%)", WHITE = 0xffffff;

/** Where a film of one size is shown inside a box of another: as large as it fits, in the middle. */
export function fitted({ width, height }: { width: number; height: number }, box: Rect): Rect & { scale: number } {
  const scale = Math.min(box.width / width, box.height / height), shown = { width: width * scale, height: height * scale };
  return { x: box.x + (box.width - shown.width) / 2, y: box.y + (box.height - shown.height) / 2, ...shown, scale };
}

/**
 * Plays one of the game's films of pictures (docs/formats/films.md). Its sound is the clock. Pictures come shortly before
 * they are needed and go right after: all those of "Necromancy!" together take 255 MB. The film waits for what has not
 * come yet; what the cache doesn't have is left out.
 */
export class FilmPlayer {
  readonly id: number;
  private readonly cache: Pick<CacheClient, "groupFiles" | "forget" | "fileById">;
  private readonly sound: FilmSound;
  private readonly onEnd: () => void;
  private film: Film2d | null = null;
  private texts: ReadonlyMap<number, number | string> = new Map();
  /** null for what is not there */
  private readonly pictures = new Map<number, ImageBitmap | null>();
  private readonly sounds = new Map<number, AudioBuffer | null>();
  private fetching = false;
  /** seconds of the film */
  time = 0;
  private began = false;
  private over = false;
  private closed = false;
  private wasSeen = false;
  private unseenMs = 0;

  /** `onEnd` is called once, when it was played to its end or can't be played. */
  constructor(id: number, cache: FilmPlayer["cache"], sound: FilmSound, onEnd: () => void) {
    this.id = id; this.cache = cache; this.sound = sound; this.onEnd = onEnd;
    this.open().catch((e) => { console.error(`film ${id}:`, e); this.finish(); });
  }

  private async open() {
    const [data] = (await this.cache.groupFiles(FILM_INDEX, this.id)).values(), film = decodeFilm2d(data), texts = await this.cache.fileById(Index.Enums, film.texts);
    if (texts) this.texts = decodeEnumType(texts).values;
    this.film = film;
  }

  /** Once per drawn frame; `isShown` is whether its window is open. False once that has gone: then it is closed. */
  update(passedMs: number, isShown: boolean): boolean {
    if (!isShown && (this.wasSeen || (this.unseenMs += passedMs) > UNSEEN_MS)) this.close();
    if (this.closed) return false;
    this.wasSeen ||= isShown;
    const { film } = this;
    if (!film || this.over) return true;
    void this.fetch(film);
    const { sprites, sounds } = neededFrom(film, this.time, this.began ? 0 : AHEAD_SECONDS);
    if (!isShown || [...sprites].some((id) => !this.pictures.has(id)) || [...sounds].some((id) => !this.sounds.has(id))) { this.sound.wait(); return true; }
    if (this.began) this.time += this.sound.passed(passedMs / 1000); else { this.began = true; this.sound.passed(0); }
    for (const { start, end, sounds } of film.elements) for (const { id } of sounds) {
      const buffer = this.sounds.get(id);
      if (!isOn({ start, end }, this.time)) this.sound.stop(id); else if (buffer) this.sound.play(id, buffer, this.time - start);
    }
    this.drop(film);
    if (this.time >= filmLength(film)) this.finish();
    return true;
  }

  /** It is over, also because the player skips it. */
  finish() {
    if (this.over || this.closed) return;
    this.over = true;
    this.letGo();
    this.onEnd();
  }
  /** Ends it without a word, as its window is gone. */
  close() { this.closed = true; this.letGo(); }
  private letGo() {
    this.sound.end();
    for (const picture of this.pictures.values()) picture?.close();
    this.pictures.clear();
    this.sounds.clear();
  }

  /** One after the other, the next one needed first: a large picture takes ten milliseconds to unpack, which must not all fall into one frame. */
  private async fetch(film: Film2d) {
    if (this.fetching) return;
    this.fetching = true;
    for (;;) {
      const { sprites, sounds } = neededFrom(film, this.time, AHEAD_SECONDS), sprite = [...sprites].find((id) => !this.pictures.has(id)), sound = [...sounds].find((id) => !this.sounds.has(id));
      if (this.over || this.closed || (sprite === undefined && sound === undefined)) break;
      if (sound !== undefined) this.keep(this.sounds, sound, await this.sound.load(sound));
      else this.keep(this.pictures, sprite!, await this.picture(sprite!));
    }
    this.fetching = false;
  }
  private keep<T>(where: Map<number, T>, id: number, what: T) {
    if (!this.over && !this.closed) where.set(id, what); else if (what instanceof ImageBitmap) what.close();
  }
  private async picture(id: number) {
    try {
      const [data] = (await this.cache.groupFiles(SPRITES, id)).values(), { rgba, width, height } = decodeSprite(data);
      this.cache.forget(SPRITES, id);
      return await createImageBitmap(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height));
    } catch (e) { console.error(`film ${this.id}, sprite ${id}:`, e); return null; }
  }
  private drop(film: Film2d) {
    const { sprites, sounds } = neededFrom(film, this.time, AHEAD_SECONDS);
    for (const [id, picture] of this.pictures) if (!sprites.has(id)) { picture?.close(); this.pictures.delete(id); }
    for (const id of this.sounds.keys()) if (!sounds.has(id)) this.sounds.delete(id);
  }

  /** Megabytes of pictures at this moment, for the console. */
  get megabytes() { return [...this.pictures.values()].reduce((sum, picture) => sum + (picture ? picture.width * picture.height * 4 : 0), 0) / 1e6; }

  /** Fills a box with what there is to see now; `pen` writes the subtitles. */
  draw(g: CanvasRenderingContext2D, box: Rect, pen: Pen | undefined) {
    const { film } = this;
    g.save();
    g.beginPath(); g.rect(box.x, box.y, box.width, box.height); g.clip();
    g.fillStyle = css(0); g.fillRect(box.x, box.y, box.width, box.height);
    if (film && this.began && !this.over) {
      const shown = fitted(film, box);
      this.drawPictures(g, film, shown);
      g.fillStyle = css(EDGE);
      if (shown.y >= box.y + 1) for (const y of [shown.y - 1, shown.y + shown.height]) g.fillRect(box.x, y, box.width, 1);
      if (shown.x >= box.x + 1) for (const x of [shown.x - 1, shown.x + shown.width]) g.fillRect(x, box.y, 1, box.height);
      if (pen) for (const line of subtitlesAt(film, this.time)) subtitle(g, String(this.texts.get(line) ?? ""), shown, pen);
    }
    g.restore();
  }

  private drawPictures(g: CanvasRenderingContext2D, film: Film2d, { x, y, width, height, scale }: ReturnType<typeof fitted>) {
    g.save();
    g.beginPath(); g.rect(x, y, width, height); g.clip();
    g.translate(x, y); g.scale(scale, scale);
    for (const { layer, since } of layersAt(film, this.time)) {
      const image = this.pictures.get(layer.sprite), alpha = Math.trunc(valuesAt(layer.alpha, since)[0] * 255);
      if (!image || alpha <= 0) continue;
      const [middleX, middleY] = valuesAt(layer.position, since), [wide, high] = valuesAt(layer.size, since);
      g.save();
      g.globalAlpha = Math.min(1, alpha / 255);
      g.translate(middleX, middleY); g.rotate(valuesAt(layer.turn, since)[0] * Math.PI / 180); g.scale(wide, high); // below zero it is mirrored
      g.drawImage(image, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
      g.restore();
    }
    g.restore();
  }
}

/** White in the middle, over a dark box. */
function subtitle(g: CanvasRenderingContext2D, text: string, film: Rect, pen: Pen) {
  if (!text) return;
  const lines = cutLines(text, film.width, pen.widthOf), widths = lines.map(pen.widthOf), width = Math.max(...widths), height = lines.length * pen.lineBox;
  const middle = film.x + film.width / 2, top = film.y + film.height - height - TEXT_FROM_BOTTOM;
  g.fillStyle = BOX_COLOUR;
  g.fillRect(middle - width / 2 - BOX_SIDE, top - BOX_ABOVE, width + 2 * BOX_SIDE, height + BOX_ABOVE + BOX_BELOW);
  lines.forEach((line, i) => pen.write(g, line, Math.round(middle - widths[i] / 2), Math.round(top + i * pen.lineBox + pen.ascent), WHITE));
}
