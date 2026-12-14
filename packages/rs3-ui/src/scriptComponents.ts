import { emptyList, type InterfaceComponent } from "../../rs3-formats/src/interfaceComponent.ts";
import { placeComponent, spaces, type Rect } from "./layout.ts";

/** A CS2 stack value: a hook argument is an int or a string (longs do not occur in UI hooks). */
type Value = number | string;

/** Children made with a category are numbered from here on: 256 for each. */
export const FIRST_CATEGORY_AT = 4096;

/** A script bound to an event of a component. */
export interface Hook { script: number; arguments: Value[]; triggers?: number[] }

/** A component as a script makes it: without size, options or hooks. */
const blank = (content: Content, version = -1, parent: number | null = null): InterfaceComponent => ({ version, contentType: 0, x: 0, y: 0, width: 0, height: 0, widthMode: 0, heightMode: 0, xMode: 0, yMode: 0, parent, visibilityFlags: 0, stopsMouse: false, content,
  stylesheet: -1, events: 0, shortcuts: [], actionName: "", menuOptions: [], pauseText: "", drag: { deadZone: 0, deadTime: 0, render: 0 }, targetVerb: "", targetParam: -1, params: new Map(), listeners: [], triggers: [] });

const TEXT = { fontId: null, text: "", lineHeight: 0, horizontalAlign: 0, verticalAlign: 0, shadow: false, colour: 0, transparency: 0 };
const GRAPHIC = { spriteId: null, rotation: 0, flags: 0, transparency: 0, outline: 0, shadow: 0, flipVertical: false, flipHorizontal: false, colour: 0xffffff };
const WIDGET = { enabled: true, transparency: 0, colour: 0xffffff, sprite: GRAPHIC, label: TEXT };

/** What a script's component of a type starts with. */
function newContent(type: number): Content {
  switch (type) {
    case 0: return { kind: "layer", scrollWidth: 0, scrollHeight: 0 };
    case 3: return { kind: "rectangle", colour: 0, fillFlags: 0, transparency: 0 };
    case 4: return { kind: "text", ...TEXT };
    case 5: return { kind: "graphic", ...GRAPHIC };
    case 6: return { kind: "model", shows: "model", id: -1, amount: 0, offset: { x: 0, y: 0 }, origin: { x: 0, y: 0 }, angle: { x: 0, y: 0, z: 0 }, zoom: 100, orthographic: false, animation: -1, recolours: [], retextures: [] };
    case 9: return { kind: "line", width: 1, colour: 0, reversed: false };
    // eight states and its text in the middle, as nearly every button of the cache has it
    case 10: return { kind: "button", canToggle: false, toggled: false, feedback: 1, margins: { left: 0, top: 0, right: 0, bottom: 0 }, ...WIDGET, label: { ...TEXT, horizontalAlign: 1, verticalAlign: 1 } };
    case 11: return { kind: "layer", scrollWidth: 0, scrollHeight: 0, arrangement: { line: "across", spacing: 0 } };
    case 15: return { kind: "layer", scrollWidth: 0, scrollHeight: 0, arrangement: { line: null, spacing: 0, cellWidth: 1, cellHeight: 1, sized: false } };
    case 23: return { kind: "layer", scrollWidth: 0, scrollHeight: 0, groupBox: { transparency: 0, colour: 0xffffff, margins: { left: 0, top: 0, right: 0, bottom: 0 }, background: GRAPHIC, header: { sprite: GRAPHIC, label: TEXT, width: 0, height: 0, x: 0, y: 0, align: 0 } } };
    case 12: return { kind: "check", checked: false, boxAlign: 0, boxSize: 0, ...WIDGET };
    case 13: return { kind: "input", maxLength: 255, emptyText: "", emptyColour: 0, margins: { left: 0, top: 0, right: 0, bottom: 0 }, ...WIDGET };
    case 16: return emptyList();
    case 22: return { kind: "radio", options: [], columns: 1, spacing: 0, buttonSize: 0, labelSpacing: 0, ...WIDGET, label: { ...TEXT, verticalAlign: 1 } };
    default: return { kind: "opaque", type, payload: new Uint8Array() };
  }
}

