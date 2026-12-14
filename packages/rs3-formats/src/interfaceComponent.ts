import { ByteReader, UnknownFormatError } from "./bytes.ts";

export const INTERFACE_INDEX = 3;
/** The size mode of a side that keeps a proportion to the other one. */
export const FROM_OTHER_SIDE = 4;

export type InterfaceArgument = number | string;

/**
 * What a model component (type 6) shows and how it is seen. The cache gives the start; scripts and the server change it
 * ([C] the 952 client's cc_setmodel… commands). Angles are in the units the cache and the scripts use.
 */
export interface ModelSettings {
  /** -1 for nothing (a model component without a model) */
  shows: "model" | "npcHead" | "playerHead" | "npc" | "player" | "item";
  id: number;
  /** of an item: its model can depend on how many there are */
  amount: number;
  /** moves the model itself before it is seen, in 1/128 tile with y down: the first two values of setmodelangle */
  offset: { x: number; y: number };
  /** the point of the component the model stands on, in pixels from its middle: in the cache, or setmodelorigin */
  origin: { x: number; y: number };
  angle: { x: number; y: number; z: number };
  zoom: number;
  /** drawn without perspective */
  orthographic: boolean;
  /** animation id, or -1 */
  animation: number;
  /** colours and materials to replace, as [from, to] */
  recolours: [number, number][];
  retextures: [number, number][];
}

/** Pixels kept as they are at the edges of a sprite when it is stretched; 255 for none given. */
export interface Edges { left: number; top: number; right: number; bottom: number }
type TextContent = { fontId: number | null; text: string; lineHeight: number; horizontalAlign: number;
  verticalAlign: number; shadow: boolean; colour: number; transparency: number; lineLimit?: number };
type GraphicContent = { spriteId: number | null; rotation: number; flags: number; transparency: number; outline: number;
  shadow: number; flipVertical: boolean; flipHorizontal: boolean; colour: number; hitFlags?: number; edges?: Edges;
  /** the item it shows instead of a sprite, and how much of it is told: "some" leaves out an amount of 1 */
  item?: { id: number; amount: number; number: "none" | "some" | "always" } };
/** What buttons and checkboxes share: a sprite with a frame per state, and a text on it. */
interface WidgetContent { enabled: boolean; transparency: number; colour: number; sprite: GraphicContent; label: TextContent }

/** How a layer that arranges what is in it does so: in one line (type 11), or in cells of a size, or of a number, in each direction (type 15). */
export type Arrangement = { line: "down" | "across"; spacing: number } | { line: null; spacing: number; cellWidth: number; cellHeight: number; sized: boolean };

/** What makes a layer a group box (type 23): a background, and a title on a strip at the top. `margins` keep what is in it off the edges. */
export interface GroupBox { transparency: number; colour: number; margins: Edges; background: GraphicContent; header: { sprite: GraphicContent; label: TextContent; width: number; height: number; x: number; y: number; align: number } }

/** One line of a drop-down list, by the number scripts gave it. */
export interface ListEntry { id: number; text: string; chosen: boolean }

type ComponentContent =
  | { kind: "layer"; scrollWidth: number; scrollHeight: number; arrangement?: Arrangement; groupBox?: GroupBox }
  | { kind: "rectangle"; colour: number; fillFlags: number; transparency: number }
  | { kind: "text" } & TextContent
  | { kind: "graphic" } & GraphicContent
  /** type 10. `feedback`: which states its sprite has frames for (docs/formats/interfaces.md) */
  | { kind: "button"; canToggle: boolean; toggled: boolean; feedback: number; margins: Edges } & WidgetContent
  /** type 12: a box of `size` pixels at one side of its text */
  | { kind: "check"; checked: boolean; boxAlign: number; boxSize: number } & WidgetContent
  /** type 13: one line the player types in, with a text that is shown while it is empty */
  | { kind: "input"; maxLength: number; emptyText: string; emptyColour: number; margins: Edges } & WidgetContent
  /** type 16: the chosen one of some entries, the others below it once it is pressed. The colours have their opacity in the last byte. */
  | { kind: "list"; entries: ListEntry[]; rows: number; rowHeight: number; margins: Edges; body: GraphicContent; button: { spriteId: number; size: number; offset: number }; overColour: number; chosenColour: number } & WidgetContent
  /** type 22: round buttons in columns, of which one is chosen. Only scripts make them; no interface of the cache has one. */
  | { kind: "radio"; options: ListEntry[]; columns: number; spacing: number; buttonSize: number; labelSpacing: number } & WidgetContent
  | { kind: "model"; aspectWidth?: number; aspectHeight?: number } & ModelSettings
  | { kind: "line"; width: number; colour: number; reversed: boolean }
  | { kind: "opaque"; type: number; payload: Uint8Array };

