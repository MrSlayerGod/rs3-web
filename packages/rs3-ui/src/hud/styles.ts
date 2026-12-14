import { ByteReader } from "../../../rs3-formats/src/bytes.ts";
import type { Edges, InterfaceComponent } from "../../../rs3-formats/src/interfaceComponent.ts";
import type { SyncCache } from "../scriptConfig.ts";

const STYLESHEETS = 60;
export const STYLE_NONE = -1;
const NO_PARENT = 0xffff;
type Content = InterfaceComponent["content"];
interface Sheet { parent: number | null; values: Map<number, number> }

/** Settings are stored under the hash of their name. */
const hash = (name: string) => [...name].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 0);

/**
 * The game's stylesheets (index 60, docs/formats/interfaces.md): named settings for the looks of buttons and the like.
 * A sheet has a parent for what it does not say itself.
 */
export class Styles {
  private readonly sheets = new Map<number, Sheet>();
  private readonly cache: SyncCache;
  constructor(cache: SyncCache) { this.cache = cache; }

  sheet(id: number): Sheet | undefined {
    let sheet = this.sheets.get(id);
    if (!sheet) {
      const data = this.cache.file(STYLESHEETS, id, 0);
      if (!data) return undefined;
      const r = new ByteReader(data), parent = r.u16(), values = new Map<number, number>();
      for (let left = r.u16(); left > 0; left--) { r.u8(); const key = r.i32(); values.set(key, r.i32()); }
      this.sheets.set(id, (sheet = { parent: parent === NO_PARENT ? null : parent, values }));
    }
    return sheet;
  }

  /** A setting, from the sheet itself or the nearest parent that has one of these names; the first name goes first. */
  value(id: number, ...names: string[]): number | undefined {
    const keys = names.map(hash);
    for (let at: number | null = id; at !== null;) {
      const sheet = this.sheet(at);
      if (!sheet) return undefined;
      for (const key of keys) if (sheet.values.has(key)) return sheet.values.get(key);
      at = sheet.parent;
    }
    return undefined;
  }

  /** A component's content as the sheet wants it to look. */
  apply(id: number, content: Content): Content {
    const value = (...names: string[]) => this.value(id, ...names);
    const edges = (of: string, now: Edges | undefined): Edges => ({
      left: value(`${of}.left`, `${of}.horizontal`) ?? now?.left ?? 0, right: value(`${of}.right`, `${of}.horizontal`) ?? now?.right ?? 0,
      top: value(`${of}.top`, `${of}.vertical`) ?? now?.top ?? 0, bottom: value(`${of}.bottom`, `${of}.vertical`) ?? now?.bottom ?? 0,
    });
    /** sheets say how solid something is, components how see-through */
    const seeThrough = (name: string, now: number) => { const alpha = value(name); return alpha === undefined ? now : 255 - alpha; };
    const text = <T extends Extract<Content, { kind: "text" }> | Extract<Content, { kind: "button" }>["label"]>(of: string, now: T): T => ({
      ...now, fontId: value(`${of}.font`) ?? now.fontId, colour: value(`${of}.rgb`) ?? now.colour, transparency: seeThrough(`${of}.alpha`, now.transparency), shadow: (value(`${of}.enableshadow`) ?? Number(now.shadow)) === 1,
      horizontalAlign: value(`${of}.align.horizontal`) ?? now.horizontalAlign, verticalAlign: value(`${of}.align.vertical`) ?? now.verticalAlign,
    });
    if (content.kind === "text") return text("text", content);
    const picture = <T extends Extract<Content, { kind: "button" }>["sprite"]>(of: string, now: T): T => {
      const tiled = value(`${of}.enabletiling`);
      return { ...now, spriteId: value(of) ?? now.spriteId, colour: value(`${of}.rgb`) ?? now.colour, transparency: seeThrough(`${of}.alpha`, now.transparency),
        flags: tiled === undefined ? now.flags : (now.flags & ~1) | tiled, edges: edges(`${of}.edge`, now.edges) };
    };
    if (content.kind === "layer" && content.groupBox) {
      const { transparency, colour, margins, background, header } = content.groupBox, size = (name: "width" | "height" | "alignment" | "offset.x" | "offset.y") => value(`groupbox.header.${name}`);
      return { ...content, groupBox: {
        transparency: seeThrough("groupbox.tint.alpha", transparency), colour: value("groupbox.tint.rgb") ?? colour, margins: edges("groupbox.content.margin", margins), background: picture("groupbox.content.background.sprite", background),
        header: { sprite: picture("groupbox.header.background.sprite", header.sprite), label: text("groupbox.header.text", header.label),
          width: size("width") ?? header.width, height: size("height") ?? header.height, x: size("offset.x") ?? header.x, y: size("offset.y") ?? header.y, align: size("alignment") ?? header.align },
      } };
    }
    if (!("label" in content)) return content;
    const { kind } = content;
    if (kind === "radio") return { ...content, transparency: seeThrough("radiogroup.tint.alpha", content.transparency), colour: value("radiogroup.tint.rgb") ?? content.colour, label: text("radiogroup.text", content.label),
      sprite: picture("radiogroup.button.sprite", content.sprite), columns: value("radiogroup.numcolumns") ?? content.columns, spacing: value("radiogroup.spacing") ?? content.spacing,
      buttonSize: value("radiogroup.button.size") ?? content.buttonSize, labelSpacing: value("radiogroup.button.labelspacing") ?? content.labelSpacing };
    const look = {
      transparency: seeThrough(`${kind}.tint.alpha`, content.transparency), colour: value(`${kind}.tint.rgb`) ?? content.colour, label: text(`${kind}.text`, content.label),
      sprite: picture(`${kind}.sprite`, content.sprite),
    };
    if (kind === "button") return { ...content, ...look, margins: edges("button.content.margin", content.margins) };
    if (kind === "input") return { ...content, ...look, margins: edges("input.content.margin", content.margins) };
    if (kind === "list") {
      const { button } = content;
      return { ...content, ...look, sprite: picture("list.header.sprite", content.sprite), body: picture("list.body.sprite", content.body), margins: edges("list.header.margin", content.margins),
        rows: value("list.dropdown.numentries") ?? content.rows, rowHeight: value("list.entryheight") ?? content.rowHeight,
        overColour: value("list.interaction.mouseover.bg") ?? content.overColour, chosenColour: value("list.interaction.selected.bg") ?? content.chosenColour,
        button: { spriteId: value("list.button.sprite") ?? button.spriteId, size: value("list.dropdown.buttonsize") ?? button.size, offset: value("list.dropdown.buttonoffset") ?? button.offset } };
    }
    return { ...content, ...look, boxAlign: value("check.alignment") ?? content.boxAlign, boxSize: value("check.buttonsize") ?? content.boxSize };
  }
}
