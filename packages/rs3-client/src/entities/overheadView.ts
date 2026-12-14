import { hitmarkText, type HitmarkType } from "../../../rs3-formats/src/hitmarkType.ts";
import { decodeSpriteFrames } from "../../../rs3-formats/src/sprite.ts";
import { Index } from "../../../rs3-formats/src/archive.ts";
import type { CacheClient } from "../../../rs3-formats/src/client.ts";
import { shownId, type GameVars } from "../../../rs3-formats/src/morph.ts";
import type { Rs3ThreeWorldRenderer } from "../../../rs3-render/src/world/Rs3ThreeWorldRenderer.ts";
import { Fonts } from "../../../rs3-ui/src/hud/fonts.ts";
import { Pictures } from "../../../rs3-ui/src/hud/pictures.ts";
import type { Being } from "./being.ts";
import type { Entities } from "./entities.ts";
import type { Hint } from "./hints.ts";

/** Font of words above heads ("b12_full" in the cache), and their colour. */
const WORDS_FONT = 69, WORDS_COLOUR = 0xffff00;
/** Pictures of the arrows above what a hint points at ("hint_headicons"). */
const HINT_SPRITES = 11, BOB_PIXELS = 5, BOB_MS = 1000;
/** From the top of a hit mark to the baseline of its text and to its middle, in pixels. */
const HIT_BASELINE = 15, HIT_MIDDLE = 12;
/** Room between a head and what is above it, in tiles. */
const ABOVE_HEAD = 0.1;

type Screen = { x: number; y: number };

/** Draws hit marks, bars, words and arrows over the world, from the game's own sprites and fonts. */
export class OverheadView {
  private readonly canvas = document.createElement("canvas");
  private readonly g = this.canvas.getContext("2d")!;
  private readonly world: Rs3ThreeWorldRenderer;
  private readonly entities: Entities;
  private readonly vars: GameVars;
  private readonly pictures: Pictures;
  private readonly fonts: Fonts;
  private hintImages: HTMLCanvasElement[] = [];
  private empty = true;

  constructor(world: Rs3ThreeWorldRenderer, entities: Entities, cache: CacheClient, vars: GameVars) {
    this.world = world; this.entities = entities; this.vars = vars;
    this.pictures = new Pictures(cache, () => {});
    this.fonts = new Fonts(cache, this.pictures, () => {});
    this.canvas.id = "overheads"; // index.html hides it together with the world
    this.canvas.style.cssText = "position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none";
    document.getElementById("world")!.after(this.canvas);
    cache.file(Index.Sprites, HINT_SPRITES, 0).then((data) => {
      this.hintImages = decodeSpriteFrames(data!).map(({ width, height, rgba }) => {
        const image = document.createElement("canvas");
        image.width = width; image.height = height;
        image.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
        return image;
      });
    }).catch((e) => console.error("hint arrows:", e));
  }

  resize() { this.canvas.width = Math.round(innerWidth * devicePixelRatio); this.canvas.height = Math.round(innerHeight * devicePixelRatio); }

  /** Once per frame, after the world is drawn. */
  draw() {
    const { g } = this;
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    if (!this.empty) g.clearRect(0, 0, innerWidth, innerHeight);
    this.empty = true;
    for (const being of this.entities.all) this.drawAbove(being);
    for (const hint of this.entities.hints) this.drawHint(hint);
    g.globalAlpha = 1;
  }