export interface InterfaceComponent {
  version: number;
  name?: string;
  contentType: number;
  x: number;
  y: number;
  width: number;
  height: number;
  widthMode: number;
  heightMode: number;
  /** for a side in mode 4: its size follows from the other side */
  aspect?: { width: number; height: number };
  xMode: number;
  yMode: number;
  parent: number | null;
  visibilityFlags: number;
  /** the mouse does not get through it to what is below */
  stopsMouse: boolean;
  content: ComponentContent;
  /** id of the stylesheet (index 60) it takes its looks from, or -1 */
  stylesheet: number;
  /** what the player may do with it unless the server says otherwise: the bits of `if_events` (rs3-protocol) */
  events: number;
  /** keys that choose a menu option: `option` from 1; held: 1 alt, 2 ctrl, 4 shift; `rate` in cycles, -1 does not repeat */
  shortcuts: { option: number; key: number; held: number; rate: number }[];
  actionName: string;
  menuOptions: string[];
  /** text of the option that goes on with a dialogue */
  pauseText: string;
  /** a drag starts after so many pixels and cycles */
  drag: { deadZone: number; deadTime: number; render: number };
  /** text of the option that aims it at something, e.g. "Use" */
  targetVerb: string;
  targetParam: number;
  params: Map<number, InterfaceArgument>;
  /** Hooks in the order of {@link LISTENERS}. */
  listeners: InterfaceArgument[][];
  /** Variable, inventory, stat and two client-variable trigger lists, in wire order. */
  triggers: number[][];
}

/** The events of a component's listener slots, in wire order [C]. Versions below 0 have no "opt"; the last four came later. */
export const LISTENERS = ["load", "mouseover", "mouseleave", "targetleave", "targetenter", "vartransmit", "invtransmit", "stattransmit", "timer", "op", "opt", "mouserepeat", "click", "clickrepeat", "release", "hold",
  "drag", "dragcomplete", "scrollwheel", "varctransmit", "varcstrtransmit", "buttonpressed", "contentchanged", "selectionchanged", "inputsubmit"] as const;

const DEFAULT_INPUT_LENGTH = 255;
const cp1252 = new TextDecoder("windows-1252");

function string(reader: ByteReader): string {
  const start = reader.pos;
  while (reader.u8() !== 0) {}
  return cp1252.decode(reader.buf.subarray(start, reader.pos - 1));
}

function resourceId(reader: ByteReader): number | null {
  const id = reader.varU32();
  return id === 0x7fff || id === 0x7fffffff ? null : id;
}

const readEdges = (reader: ByteReader): Edges => ({ left: reader.u8(), top: reader.u8(), right: reader.u8(), bottom: reader.u8() });

function readText(reader: ByteReader, version: number): TextContent {
  const fontId = resourceId(reader);
  if (version >= 0) reader.skip(1);
  const text = string(reader);
  const lineHeight = reader.u8();
  const horizontalAlign = reader.u8();
  const verticalAlign = reader.u8();
  const shadow = reader.bool();
  const colour = reader.u32();
  const transparency = reader.u8();
  const lineLimit = version >= 0 ? reader.u8() : undefined;
  return { fontId, text, lineHeight, horizontalAlign, verticalAlign, shadow, colour, transparency, lineLimit };
}

function readGraphic(reader: ByteReader, version: number): GraphicContent {
  const spriteId = reader.i32();
  const rotation = reader.u16();
  const flags = reader.u8();
  const transparency = reader.u8();
  const outline = reader.u8();
  const shadow = reader.i32();
  const flipVertical = reader.bool();
  const flipHorizontal = reader.bool();
  const colour = reader.u32();
  const hitFlags = version >= 0 ? reader.u8() : undefined;
  const edges = version >= 6 ? readEdges(reader) : undefined;
  return { spriteId: spriteId === -1 ? null : spriteId, rotation, flags, transparency, outline, shadow, flipVertical, flipHorizontal, colour, hitFlags, edges };
}

