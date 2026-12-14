import type { GroupBox, InterfaceComponent } from "../../../rs3-formats/src/interfaceComponent.ts";
import { shrink, type Rect } from "../layout.ts";
import { Fonts } from "./fonts.ts";
import type { Placed } from "./hud.ts";
import { ICON_HEIGHT, ICON_WIDTH, type ModelPictures } from "./models.ts";
import { css } from "../canvas.ts";
import { Pictures, type Files } from "./pictures.ts";
import type { Dragged } from "./pointer.ts";
import { listBody, type OpenList } from "./lists.ts";
import { optionBox } from "./radio.ts";
import { cutLines, keepColours } from "./text.ts";

type Content = InterfaceComponent["content"];
type Of<K extends Content["kind"]> = Extract<Content, { kind: K }>;
type Graphic = Omit<Of<"graphic">, "kind">;
type Text = Omit<Of<"text">, "kind">;
type Widget = Of<"button" | "check" | "input" | "list">;

/** What the painter has to know about the mouse, the keyboard and the time. */
export interface Scene {
  seconds: number;
  dragged: Dragged | null;
  focused: number | null;
  /** the drop-down list that is open, and the row of it under the mouse */
  list: OpenList & { row: number; node: Placed } | null;
  /** `part`: of the component, if not all of it */
  isOver(uid: number, part?: Rect): boolean;
  isPressed(uid: number, part?: Rect): boolean;
  /** Draws a component the game fills in itself, such as the minimap; false leaves it to the painter. */
  special(g: CanvasRenderingContext2D, node: Placed): boolean;
}

const TILED = 1, FILLED = 1;
/** "p11_full": the amount on an item. */
const AMOUNT_FONT = 66, AMOUNT_BASELINE = 10;
/** A component being dragged is drawn see-through. */
const DRAGGED_ALPHA = 0.5;
const WHITE = 0xffffff;
/** The colour a picture is tinted with: its own, or else that of what it belongs to. */
const tintOf = (...colours: number[]) => colours.find((colour) => colour && colour !== WHITE) ?? WHITE;
const CARET_SECONDS = 0.5;

const aligned = (room: number, size: number, alignment: number) => (alignment === 1 ? Math.floor((room - size) / 2) : alignment === 2 ? room - size : 0);
const overlap = (a: Rect, b: Rect): Rect => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y };
};
const empty = ({ width, height }: Rect) => width <= 0 || height <= 0;
/** Moves edges to the nearest pixel of the screen: where one of ours is not a whole number of those, what touches would show a seam. */
function onPixels(g: CanvasRenderingContext2D): (box: Rect) => Rect {
  const { a, b, c, d, e, f } = g.getTransform();
  if (b || c) return (box) => box; // turned
  const near = (at: number, scale: number, from: number) => (Math.round(at * scale + from) - from) / scale;
  // a thin line stays one
  const size = (start: number, end: number, length: number, scale: number) => (length > 0 ? Math.max(end - start, 1 / scale) : 0);
  return ({ x, y, width, height }) => { const left = near(x, a, e), top = near(y, d, f); return { x: left, y: top, width: size(left, near(x + width, a, e), width, a), height: size(top, near(y + height, d, f), height, d) }; };
}
const clipTo = (g: CanvasRenderingContext2D, box: Rect) => { const { x, y, width, height } = onPixels(g)(box); g.beginPath(); g.rect(x, y, width, height); g.clip(); };

/** How an item's amount is told: exact and yellow, then in thousands, then in millions. */
export function amountText(amount: number): { text: string; colour: number } {
  if (amount < 100_000) return { text: String(amount), colour: 0xffff00 };
  if (amount < 10_000_000) return { text: `${Math.floor(amount / 1000)}K`, colour: 0xffffff };
  return { text: `${Math.floor(amount / 1_000_000)}M`, colour: 0x00ff80 };
}

/** Which of the states below each other in its sprite a button shows; `feedback` says how many there are (docs/formats/interfaces.md). */
export function buttonFrame(feedback: number, { enabled, over, pressed, toggled }: { enabled: boolean; over: boolean; pressed: boolean; toggled: boolean }): { frame: number; frames: number } {
  const state = !enabled ? 3 : pressed ? 2 : over ? 1 : 0;
  if (feedback === 1 || feedback === 4) return { frame: state + (toggled ? 4 : 0), frames: 8 };
  if (feedback === 2) return { frame: toggled && enabled ? 4 : state, frames: 5 };
  return { frame: toggled && enabled && state === 0 ? 2 : state, frames: 4 };
}

/** Draws placed components on a canvas. Pictures and fonts load when first needed; `onLoad` says when there is more to draw. */
export class Painter {
  readonly pictures: Pictures;
  readonly fonts: Fonts;
  private readonly models: ModelPictures;