  private drawAbove(being: Being) {
    const { now } = this.entities, { overhead } = being, hits = overhead.drawnHits(now), bars = overhead.drawnBars(now), words = overhead.words && overhead.words.until > now ? overhead.words.text : null;
    if (!hits.length && !bars.length && !words) return;
    const head = this.world.screenOf(being.x, being.y, being.plane, being.height + ABOVE_HEAD), middle = this.world.screenOf(being.x, being.y, being.plane, being.height / 2);
    if (!head || !middle) return;
    this.empty = false;
    let top = head.y;
    for (const { type, fill, opacity } of bars) {
      const back = this.pictures.sprite(type.background), full = this.pictures.sprite(type.fill);
      if (!back || !full) continue;
      const x = Math.round(head.x - back.width / 2), y = Math.round(top - back.height), width = fill > 0 ? Math.max(2, Math.floor((fill * back.width) / 255)) : 0;
      this.g.globalAlpha = opacity;
      this.g.drawImage(back, x, y);
      if (width) this.g.drawImage(full, x, y, width, back.height);
      const over = type.overlay < 0 ? undefined : this.pictures.sprite(type.overlay), marker = type.marker < 0 ? undefined : this.pictures.sprite(type.marker);
      if (over) this.g.drawImage(over, x + Math.trunc((back.width - over.width) / 2), y + Math.trunc((back.height - over.height) / 2));
      if (marker) this.g.drawImage(marker, x + width - (marker.width >> 1), y + Math.trunc((back.height - marker.height) / 2));
      top -= back.height + type.gap;
    }
    if (words) this.drawWords(words, { x: head.x, y: top });
    for (const hit of hits) {
      const type = this.shownMark(hit.mark);
      if (type) this.drawHit(type, hitmarkText(type, hit.amount), { x: middle.x + hit.x, y: middle.y + hit.y }, hit.opacity);
    }
  }

  private drawWords(text: string, { x, y }: Screen) {
    const pen = this.fonts.pen(WORDS_FONT);
    if (!pen) return;
    this.g.globalAlpha = 1;
    pen.write(this.g, text, Math.round(x - pen.widthOf(text) / 2), Math.round(y - pen.lineBox + pen.ascent), WORDS_COLOUR, true);
  }

  /** Some hit marks are shown as another, depending on the player's settings. */
  private shownMark(mark: number): HitmarkType | null | undefined {
    const type = this.entities.configs.hitmarks.get(mark), morph = type?.morph;
    return morph ? this.entities.configs.hitmarks.get(shownId(morph, this.vars)) : type;
  }

  /** From left to right: the icon, the left end, the middle as often as the text needs it, the right end. */
  private drawHit(type: HitmarkType, text: string, at: Screen, opacity: number) {
    const image = (id: number) => (id < 0 ? undefined : this.pictures.sprite(id));
    const pen = type.font < 0 ? undefined : this.fonts.pen(type.font), icon = image(type.icon), left = image(type.left), middle = image(type.middle), right = image(type.right);
    const textWidth = pen && text ? pen.widthOf(text) : 0, times = middle ? Math.floor(textWidth / middle.width) + 1 : 0, inside = middle ? times * middle.width : textWidth;
    const iconWidth = (icon?.width ?? 0) + 2, width = iconWidth + (left?.width ?? 0) + inside + (right?.width ?? 0);
    let x = Math.round(at.x - width / 2);
    const top = Math.round(at.y) - HIT_MIDDLE, y = top + type.backgroundY, textX = x + iconWidth + (left?.width ?? 0) + (inside - textWidth) / 2;
    this.g.globalAlpha = opacity;
    if (icon) this.g.drawImage(icon, x, top);
    x += iconWidth + type.backgroundX;
    if (left) { this.g.drawImage(left, x, y); x += left.width; }
    for (let i = 0; i < times; i++, x += middle!.width) this.g.drawImage(middle!, x, y);
    if (right) this.g.drawImage(right, x, y);
    if (pen && text) pen.write(this.g, text, Math.round(textX), top + HIT_BASELINE + type.textY, type.colour);
  }

  private drawHint({ x, y, plane, height, sprite, npc }: Hint) {
    const image = this.hintImages[sprite], at = image && this.world.screenOf(x, y, plane, height + (npc?.height ?? 0));
    if (!at) return;
    this.empty = false;
    this.g.globalAlpha = 1;
    this.g.drawImage(image, Math.round(at.x - image.width / 2), Math.round(at.y - image.height - Math.abs(Math.sin((performance.now() / BOB_MS) * Math.PI)) * BOB_PIXELS));
  }
}