function readContent(reader: ByteReader, type: number, version: number, widthMode: number,
  heightMode: number): ComponentContent {
  switch (type) {
    case 0: {
      const scrollWidth = reader.u16();
      const rawHeight = reader.u16();
      if (rawHeight & 0x8000) reader.skip(4);
      if (version >= 6) reader.skip(version === 6 ? 8 : 4);
      return { kind: "layer", scrollWidth, scrollHeight: rawHeight & 0x7fff };
    }
    case 11: return { kind: "layer", scrollWidth: reader.u16(), scrollHeight: reader.u16(), arrangement: { line: reader.bool() ? "down" : "across", spacing: reader.u8() } };
    case 15: return { kind: "layer", scrollWidth: reader.u16(), scrollHeight: reader.u16(), arrangement: { line: null, spacing: reader.u8(), cellWidth: reader.u16(), cellHeight: reader.u16(), sized: reader.bool() } };
    case 23: {
      const margins = readEdges(reader);
      reader.skip(10); // the size of the header; the few group boxes in the cache take that from their stylesheets
      const transparency = reader.u8(), colour = reader.u32(), label = readText(reader, version);
      const header = { sprite: readGraphic(reader, version), label, width: 0, height: 0, x: 0, y: 0, align: 0 };
      return { kind: "layer", scrollWidth: 0, scrollHeight: 0, groupBox: { margins, transparency, colour, header, background: readGraphic(reader, version) } };
    }
    case 3:
      return { kind: "rectangle", colour: reader.u32(), fillFlags: reader.u8(), transparency: reader.u8() };
    case 4: return { kind: "text", ...readText(reader, version) };
    case 5: return { kind: "graphic", ...readGraphic(reader, version) };
    case 10: {
      const enabled = reader.bool(), canToggle = reader.bool(), feedback = reader.u8();
      reader.skip(2);
      const margins = readEdges(reader), transparency = reader.u8(), colour = reader.u32();
      return { kind: "button", enabled, canToggle, toggled: false, feedback, margins, transparency, colour, sprite: readGraphic(reader, version), label: readText(reader, version) };
    }
    case 12: {
      const enabled = reader.bool(), checked = reader.bool(), boxAlign = reader.i8(), boxSize = reader.u8(), transparency = reader.u8(), colour = reader.u32();
      return { kind: "check", enabled, checked, boxAlign, boxSize, transparency, colour, sprite: readGraphic(reader, version), label: readText(reader, version) };
    }
    case 13: {
      const enabled = reader.bool();
      reader.skip(2); // what may be typed and how it is shown
      const maxLength = reader.u16() || DEFAULT_INPUT_LENGTH;
      reader.skip(1);
      const margins = readEdges(reader), transparency = reader.u8(), colour = reader.u32(), sprite = readGraphic(reader, version), label = readText(reader, version);
      reader.skip(76); // looks while hovered, focused and selected
      return { kind: "input", enabled, maxLength, emptyText: "", emptyColour: colour, margins, transparency, colour, sprite, label };
    }
    case 6: {
      const id = resourceId(reader) ?? -1;
      const mode = reader.u8();
      const origin = { x: 0, y: 0 }, angle = { x: 0, y: 0, z: 0 };
      let zoom = 100;
      if (mode & 3) {
        origin.x = reader.i16(); origin.y = reader.i16(); if (mode & 2) reader.skip(2); // a depth; no component of build 952 has one
        angle.x = reader.u16(); angle.y = reader.u16(); angle.z = reader.u16();
        zoom = reader.u16();
      }
      const animation = resourceId(reader) ?? -1;
      const aspectWidth = widthMode === 0 ? undefined : reader.u16();
      const aspectHeight = heightMode === 0 ? undefined : reader.u16();
      return { kind: "model", shows: "model", id, amount: 0, offset: { x: 0, y: 0 }, origin, angle, zoom,
        orthographic: (mode & 4) !== 0, animation, recolours: [], retextures: [], aspectWidth, aspectHeight };
    }
    case 9:
      return { kind: "line", width: reader.u8(), colour: reader.u32(), reversed: reader.bool() };
    case 16: {
      reader.skip(2);
      const variant = reader.u8();
      if (variant > 3 || variant === 2) throw new UnknownFormatError("interface component", `type 16 variant ${variant}`);
      reader.skip(variant === 0 ? 235 : 185); // its looks; all lists in the cache have a stylesheet for that
      return emptyList();
    }
    default: throw new UnknownFormatError("interface component", `type ${type} in version ${version}`);
  }
}

