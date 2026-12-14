import { IfEvent, NO_CHILD } from "../../../rs3-protocol/src/index.ts";
import type { Rect } from "../layout.ts";
import type { Hud, HudHost, Placed } from "./hud.ts";
import { isIn, optionBox, pickOption } from "./radio.ts";

/** One line of the menu at a point; the first of them is what a click does. */
export interface MenuOption { verb: string; /** what it is about, with its colour tags */ name: string; /** the component it belongs to, if any */ on?: Address; act(): void }
/** A component as scripts and the server know it: the same when scripts make it anew. */
export interface Address { component: number; child: number }
/** Something of the interface (an item, a spell) the player is about to use on something. */
export interface Aim { uid: number; component: number; child: number; item: number; /** what it can be used on: bits of IfEvent */ on: number; verb: string; name: string }
/** A component being dragged: how far it is from its place, and whether it is drawn see-through above everything. */
export interface Dragged { uid: number; x: number; y: number; floats: boolean }

const OPTIONS = 10;
/** The number of the option that aims, for keyboard shortcuts; a shortcut can also work whatever keys are held. */
export const AIMING = 0, ANY_HELD = -1;
/** The option that aims comes after this many of the others [C]. */
const BEFORE_AIM = 5;
const DRAG_LAYERS_SHIFT = 18, DRAG_LAYERS = 7;

export const inside = ({ x, y, width, height }: Rect, px: number, py: number) => px >= x && py >= y && px < x + width && py < y + height;

/** The mouse on the interface: hovering, clicking, dragging, aiming, and the menu of what can be done at a point. */
export class Pointer {
  mouse = { x: -1, y: -1 };
  aim: Aim | null = null;
  dragged: Dragged | null = null;
  /** the option a component offers before its others, such as dropping an item while shift is held */
  readonly first = new Map<number, string>();
  private readonly hud: Hud;
  private readonly host: HudHost;
  private over = new Set<number>();
  /** whether the button is down, and the components that were under the mouse when it went down */
  private down = false;
  private pressed: number[] = [];
  /** the component that could be dragged since the button went down, within which other one, and where the mouse has hold of it */
  private held: { uid: number; within: number; grab: { x: number; y: number }; from: { x: number; y: number }; cycles: number } | null = null;

  constructor(hud: Hud, host: HudHost) { this.hud = hud; this.host = host; }

  /** The components at a point, the topmost first. One that lets nothing through hides what is below it. */
  at(x: number, y: number): { path: Placed[]; blocked: boolean } {
    const path: Placed[] = [];
    let blocked = false, hidden = 0;
    if (this.hud.lists.rowAt(x, y) >= 0) return { path, blocked: true }; // an open list is above everything
    const visit = (nodes: Placed[]) => {
      const first = hidden + path.length; // of these, counted with those that are hidden by now
      for (const node of nodes) {
        if (!inside(node.box, x, y)) continue;
        // a picture or text that does nothing is there to decorate what lies beside it, as the icons on the tabs of window 1626 [I]
        if (this.stopsMouse(node)) {
          const below = node.definition.content.kind === "layer" || this.optionsOf(node.uid).length ? path.length : Math.max(0, first - hidden);
          blocked = true; path.splice(0, below); hidden += below;
        }
        path.push(node);
        visit(node.children);
      }
    };
    visit(this.hud.layout().placed);
    return { path: path.reverse(), blocked };
  }

  /** The component itself says so, until a script does. */
  private stopsMouse({ uid, definition }: Placed) { const [said] = this.hud.components.inputOf(uid, Input.stopsMouse) ?? []; return said === undefined ? definition.stopsMouse : said === 1; }

  /** The mouse as a hook wants it: from the component's own corner. */
  private from(uid: number) {
    const { x, y } = this.hud.layout().shown.get(uid)?.box ?? { x: 0, y: 0 };
    return { mouse: { x: this.mouse.x - x, y: this.mouse.y - y } };
  }

  // --- menu

  /** Scripts know a component they made as its parent and its number there; so does the server. */
  address(uid: number) {
    const origin = this.hud.components.origin(uid), { content } = this.hud.components.get(uid);
    const item = content.kind === "graphic" ? content.item?.id ?? -1 : content.kind === "model" && content.shows === "item" ? content.id : -1;
    return { component: origin?.parent ?? uid, child: origin?.index ?? NO_CHILD, item };
  }