/** The components of the open groups. */
export type Groups = Map<number, Map<number, InterfaceComponent>>;
type Content = InterfaceComponent["content"];
type Text = Extract<Content, { kind: "text" }>;
/** Stands in for a component that is not there. */
const ABSENT: InterfaceComponent = { ...blank(newContent(-1)), visibilityFlags: 1 };
/** where `inputs` keeps how far a layer is scrolled */
const SCROLLED = 100;

/**
 * The components as scripts and the server change them. As in the game, what is done to one that is not there or of
 * another kind does nothing.
 *
 * `screen`: the size of the window. `mounts`: the component each open group hangs in. `changed` is called after every edit, with the component when only
 * its looks changed and nothing moved.
 */
export function scriptComponents(groups: Groups, screen: Rect, mounts: ReadonlyMap<number, number>, changed: (uid?: number) => void) {
  /** where a created component hangs: scripts know it as that parent and index */
  const origins = new Map<number, { parent: number; index: number }>();
  const children = new Map<number, Map<number, number>>();
  const parameters = new Map<number, Map<number, Value>>();
  const listeners = new Map<number, Map<string, Hook>>();
  /** the components with a hook, for each event */
  const byEvent = new Map<string, Set<number>>();
  /** how many changes of a kind a component knows about */
  const seen = new Map<number, Map<string, number>>();
  const inputs = new Map<number, Map<number, number[]>>();
  const nextIds = new Map<number, number>();
  let hookChanges = 0;

  function clearListeners(uid: number) {
    for (const event of listeners.get(uid)?.keys() ?? []) byEvent.get(event)!.delete(uid);
    listeners.delete(uid);
  }
  function get(uid: number) {
    return groups.get(uid >>> 16)?.get(uid & 0xffff) ?? ABSENT;
  }
  function edit(uid: number, patch: Partial<InterfaceComponent>) {
    const now = get(uid);
    if (now === ABSENT) return;
    const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === "object" && typeof b === "object" && !!a && !!b && !(b instanceof Map) && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every((k) => (a as any)[k] === (b as any)[k]));
    if (Object.entries(patch).length && Object.entries(patch).every(([k, v]) => same(now[k as keyof InterfaceComponent], v))) return;
    groups.get(uid >>> 16)!.set(uid & 0xffff, { ...now, ...patch });
    changed(now.content.kind !== "layer" && !("x" in patch || "width" in patch || "aspect" in patch || "visibilityFlags" in patch) ? uid : undefined);
  }
  function parent(uid: number) {
    const id = get(uid).parent;
    return id === null || id === (uid & 0xffff) /* some definitions name themselves */ ? -1 : (uid & 0xffff0000) | id;
  }
  function bounds(uid: number): Rect {
    if (get(uid) === ABSENT) return { x: 0, y: 0, width: 0, height: 0 };
    const parentUid = parent(uid);
    const container = parentUid === -1 ? mounts.get(uid >>> 16) : parentUid;
    if (container === undefined) return placeComponent(get(uid), screen);
    const size = bounds(container);
    const content = get(container).content, layer = content.kind === "layer" ? content : undefined;
    const space = { x: 0, y: 0, width: layer?.scrollWidth || size.width, height: layer?.scrollHeight || size.height };
    if (!layer?.arrangement && !layer?.groupBox) return placeComponent(get(uid), space);
    const inside = [...groups.get(container >>> 16)!].filter(([, one]) => one.parent === (container & 0xffff) && !(one.visibilityFlags & 1));
    return placeComponent(get(uid), spaces(layer, space, inside.map(([, one]) => one))[inside.findIndex(([id]) => id === (uid & 0xffff))] ?? space);
  }
  function create(parentUid: number, type: number, index: number, layerUid = parentUid) {
    if (!groups.get(parentUid >>> 16)?.has(parentUid & 0xffff)) return -1;
    const byIndex = children.get(parentUid) ?? new Map<number, number>();
    // Creating at an occupied index replaces that child in its slot (its own children go too).
    const group = groups.get(parentUid >>> 16)!;
    const existing = byIndex.get(index);
    if (existing !== undefined) { deleteChildren(existing); clearListeners(existing); for (const store of [parameters, inputs, seen]) store.delete(existing); }
    let nextId = nextIds.get(parentUid >>> 16) ?? 0xfffe;
    if (existing === undefined) while (group.has(nextId)) nextId = nextId > 0xc000 ? nextId - 1 : 0xfffe;
    const id = existing !== undefined ? existing & 0xffff : nextId;
    if (existing === undefined) nextIds.set(parentUid >>> 16, nextId > 0xc000 ? nextId - 1 : 0xfffe);
    group.set(id, blank(newContent(type), get(parentUid).version, layerUid & 0xffff));
    const uid = (parentUid & 0xffff0000) | id;
    byIndex.set(index, uid);
    origins.set(uid, { parent: parentUid, index });
    changed();
    children.set(parentUid, byIndex);
    return uid;
  }
  function forget(uid: number) {
    deleteChildren(uid);
    groups.get(uid >>> 16)!.delete(uid & 0xffff);
    clearListeners(uid);
    for (const store of [parameters, inputs, seen, origins]) store.delete(uid);
    changed();
  }
  function deleteChildren(uid: number) {
    for (const child of children.get(uid)?.values() ?? []) forget(child);
    children.delete(uid);
  }

  return {
    get, edit, parent, bounds, create, deleteChildren,
    /** The component whose space this one is placed in: its layer, or what its group hangs in. */
    container(uid: number) { const up = parent(uid); return up === -1 ? mounts.get(uid >>> 16) ?? -1 : up; },
    /** Delete one created component. */
    remove(uid: number) {
      const origin = origins.get(uid);
      if (origin) children.get(origin.parent)?.delete(origin.index);
      forget(uid);
    },
    origin(uid: number) { return origins.get(uid); },
    childrenOf(uid: number) { return [...children.get(uid)?.values() ?? []]; },
    inputOf(uid: number, op: number) { return inputs.get(uid)?.get(op); },
    listenersOf(uid: number) { return listeners.get(uid); },
    /** How far a layer is scrolled, right and down. */
    scrolled(uid: number): number[] { return inputs.get(uid)?.get(SCROLLED) ?? [0, 0]; },
    scrollTo(uid: number, x: number, y: number) {
      const { width, height } = bounds(uid), { content } = get(uid);
      if (content.kind !== "layer") return;
      const to = [Math.max(0, Math.min(content.scrollWidth - width, x)), Math.max(0, Math.min(content.scrollHeight - height, y))];
      if (this.scrolled(uid).some((now, axis) => now !== to[axis])) { this.input(uid, SCROLLED, to); changed(); }
    },
    /** goes up whenever a hook is bound */
    hooksChanged: () => hookChanges,
    /** Every component with a hook for the event. */
    listening(event: string) { return [...byEvent.get(event) ?? []]; },
    clearListeners,
    /** Forget what scripts did to a group that is closed. */
    closeGroup(group: number) {
      for (const uid of [...listeners.keys()]) if (uid >>> 16 === group) clearListeners(uid);
      for (const store of [parameters, inputs, seen, origins, children]) for (const uid of [...store.keys()]) if (uid >>> 16 === group) store.delete(uid);
      nextIds.delete(group);
      changed();
    },
    /** The number after the last child, of those from one number up to another: without more, of those that have no category. */
    nextChild(uid: number, from = 0, to = FIRST_CATEGORY_AT) {
      const indices = [...children.get(uid)?.keys() ?? []].filter((index) => index >= from && index < to);
      return indices.length ? Math.max(...indices) + 1 : from;
    },
    child(uid: number, index: number) { return children.get(uid)?.get(index); },
    /** Draw this component before its siblings: placement walks each group in map order. */
    sendToBack(uid: number) {
      const definition = get(uid);
      if (definition === ABSENT) return;
      const group = groups.get(uid >>> 16)!;
      const reordered = [[uid & 0xffff, definition] as const, ...[...group].filter(([id]) => id !== (uid & 0xffff))];
      group.clear();
      for (const [id, component] of reordered) group.set(id, component);
      changed();
    },
    exists(uid: number) { return groups.get(uid >>> 16)?.has(uid & 0xffff) ?? false; },
    sendToFront(uid: number) {
      const definition = get(uid);
      if (definition === ABSENT) return;
      const group = groups.get(uid >>> 16)!;
      group.delete(uid & 0xffff);
      group.set(uid & 0xffff, definition);
      changed();
    },
    setHidden(uid: number, hidden: boolean) {
      const definition = get(uid);
      edit(uid, { visibilityFlags: hidden ? definition.visibilityFlags | 1 : definition.visibilityFlags & ~1 });
    },
    transparency(uid: number) {
      const { content } = get(uid);
      return "transparency" in content ? content.transparency : 0;
    },
    paramOf(uid: number, key: number) { return parameters.get(uid)?.get(key) ?? get(uid).params.get(key); },
    input(uid: number, op: number, values: number[]) {
      const state = inputs.get(uid) ?? new Map<number, number[]>();
      state.set(op, values);
      inputs.set(uid, state);
    },
    scrollExtent(uid: number) {
      const { content } = get(uid);
      return content.kind === "layer" ? { width: content.scrollWidth, height: content.scrollHeight } : { width: 0, height: 0 };
    },
    hidden(uid: number) { return (get(uid).visibilityFlags & 1) !== 0; },
    scroll(uid: number, scrollWidth: number, scrollHeight: number) {
      const { content } = get(uid);
      if (content.kind !== "layer") return;
      edit(uid, { content: { ...content, scrollWidth, scrollHeight } });
    },
    text(uid: number, patch: Partial<Text>) {
      const { content } = get(uid);
      if (content.kind !== "text") return;
      edit(uid, { content: { ...content, ...patch } });
    },
    graphic(uid: number, spriteId: number) {
      const { content } = get(uid);
      if (content.kind !== "graphic") return;
      edit(uid, { content: { ...content, spriteId: spriteId < 0 ? null : spriteId } });
    },
    param(uid: number, key: number, value: Value) {
      const values = parameters.get(uid) ?? new Map<number, Value>();
      values.set(key, value);
      parameters.set(uid, values);
    },
    /** Bind a script to an event; script -1 takes the hook away. */
    listen(uid: number, event: string, hook: Hook) {
      if (hook.script < 0) { listeners.get(uid)?.delete(event); byEvent.get(event)?.delete(uid); return; }
      if (!listeners.has(uid)) listeners.set(uid, new Map());
      listeners.get(uid)!.set(event, hook);
      hookChanges++;
      if (!byEvent.has(event)) byEvent.set(event, new Set());
      byEvent.get(event)!.add(uid);
    },
    /** Up to which change of an event's kind the component has been told; set by `see`. */
    seen(uid: number, event: string) { return seen.get(uid)?.get(event) ?? 0; },
    see(uid: number, event: string, clock: number) { if (!seen.has(uid)) seen.set(uid, new Map()); seen.get(uid)!.set(event, clock); },
    /** The hook bound to `uid` for `event` (e.g. "resize"), if any, for commands that fire it. */
    listenerOf(uid: number, event: string): Hook | undefined {
      return listeners.get(uid)?.get(event);
    },
  };
}

export type ScriptComponents = ReturnType<typeof scriptComponents>;