/** A drop-down list without entries and looks. */
export function emptyList(): Extract<ComponentContent, { kind: "list" }> {
  const picture: GraphicContent = { spriteId: null, rotation: 0, flags: 0, transparency: 0, outline: 0, shadow: 0, flipVertical: false, flipHorizontal: false, colour: 0xffffff };
  return { kind: "list", enabled: true, transparency: 0, colour: 0xffffff, entries: [], rows: 10, rowHeight: 20, margins: { left: 0, top: 0, right: 0, bottom: 0 }, sprite: picture, body: picture,
    button: { spriteId: -1, size: 0, offset: 0 }, overColour: 0, chosenColour: 0, label: { fontId: null, text: "", lineHeight: 0, horizontalAlign: 0, verticalAlign: 1, shadow: false, colour: 0, transparency: 0 } };
}

function readListener(reader: ByteReader): InterfaceArgument[] {
  return Array.from({ length: reader.u8() }, () => {
    const tag = reader.u8();
    if (tag === 0) return reader.i32();
    if (tag === 1) return string(reader);
    throw new UnknownFormatError("interface listener", `argument tag ${tag} at ${reader.pos - 1}`);
  });
}

export function decodeInterfaceComponent(data: Uint8Array): InterfaceComponent {
  const reader = new ByteReader(data);
  const version = reader.i8();
  if (version !== -1 && version !== 3 && version !== 4 && version !== 5 &&
      version !== 6 && version !== 9 && version !== 11) throw new UnknownFormatError("interface component", `version ${version}`);
  const typeByte = reader.u8();
  const name = typeByte & 0x80 ? string(reader) : undefined;
  const contentType = reader.u16();
  const x = reader.i16();
  const y = reader.i16();
  const width = reader.i16();
  const height = reader.i16();
  const widthMode = reader.i8();
  const heightMode = reader.i8();
  const xMode = reader.i8();
  const yMode = reader.i8();
  const aspect = widthMode === FROM_OTHER_SIDE || heightMode === FROM_OTHER_SIDE ? { width: reader.u16(), height: reader.u16() } : undefined;
  const parent = reader.u16();
  const visibilityFlags = reader.u8();
  const type = typeByte & 0x7f, content = readContent(reader, type, version, widthMode, heightMode);
  const stopsMouse = version === -1 ? type === 0 && reader.bool() : (visibilityFlags & 2) !== 0;

  const sheet = version >= 6 ? reader.u32() & 0xffff : 0xffff;
  if (version >= 9) reader.skip(1);
  const events = version >= 6 ? reader.u32() : (reader.u8() << 16) | reader.u16();
  const shortcuts: InterfaceComponent["shortcuts"] = [];
  for (let head = reader.u8(); head !== 0; head = reader.u8()) {
    const rate = ((head & 15) << 8) | reader.u8();
    shortcuts.push({ option: head >> 4, rate: rate === 0xfff ? -1 : rate, key: reader.i8(), held: reader.u8() });
  }
  const actionName = string(reader);
  const counts = reader.u8();
  const menuOptions = Array.from({ length: counts & 15 }, () => string(reader));
  reader.skip((counts >>> 4) * 3); // mouse cursors of options
  const pauseText = string(reader);
  const drag = { deadZone: reader.u8(), deadTime: reader.u8(), render: reader.u8() };
  const targetVerb = string(reader);
  let targetParam = -1;
  if (events & 0x3f800) { targetParam = reader.u16(); reader.skip(4); }
  const params = new Map<number, InterfaceArgument>();
  if (version >= 0) {
    reader.skip(2);
    for (let left = reader.u8(); left > 0; left--) params.set(reader.u24(), reader.i32());
    for (let left = reader.u8(); left > 0; left--) params.set(reader.u24(), string(reader));
  }
  const slots = 21 + (version >= 6 ? 3 : 0) + Number(version >= 7);
  const listeners = Array.from({ length: slots }, (_, slot) => (version < 0 && LISTENERS[slot] === "opt" ? [] : readListener(reader)));
  const triggers = Array.from({ length: 5 }, () =>
    Array.from({ length: reader.u8() }, () => reader.i32()));
  if (reader.remaining !== 0) {
    throw new UnknownFormatError("interface component", `${reader.remaining} trailing bytes at ${reader.pos}`);
  }

  return { version, name, contentType, x, y, width, height, widthMode, heightMode, aspect, xMode, yMode,
    parent: parent === 0xffff ? null : parent, visibilityFlags, stopsMouse, content,
    stylesheet: sheet === 0xffff ? -1 : sheet, events, shortcuts, actionName, menuOptions, pauseText, drag, targetVerb, targetParam,
    params, listeners, triggers };
}