  /** The component at an address, where it is now; nothing when it is not on the screen. */
  shownAt({ component, child }: Address) { const uid = child === NO_CHILD ? component : this.hud.components.child(component, child); return uid === undefined ? undefined : this.hud.layout().shown.get(uid); }

  options(x: number, y: number): MenuOption[] {
    const { path } = this.at(x, y), layers = new Set(path.filter(({ uid }) => this.optionsOf(uid).length).map(({ uid }) => this.layerOfButton(uid)));
    const all = path.filter(({ uid }) => !layers.has(uid)).flatMap(({ uid }) => this.optionsOf(uid));
    const aimed = this.aim && (this.aim.on & IfEvent.OnComponent) ? path.find(({ uid }) => uid !== this.aim!.uid && this.hud.eventsOf(uid) & IfEvent.Target) : undefined;
    return aimed ? [{ verb: this.aim!.verb, name: `${this.aim!.name} -> ${this.hud.components.get(aimed.uid).actionName}`, on: this.address(aimed.uid), act: () => this.useOn(aimed.uid) }, ...all] : all;
  }

  private optionsOf(uid: number): MenuOption[] {
    const { menuOptions, actionName: name, pauseText, targetVerb } = this.hud.components.get(uid), events = this.hud.eventsOf(uid), hooked = this.opHook(uid) !== undefined, on = this.address(uid);
    const options: MenuOption[] = [];
    if (events & IfEvent.Resume) options.push({ verb: pauseText || "Continue", name: "", on, act: () => this.resume(uid) });
    const between = (first: number, last: number) => {
      for (let n = first; n <= last; n++) {
        const verb = menuOptions[n - 1];
        if (verb && (hooked || events & IfEvent.op(n))) options.push({ verb, name, on, act: () => this.choose(uid, n) });
      }
    };
    between(1, BEFORE_AIM);
    if (events & AIMS && targetVerb) options.push({ verb: targetVerb, name, on, act: () => this.aimWith(uid) });
    between(BEFORE_AIM + 1, OPTIONS);
    const first = this.first.get(uid);
    return first ? [...options.filter((o) => o.verb === first), ...options.filter((o) => o.verb !== first)] : options;
  }

  /** The layer a script put a button in. The button stands for the layer: it does what that has been told to do. */
  private layerOfButton(uid: number) { const { components } = this.hud; return components.get(uid).content.kind === "button" ? components.origin(uid)?.parent : undefined; }
  private opHook(uid: number) {
    const { components } = this.hud, layer = this.layerOfButton(uid);
    return components.listenerOf(uid, "op") ?? (layer === undefined ? undefined : components.listenerOf(layer, "op"));
  }

  /** Pick a menu option of a component: its own script runs, and the server hears about it when it wants to. */
  choose(uid: number, option: number) {
    if (!this.hud.components.exists(uid)) return;
    this.host.chosen?.(this.hud.components.get(uid).contentType, option);
    // its script may remove the component, so see first whether the server wants to know
    const heard = (this.hud.eventsOf(uid) & IfEvent.op(option)) !== 0, address = this.address(uid);
    const hook = this.opHook(uid), context = { option, ...this.from(uid) };
    if (hook) this.hud.run(hook.script, this.hud.filled(hook, uid, context), uid);
    if (heard) this.host.send({ type: "if_button", ...address, option });
  }
  /** An entry of a drop-down list or a group of radio buttons was picked. */
  picked(uid: number, entry: number) { if (this.hud.components.exists(uid) && this.hud.eventsOf(uid) & IfEvent.op(1)) this.host.send({ type: "if_button", ...this.address(uid), item: entry, option: 1 }); }
  resume(uid: number) { const { component, child } = this.address(uid); this.host.send({ type: "resume", component, child }); }

  // --- using something on something

  /** Aim with a component, as its menu option for that does. */
  aimWith(uid: number) {
    const { targetVerb: verb, actionName: name } = this.hud.components.get(uid), on = this.hud.eventsOf(uid) & AIMS;
    if (on) this.startAim({ uid, ...this.address(uid), on, verb, name });
  }
  private startAim(aim: Aim) {
    this.stopAim();
    this.aim = aim;
    this.hud.fire(aim.uid, "targetenter");
  }
  stopAim() {
    const { aim } = this;
    this.aim = null;
    if (aim && this.hud.components.exists(aim.uid)) this.hud.fire(aim.uid, "targetleave");
  }
  private useOn(uid: number) {
    const { component, child, item } = this.aim!;
    this.host.send({ type: "use_on_interface", component, child, item, on: this.address(uid) });
    this.hud.fire(uid, "opt");
    this.stopAim();
  }