  constructor(files: Files, models: ModelPictures, onLoad: () => void) {
    this.models = models;
    this.pictures = new Pictures(files, onLoad);
    this.fonts = new Fonts(files, this.pictures, onLoad);
  }

  /** Draw what is inside `area` anew. Only layers clip what is in them. */
  paint(g: CanvasRenderingContext2D, placed: Placed[], area: Rect, scene: Scene) {
    g.save();
    clipTo(g, area);
    g.clearRect(area.x - 1, area.y - 1, area.width + 2, area.height + 2); // no more than the clip
    const floating: { node: Placed; clip: Rect }[] = [];
    this.all(g, placed, area, scene, floating);
    if (scene.list) this.openList(g, scene.list);
    for (const { node } of floating) {
      g.save();
      g.globalAlpha = DRAGGED_ALPHA;
      g.translate(scene.dragged!.x, scene.dragged!.y);
      this.one(g, node, node.box, scene, []);
      g.restore();
    }
    g.restore();
  }

  private all(g: CanvasRenderingContext2D, placed: Placed[], clip: Rect, scene: Scene, floating: { node: Placed; clip: Rect }[]) {
    for (const node of placed) {
      if (scene.dragged?.uid !== node.uid) this.one(g, node, clip, scene, floating);
      else if (scene.dragged.floats) floating.push({ node, clip });
      else {
        const { x, y } = scene.dragged;
        g.save();
        g.translate(x, y);
        this.one(g, node, { ...clip, x: clip.x - x, y: clip.y - y }, scene, floating);
        g.restore();
      }
    }
  }

  private one(g: CanvasRenderingContext2D, node: Placed, clip: Rect, scene: Scene, floating: { node: Placed; clip: Rect }[]) {
    const { box, children, definition: { content } } = node;
    const room = overlap(clip, box), alpha = g.globalAlpha;
    if (!empty(room) && scene.special(g, node)) return;
    if (content.kind !== "layer") {
      // a line can be flat, and a model or a text larger than its box
      if (empty(room) && content.kind !== "line" && content.kind !== "model" && content.kind !== "text") return;
      if ("transparency" in content) g.globalAlpha = alpha * (1 - content.transparency / 255);
      this.content(g, node, scene);
      g.globalAlpha = alpha;
    }
    if (empty(room)) return;
    if (content.kind === "layer" && content.groupBox) this.groupBox(g, box, content.groupBox);
    if (!children.length) return;
    g.save();
    clipTo(g, room);
    this.all(g, children, room, scene, floating);
    g.restore();
  }

  private content(g: CanvasRenderingContext2D, node: Placed, scene: Scene) {
    const { uid, box, definition: { content } } = node, { x, y, width, height } = box;
    switch (content.kind) {
      case "line":
        g.strokeStyle = css(content.colour); g.lineWidth = Math.max(1, content.width);
        g.beginPath(); g.moveTo(x, content.reversed ? y + height : y); g.lineTo(x + width, content.reversed ? y : y + height); g.stroke();
        break;
      case "rectangle":
        g.fillStyle = g.strokeStyle = css(content.colour); g.lineWidth = 1;
        if (content.fillFlags & FILLED) { const to = onPixels(g)(box); g.fillRect(to.x, to.y, to.width, to.height); } else g.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
        break;
      case "graphic": this.graphic(g, box, content); break;
      case "text": this.text(g, box, content); break;
      case "model": this.models.draw(g, node, scene.seconds); break;
      case "radio": this.radio(g, uid, box, content, scene); break;
      case "button": case "check": case "input": case "list": this.widget(g, uid, box, content, scene); break;
    }
  }

  private graphic(g: CanvasRenderingContext2D, box: Rect, content: Graphic) {
    const { item, outline, shadow, colour } = content;
    if (item) { this.item(g, box, item, outline, shadow); return; }
    const id = content.spriteId ?? -1, key = `sprite ${id}`, plain = id < 0 ? undefined : this.pictures.sprite(id);
    if (!plain) return;
    const coloured = colour && colour !== WHITE ? this.pictures.tint(key, plain, colour, "multiply") : plain;
    const image = this.pictures.edged(`${key} ${colour}`, coloured, outline, shadow), { width, height } = box;
    g.save();
    g.translate(box.x + width / 2, box.y + height / 2);
    g.rotate((-content.rotation * Math.PI * 2) / 65536);
    g.scale(content.flipHorizontal ? -1 : 1, content.flipVertical ? -1 : 1);
    g.translate(-width / 2, -height / 2);
    this.stretch(g, image, { x: 0, y: 0, width: image.width, height: image.height }, { x: 0, y: 0, width, height }, content);
    g.restore();
  }

