import { decodeSpriteFrames } from "../../../rs3-formats/src/sprite.ts";
import { canvasOf, css, pictureOf } from "../canvas.ts";
import { paintBeside } from "./models.ts";

const SPRITES = 8;
export type Files = { file(major: number, group: number, file: number): Promise<Uint8Array | null | undefined> };
/** Colours of the edges a picture can get, the inner one first. */
const EDGES = [0x000000, 0xffffff];

/** The sprites of the cache as canvases, also in other colours and with edges. They load when first asked for; `onLoad` says when there is more to draw. */
export class Pictures {
  private readonly files: Files;
  private readonly onLoad: () => void;
  private readonly sprites = new Map<number, HTMLCanvasElement[] | null>();
  private readonly changed = new Map<string, HTMLCanvasElement>();

  constructor(files: Files, onLoad: () => void) { this.files = files; this.onLoad = onLoad; }

  /** A picture, or undefined until it has loaded. */
  sprite(id: number, frame = 0): HTMLCanvasElement | undefined {
    const known = this.sprites.get(id);
    if (known === undefined) {
      this.sprites.set(id, null);
      this.files.file(SPRITES, id, 0).then((data) => {
        if (!data) return;
        this.sprites.set(id, decodeSpriteFrames(data).map((image) => (image.width && image.height ? pictureOf(image) : canvasOf(1, 1).canvas)));
        this.onLoad();
      }).catch((e) => console.error(`sprite ${id}:`, e));
    }
    return known?.[frame];
  }

  private once(name: string, image: HTMLCanvasElement, change: (g: CanvasRenderingContext2D) => void) {
    let done = this.changed.get(name);
    if (!done) {
      const { canvas, g } = canvasOf(image.width, image.height);
      g.drawImage(image, 0, 0);
      change(g);
      this.changed.set(name, (done = canvas));
    }
    return done;
  }

  /** `key` names the picture. "source-in" replaces its colour, "multiply" colours it. */
  tint(key: string, image: HTMLCanvasElement, colour: number, how: "source-in" | "multiply") {
    return this.once(`${key}:${how}:${colour}`, image, (g) => {
      g.globalCompositeOperation = how;
      g.fillStyle = css(colour); g.fillRect(0, 0, image.width, image.height);
      if (how === "multiply") { g.globalCompositeOperation = "destination-in"; g.drawImage(image, 0, 0); }
    });
  }

  /** With `outline` edges around what is in it, and a shadow to the lower right in a colour (0 for none). */
  edged(key: string, image: HTMLCanvasElement, outline: number, shadow: number) {
    if (!outline && !shadow) return image;
    return this.once(`${key}:edges:${outline}:${shadow}`, image, (g) => {
      const data = g.getImageData(0, 0, image.width, image.height);
      for (const colour of EDGES.slice(0, outline)) paintBeside(data, colour, [[-1, 0], [1, 0], [0, -1], [0, 1]]);
      if (shadow) paintBeside(data, shadow, [[-1, -1]]);
      g.putImageData(data, 0, 0);
    });
  }
}