  // --- moving and pressing

  move(x: number, y: number) {
    const { lists } = this.hud;
    if (lists.open && lists.rowAt(x, y) !== lists.rowAt(this.mouse.x, this.mouse.y)) this.hud.redraw(lists.open.uid);
    this.mouse = { x, y };
    this.hover();
    for (const uid of this.over) if (this.hud.components.get(uid).content.kind === "radio") this.hud.redraw(uid); // its options light up one by one
  }

  /** Widgets look different with the mouse on them. */
  private lit(uid: number) { if ("enabled" in this.hud.components.get(uid).content) this.hud.redraw(uid); }
  private hover() {
    const now = new Set(this.at(this.mouse.x, this.mouse.y).path.map((n) => n.uid)), before = this.over;
    this.over = now;
    for (const uid of before) if (!now.has(uid) && this.hud.components.exists(uid)) { this.hud.fire(uid, "mouseleave", this.from(uid)); this.lit(uid); }
    for (const uid of now) if (!before.has(uid)) { this.hud.fire(uid, "mouseover", this.from(uid)); this.lit(uid); }
  }
  get isDown() { return this.down; }
  isOver(uid: number, part?: Rect) { return this.over.has(uid) && (!part || isIn(part, this.mouse)); }
  isPressed(uid: number, part?: Rect) { return this.down && this.isOver(uid, part) && this.pressed.includes(uid); }

  press() {
    if (this.hud.lists.press(this.mouse.x, this.mouse.y)) return;
    const { path } = this.at(this.mouse.x, this.mouse.y);
    this.down = true;
    this.pressed = path.map((n) => n.uid);
    this.hud.input.focus(path.find((n) => n.definition.content.kind === "input")?.uid ?? null);
    const list = path.find((n) => n.definition.content.kind === "list" && n.definition.content.enabled);
    if (list) this.hud.lists.toggle(list.uid);
    for (const uid of this.pressed) this.hud.fire(uid, "click", this.from(uid));
    for (const { uid } of path) {
      const within = this.dragLayer(uid);
      if (within === undefined) continue;
      this.hold(uid, within, this.from(uid).mouse);
      break;
    }
    for (const uid of this.pressed) this.lit(uid);
  }

  /** True when this ended a drag, so that it is not a click too. */
  release(): boolean {
    for (const uid of this.pressed) if (this.hud.components.exists(uid)) this.hud.fire(uid, "release", this.from(uid));
    const { held, dragged } = this;
    if (!dragged) for (const uid of this.pressed) if (this.over.has(uid) && this.hud.components.exists(uid)) { this.pushed(uid); this.host.pressed?.(uid); }
    for (const uid of this.pressed) if (this.hud.components.exists(uid)) this.lit(uid);
    if (dragged) this.hud.redraw(dragged.uid);
    this.down = false; this.pressed = []; this.held = this.dragged = null;
    if (!held || !dragged || !this.hud.components.exists(held.uid)) return false;
    const drop = this.at(this.mouse.x, this.mouse.y).path.find(({ uid }) => uid !== held.uid && this.hud.eventsOf(uid) & IfEvent.DragTarget)?.uid;
    this.hud.fire(held.uid, "dragcomplete", { mouse: this.dragPoint(held, dragged), drop });
    if (drop !== undefined && this.hud.eventsOf(held.uid) & (DRAG_LAYERS << DRAG_LAYERS_SHIFT)) this.host.send({ type: "drag", ...this.address(held.uid), on: this.address(drop) });
    return true;
  }

  /** A button or a checkbox does its work when the mouse button comes up on it, and so does an option of a group. */
  private pushed(uid: number) {
    const { content } = this.hud.components.get(uid), box = this.hud.layout().shown.get(uid)?.box;
    if (content.kind === "radio" && content.enabled && box) {
      const option = content.options.find((_, i) => isIn(optionBox(box, content, i), this.mouse));
      if (option && !option.chosen) pickOption(this.hud, uid, option.id, true, true);
    }
    if ((content.kind !== "button" && content.kind !== "check") || !content.enabled) return;
    this.hud.fire(uid, "buttonpressed", this.from(uid));
  }