  private item(g: CanvasRenderingContext2D, { x, y, width, height }: Rect, { id, amount, number }: NonNullable<Graphic["item"]>, outline: number, shadow: number) {
    const icon = this.models.itemIcon(id, amount, { outline, shadow });
    if (icon) g.drawImage(icon, x, y, width, height);
    const pen = this.fonts.pen(AMOUNT_FONT);
    if (!pen || number === "none" || amount < 0 || (number === "some" && amount === 1)) return;
    const { text, colour } = amountText(amount);
    g.save();
    g.translate(x, y); g.scale(width / ICON_WIDTH, height / ICON_HEIGHT);
    pen.write(g, text, 0, AMOUNT_BASELINE, colour, true);
    g.restore();
  }

  /** Fill a box with part of a picture: repeated, or stretched with its edges kept as they are. */
  private stretch(g: CanvasRenderingContext2D, image: HTMLCanvasElement, part: Rect, box: Rect, { flags, edges }: Pick<Graphic, "flags" | "edges">) {
    const [left, right, top, bottom] = edges ? [edges.left, edges.right, edges.top, edges.bottom].map((edge) => (edge === 255 ? 0 : edge)) : [0, 0, 0, 0];
    /** pieces of one direction: where they come from, where they go */
    const cut = (from: number, size: number, to: number, room: number, first: number, last: number) =>
      [[from, first, to, first], [from + first, size - first - last, to + first, room - first - last], [from + size - last, last, to + room - last, last]].filter(([, have, , want]) => have > 0 && want > 0);
    const place = onPixels(g), down = cut(part.y, part.height, box.y, box.height, top, bottom), across = cut(part.x, part.width, box.x, box.width, left, right);
    for (const [fromY, haveY, toY, wantY] of down) for (const [fromX, haveX, toX, wantX] of across) {
      const stepX = flags & TILED ? haveX : wantX, stepY = flags & TILED ? haveY : wantY;
      for (let y = 0; y < wantY; y += stepY) for (let x = 0; x < wantX; x += stepX) {
        const w = Math.min(stepX, wantX - x), h = Math.min(stepY, wantY - y);
        const to = place({ x: toX + x, y: toY + y, width: w, height: h });
        if (!empty(to)) g.drawImage(image, fromX, fromY, (w * haveX) / stepX, (h * haveY) / stepY, to.x, to.y, to.width, to.height);
      }
    }
  }

  private groupBox(g: CanvasRenderingContext2D, box: Rect, { transparency, colour, background, header }: GroupBox) {
    const alpha = g.globalAlpha, { width, height } = header;
    const part = (at: Rect, sprite: Graphic) => { g.globalAlpha = alpha * (1 - transparency / 255) * (1 - sprite.transparency / 255); this.graphic(g, at, { ...sprite, colour: tintOf(sprite.colour, colour) }); };
    part(box, background);
    const top = { x: box.x + aligned(box.width, width, header.align) + header.x, y: box.y + header.y, width, height };
    if (!empty(top)) { part(top, header.sprite); g.globalAlpha = alpha * (1 - header.label.transparency / 255); this.text(g, top, header.label); }
    g.globalAlpha = alpha;
  }

  private widget(g: CanvasRenderingContext2D, uid: number, box: Rect, content: Widget, scene: Scene) {
    const { sprite, label, enabled, colour } = content, id = sprite.spriteId ?? -1, plain = id < 0 ? undefined : this.pictures.sprite(id), alpha = g.globalAlpha;
    const over = scene.isOver(uid), pressed = scene.isPressed(uid);
    if (plain) {
      const tint = tintOf(sprite.colour, colour), image = tint !== WHITE ? this.pictures.tint(`sprite ${id}`, plain, tint, "multiply") : plain;
      const { frame, frames } = content.kind === "input" || content.kind === "list" ? { frame: 0, frames: 1 }
        : buttonFrame(content.kind === "button" ? content.feedback : 1, { enabled, over, pressed, toggled: content.kind === "button" ? content.toggled : content.checked });
      const height = image.height / frames;
      g.globalAlpha = alpha * (1 - sprite.transparency / 255);
      this.stretch(g, image, { x: 0, y: frame * height, width: image.width, height }, content.kind === "check" ? checkBox(box, content) : box, sprite);
    }
    if (content.kind === "button" && sprite.item) this.item(g, shrink(box, content.margins), sprite.item, sprite.outline, sprite.shadow);
    g.globalAlpha = alpha * (1 - label.transparency / 255);
    if (content.kind === "list") this.chosen(g, box, content);
    else if (content.kind === "input") this.typed(g, shrink(box, content.margins), content, scene.focused === uid, scene.seconds);
    else if (content.kind === "button") this.text(g, shrink(box, content.margins), label);
    else { const { width } = checkBox(box, content); this.text(g, shrink(box, content.boxAlign === BOX_LEFT ? { left: width, right: 0, top: 0, bottom: 0 } : { left: 0, right: width, top: 0, bottom: 0 }), label); }
  }

