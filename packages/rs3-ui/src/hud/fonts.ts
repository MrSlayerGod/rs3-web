import { decodeFontMetrics, FONT_METRICS_INDEX, type FontMetrics } from "../../../rs3-formats/src/fontMetrics.ts";
import { TEXT_ICONS } from "../scriptConfig.ts";
import { advanceOf, glyphOf, lineWidth, plainWidthIn, runsOf } from "../../../rs3-formats/src/text.ts";
import { canvasOf, css } from "../canvas.ts";
import type { Files, Pictures } from "./pictures.ts";

const VECTOR_FONTS = 59;
const fontFamily = (source: number) => `rs3-${source}`;
/** The live client draws the letters one pixel smaller than the cache says (docs/formats/fonts.md). */
const fontOf = (source: number, size: number) => `${size - 1}px ${fontFamily(source)}`;

/** How high above the baseline a line through a text is, of how far the font reaches up; UNRESOLVED: our guess. */
const STRIKE = 0.3;

/** Measures and writes lines of a font. `write` takes the left end of the baseline. */
export interface Pen { ascent: number; lineBox: number; widthOf(text: string): number; write(g: CanvasRenderingContext2D, text: string, x: number, baseline: number, colour: number, shadow?: boolean): void }

/** The fonts of the cache: pictures of letters, and vector fonts the browser draws. */
export class Fonts {
  private readonly files: Files;
  private readonly pictures: Pictures;
  private readonly onLoad: () => void;
  private readonly pens = new Map<number, Pen | null>();
  private readonly faces = new Set<number>();
  private readonly ruler = canvasOf(1, 1).g;

  constructor(files: Files, pictures: Pictures, onLoad: () => void) { this.files = files; this.pictures = pictures; this.onLoad = onLoad; }

  /** Load a vector font (index 59) under the name `measure` and the painter use. */
  async loadFace(source: number) {
    if (this.faces.has(source)) return;
    this.faces.add(source);
    const data = await this.files.file(VECTOR_FONTS, source, 0);
    if (data) document.fonts.add(await new FontFace(fontFamily(source), new Uint8Array(data)).load());
  }
  /** Width of text in a vector font. */
  measure = (text: string, source: number, size: number) => {
    this.ruler.font = fontOf(source, size);
    return this.ruler.measureText(text).width;
  };

  /** How far a vector font reaches above and below its baseline. */
  height = (source: number, size: number) => {
    this.ruler.font = fontOf(source, size);
    const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = this.ruler.measureText("Hg");
    return { ascent, descent };
  };

  /** Undefined until the font has loaded. */
  pen(id: number): Pen | undefined {
    const known = this.pens.get(id);
    if (known === undefined) {
      this.pens.set(id, null);
      this.files.file(FONT_METRICS_INDEX, id, 0).then(async (data) => {
        const metrics = decodeFontMetrics(data!);
        if (metrics.kind === "vector") await this.loadFace(metrics.sourceId);
        this.pens.set(id, metrics.kind === "vector" ? this.vectorPen(metrics) : this.bitmapPen(metrics, metrics.spriteId ?? id));
        this.onLoad();
      }).catch((e) => console.error(`font ${id}:`, e));
    }
    return known ?? undefined;
  }

  private vectorPen({ size, sourceId }: Extract<FontMetrics, { kind: "vector" }>): Pen {
    const { ascent, descent } = this.height(sourceId, size), font = fontOf(sourceId, size);
    return this.penOf(ascent, ascent + descent, (text) => this.measure(text, sourceId, size), (g, text, x, baseline, colour) => {
      g.font = font; g.textBaseline = "alphabetic"; g.fillStyle = css(colour);
      g.fillText(text, x, baseline);
    });
  }

  private bitmapPen(metrics: Extract<FontMetrics, { kind: "bitmap" }>, spriteId: number): Pen {
    const scale = metrics.scale || 1;
    return this.penOf(metrics.maxAscent / scale, (metrics.maxAscent + metrics.maxDescent) / scale, plainWidthIn(metrics), (g, text, x, baseline, colour) => {
      const plain = this.pictures.sprite(spriteId);
      if (!plain) return;
      const sheet = this.pictures.tint(`sprite ${spriteId}`, plain, colour, "source-in"), top = baseline - (metrics.baseline ?? metrics.uppercaseAscent) / scale;
      for (const ch of text) {
        const { x: from, y, width, height, bearingY } = glyphOf(metrics, ch);
        if (width && height) g.drawImage(sheet, from, y, width, height, x, top + bearingY / scale, width / scale, height / scale);
        x += advanceOf(metrics, ch);
      }
    });
  }

  /** Adds colours, shadows and icons to a way of writing plain text. */
  private penOf(ascent: number, lineBox: number, plainWidth: (text: string) => number, plain: (g: CanvasRenderingContext2D, text: string, x: number, baseline: number, colour: number) => void): Pen {
    const iconOf = (icon: number) => this.pictures.sprite(TEXT_ICONS, icon), iconWidth = (icon: number) => iconOf(icon)?.width ?? 0;
    return {
      ascent, lineBox, widthOf: (text) => lineWidth(text, plainWidth, iconWidth),
      write(g, text, x, baseline, colour, shadow = false) {
        for (const run of runsOf(text, colour)) {
          if (run.icon !== undefined) {
            const image = iconOf(run.icon);
            if (image) g.drawImage(image, x, baseline - image.height);
            x += image?.width ?? 0;
          } else {
            if (shadow) plain(g, run.text, x + 1, baseline + 1, 0);
            plain(g, run.text, x, baseline, run.colour);
            const width = plainWidth(run.text);
            if (run.strike !== undefined) { g.fillStyle = css(run.strike); g.fillRect(x, Math.round(baseline - ascent * STRIKE), width, 1); }
            x += width;
          }
        }
      },
    };
  }
}