  /** Take hold of a component at a point of it; scripts do this themselves for scroll bars. */
  pickUp(uid: number, x: number, y: number) {
    const within = this.dragLayer(uid);
    if (this.down && within !== undefined) this.hold(uid, within, { x, y });
  }
  private hold(uid: number, within: number, grab: { x: number; y: number }) { this.held = { uid, within, grab, from: { ...this.mouse }, cycles: 0 }; this.dragged = null; }
  letGo() { this.held = this.dragged = null; }

  /** The component a drag stays within, or undefined when this one cannot be dragged. */
  private dragLayer(uid: number): number | undefined {
    const { components } = this.hud, [layer, index] = components.inputOf(uid, Input.dragWithin) ?? [-1, -1], chosen = index < 0 ? layer : components.child(layer, index);
    if (chosen !== undefined && chosen !== -1) return chosen;
    const events = this.hud.eventsOf(uid), layers = (events >> DRAG_LAYERS_SHIFT) & DRAG_LAYERS;
    if (!layers) return undefined;
    let within = uid;
    for (let left = layers; left > 0 && within !== -1; left--) within = components.container(within);
    return within === -1 ? undefined : within;
  }

  private drag() {
    const { held, hud } = this;
    if (!held) return;
    const { shown } = hud.layout(), node = shown.get(held.uid), around = shown.get(held.within);
    if (!node || !around) { this.letGo(); return; }
    const { deadZone, deadTime, render } = node.definition.drag;
    held.cycles++;
    const farEnough = Math.abs(this.mouse.x - held.from.x) > deadZone || Math.abs(this.mouse.y - held.from.y) > deadZone;
    if (!this.dragged && (held.cycles <= deadTime || !farEnough)) return;
    const along = (mouse: number, grab: number, start: number, room: number, size: number) => Math.max(start, Math.min(start + room - size, mouse - grab));
    const x = along(this.mouse.x, held.grab.x, around.box.x, around.box.width, node.box.width) - node.box.x, y = along(this.mouse.y, held.grab.y, around.box.y, around.box.height, node.box.height) - node.box.y;
    if (!this.dragged || this.dragged.x !== x || this.dragged.y !== y) hud.redraw(held.uid);
    this.dragged = { uid: held.uid, x, y, floats: render === 0 };
    hud.fire(held.uid, "drag", { mouse: this.dragPoint(held, this.dragged) });
  }
  /** Where the dragged component is within the layer it is dragged in. */
  private dragPoint({ uid, within }: { uid: number; within: number }, { x, y }: Dragged) {
    const { shown } = this.hud.layout(), node = shown.get(uid)?.box, around = shown.get(within)?.box, [scrollX, scrollY] = this.hud.components.scrolled(within);
    return node && around ? { x: node.x + x - around.x + scrollX, y: node.y + y - around.y + scrollY } : { x: 0, y: 0 };
  }

  /** Once per client cycle. */
  cycle() {
    this.hover();
    for (const uid of this.over) this.hud.fire(uid, "mouserepeat", this.from(uid));
    if (!this.down) return;
    for (const uid of this.pressed) if (this.hud.components.exists(uid)) {
      this.hud.fire(uid, "hold", this.from(uid));
      if (this.over.has(uid)) this.hud.fire(uid, "clickrepeat", this.from(uid));
    }
    this.drag();
  }

  /** Turn the wheel, down being positive: all that listen under the mouse hear it. "stopped" when nobody did, but something there lets no mouse through: also the frame around the world. */
  wheel(notches: number): "heard" | "stopped" | null {
    if (this.hud.lists.wheel(this.mouse.x, this.mouse.y, notches)) return "heard";
    const { path, blocked } = this.at(this.mouse.x, this.mouse.y), scrolling = path.filter(({ uid }) => this.hud.components.listenerOf(uid, "scrollwheel"));
    for (const { uid } of scrolling) this.hud.fire(uid, "scrollwheel", { mouse: { x: 0, y: notches } });
    return scrolling.length ? "heard" : blocked ? "stopped" : null;
  }
}

/** What a component was told about input, by number (scriptComponents' `input`). */
export const Input = { stopsMouse: 0, dragWithin: 1 } as const;
const AIMS = IfEvent.OnItem | IfEvent.OnNpc | IfEvent.OnLoc | IfEvent.OnPlayer | IfEvent.OnSelf | IfEvent.OnComponent | IfEvent.OnTile;