  private radio(g: CanvasRenderingContext2D, uid: number, box: Rect, content: Of<"radio">, scene: Scene) {
    const { sprite, label, enabled, colour, options, buttonSize: size, labelSpacing } = content, plain = this.pictures.sprite(sprite.spriteId ?? -1), alpha = g.globalAlpha;
    const tint = tintOf(sprite.colour, colour), image = plain && tint !== WHITE ? this.pictures.tint(`sprite ${sprite.spriteId}`, plain, tint, "multiply") : plain;
    options.forEach(({ chosen, text }, i) => {
      const cell = optionBox(box, content, i), { frame, frames } = buttonFrame(1, { enabled, over: scene.isOver(uid, cell), pressed: scene.isPressed(uid, cell), toggled: chosen });
      g.globalAlpha = alpha * (1 - sprite.transparency / 255);
      if (image) this.stretch(g, image, { x: 0, y: (frame * image.height) / frames, width: image.width, height: image.height / frames }, { ...cell, width: size, height: size }, sprite);
      g.globalAlpha = alpha * (1 - label.transparency / 255);
      this.text(g, shrink(cell, { left: size + labelSpacing, right: 0, top: 0, bottom: 0 }), { ...label, text });
    });
    g.globalAlpha = alpha;
  }

  /** A closed list: its chosen entry, and the arrow at the right. */
  private chosen(g: CanvasRenderingContext2D, box: Rect, { entries, label, margins, button: { spriteId, size, offset } }: Of<"list">) {
    this.text(g, shrink(box, margins), { ...label, text: entries.find((entry) => entry.chosen)?.text ?? "" });
    const arrow = spriteId < 0 ? undefined : this.pictures.sprite(spriteId);
    if (arrow) g.drawImage(arrow, box.x + box.width - size - offset, box.y + Math.floor((box.height - size) / 2), size, size);
  }
  private openList(g: CanvasRenderingContext2D, { node, above, row }: NonNullable<Scene["list"]>) {
    const { content } = node.definition;
    if (content.kind !== "list") return;
    const { entries, rows, rowHeight, body, label, margins } = content, box = listBody(node), top = box.y + (body.edges?.top ?? 0);
    this.graphic(g, box, body);
    entries.slice(above, above + rows).forEach((entry, i) => {
      const line = { x: box.x, y: top + i * rowHeight, width: box.width, height: rowHeight }, back = i === row ? content.overColour : entry.chosen ? content.chosenColour : 0;
      if (back) { g.save(); g.globalAlpha *= (back & 255) / 255; g.fillStyle = css(back >>> 8); g.fillRect(line.x, line.y, line.width, line.height); g.restore(); }
      this.text(g, shrink(line, { ...margins, top: 0, bottom: 0 }), { ...label, text: entry.text });
    });
  }

  private typed(g: CanvasRenderingContext2D, box: Rect, { label, emptyText, emptyColour }: Of<"input">, focused: boolean, seconds: number) {
    const pen = label.fontId == null ? undefined : this.fonts.pen(label.fontId);
    if (!pen) return;
    if (!label.text && !focused) { this.text(g, box, { ...label, text: emptyText, colour: emptyColour & 0xffffff }); return; }
    const escaped = label.text.replace(/[<>]/g, (ch) => (ch === "<" ? "<lt>" : "<gt>")), caret = focused && Math.floor(seconds / CARET_SECONDS) % 2 === 0 ? "|" : "";
    this.text(g, box, { ...label, text: escaped + caret });
  }

  private text(g: CanvasRenderingContext2D, box: Rect, content: Text) {
    if (!content.text || content.fontId == null) return;
    const pen = this.fonts.pen(content.fontId);
    if (!pen) return;
    const step = content.lineHeight || Math.round(pen.lineBox);
    // a box with room for two lines wraps its text; letters below the line do not count for that
    const all = box.height >= 2 * (content.lineHeight || Math.round(pen.ascent)) ? cutLines(content.text, box.width, pen.widthOf) : keepColours(content.text.split(/<br>/i)), lines = content.lineLimit ? all.slice(0, content.lineLimit) : all;
    const top = box.y + aligned(box.height, pen.lineBox + (lines.length - 1) * step, content.verticalAlign);
    lines.forEach((line, i) => pen.write(g, line, box.x + aligned(box.width, pen.widthOf(line), content.horizontalAlign), top + i * step + pen.ascent, content.colour, content.shadow));
  }
}

const BOX_LEFT = -1;
/** Where the box of a checkbox is: at its left or its right, as high as the component unless a size is given. */
function checkBox({ x, y, width, height }: Rect, { boxAlign, boxSize }: Of<"check">): Rect {
  const size = boxSize || height;
  return { x: boxAlign === BOX_LEFT ? x : x + width - size, y: y + Math.floor((height - size) / 2), width: size, height: size };
}
