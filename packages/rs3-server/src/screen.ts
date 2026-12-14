import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { component, groupOf, type ComponentName } from "./components.ts";
import { ALWAYS, HIDDEN_WINDOWS, PANELS, type Panel, type PanelName } from "./panels.ts";

/** The game screen, which everything else is opened in, and places in it. */
const GAME_SCREEN = 1477;
export const Place = { modal: "1477:772", bank: "1477:728", dialogue: "1477:796", notice: "1477:859", progress: "1477:652" } as const;
/** The game's script that says whether a window can be used; without that it is covered up. */
const ALLOW_WINDOW = 8862;
/** Client variable: the big window in the middle that is to open; at first -1 for none, or the first one would. */
const OPEN_WINDOW = 2911;
/** Varbit: the number of that window too. Set it before `openWindow`; its tabs depend on it. */
export const WINDOW_NUMBER = 18994;
/** The big window's frame and what covers it; its parts, where something can be open, each followed by what covers that. */
const WINDOW = { group: 1448, frames: ["1477:750", "1477:761"], cover: "1477:746", back: "1448:1", parts: ["1448:3", "1448:5", "1448:7", "1448:9", "1448:11"], covers: ["1448:4", "1448:6", "1448:8", "1448:10", "1448:12"] } as const;
/** The big windows that are in the second frame, the larger one: the adventure guide. */
const LARGE_WINDOWS = [3];
/** Scripts that clean up after the big window with a number, and that hide what belongs to it. */
const LEAVE_WINDOW = 187, HIDE_WINDOW = 8320, WINDOW_FRAMES = [1001, 1056];
/** Shown once everything is in place, and the script that then lays it out. */
const GAME_AREA = "1477:665", START = 8778;
/** Has the game screen look again at what it shows whenever something opens or closes: the window beside a modal one comes and goes by it. */
const WATCH_OPENED = 139, VIEWPORT = "1477:28";
/**
 * Interfaces that take the keys for themselves, each with its number for that. Only their own cross gives the keys back: when they go
 * in another way the server has to do it with this script, as it did for 1092 after a teleport [C]. Without that Esc stays dead.
 */
const TAKES_KEYS: Record<number, number> = { 105: 82, 720: 13, 847: 48, 1092: 30, 1371: 40, 1475: 19 }, GIVE_KEYS_BACK = 8840;
/** A number that no window has (script 8843), and that so means no keys. */
const NO_KEYS = 26;
/** Client variables with the components that blink to draw attention, each followed by one for the child. */
const HIGHLIGHTS = [1947, 1949, 1951, 1953, 1955, 1957, 1959, 1961, 3503, 3505, 3507, 3509, 3511];

/** Windows that can't be used while something is open, and the script that cleans up after that. */
interface Over { windows: number[]; left: number }

/** What a player has open of the game's interface, and everything the server does to it. */
export class Screen {
  /** group and kind of what is open, by the component it is in */
  private readonly open_ = new Map<number, { group: number; modal: boolean; over?: Over; onClose?: () => void }>();
  private readonly send: (packet: ServerPacket) => void;
  private highlighted = 0;
  /** the big window that is open, and the number of the last one */
  private window: { groups: number[] } | null = null;
  private lastWindow = 0;
  /** What a panel is filled with each time it opens, besides what it has itself: it comes as the cache has it, with the texts that stand in for real ones. */
  readonly fills = new Map<PanelName, () => void>();

  constructor(send: (packet: ServerPacket) => void) { this.send = send; }

  /** Whether the game screen has been built (`start`). */
  get isReady() { return this.isOpen(ALWAYS[0].open[0][1]); }
  /** Whether an interface is on the player's screen. */
  isOpen(group: number) { return group === GAME_SCREEN || [...this.open_.values()].some((o) => o.group === group); }
  /** What is open in a place. */
  at(place: ComponentName) { return this.open_.get(component(place))?.group; }
  /** Whether an interface is open that the player can close, the big window and its parts too. */
  isModal(group: number) { return (this.window !== null && (group === WINDOW.group || this.window.groups.includes(group))) || [...this.open_.values()].some((o) => o.modal && o.group === group); }
  get hasModal() { return this.window !== null || [...this.open_.values()].some((o) => o.modal); }

  open(place: ComponentName, group: number, modal = false) {
    const parent = component(place), before = this.open_.get(parent);
    this.open_.delete(parent);
    if (before) { this.forget(before.group); before.onClose?.(); }
    this.open_.set(parent, { group, modal });
    this.send({ type: "if_open", parent, group, modal });
  }
  /** Opens something in the middle that closes when the player walks off. */
  openModal(group: number, place: ComponentName = Place.modal, onClose?: () => void) {
    this.open(place, group, true);
    if (onClose) this.open_.get(component(place))!.onClose = onClose;
  }
  /** The same for a place of its own, that takes windows away as long as it is open. */
  openOver(group: number, place: ComponentName, over: Over) {
    this.openModal(group, place);
    this.open_.get(component(place))!.over = over;
    for (const window of over.windows) this.script(ALLOW_WINDOW, window, 0);
  }
  close(place: ComponentName) { this.closeAt(component(place)); }
  closeModals() {
    this.closeWindow();
    for (const [parent, { modal }] of [...this.open_]) if (modal) this.closeAt(parent);
  }

  /** Opens the big window with these interfaces in its parts, e.g. the list of quests and a journal. Closes like a modal. */
  openWindow(number: number, ...groups: number[]) {
    this.closeWindow();
    this.window = { groups };
    this.send({ type: "varcs", numbers: [{ id: OPEN_WINDOW, value: number }], texts: [] });
    const [other, frame] = LARGE_WINDOWS.includes(number) ? WINDOW.frames : [...WINDOW.frames].reverse();
    if (this.open_.get(component(frame))?.group !== WINDOW.group) { this.close(other); this.open(frame, WINDOW.group); }
    this.show(frame);
    this.hide(WINDOW.cover);
    WINDOW.parts.forEach((part, i) => {
      this.hide(part, !(i in groups));
      if (i in groups) this.open(part, groups[i]);
      this.hide(WINDOW.covers[i]);
    });
    this.script(LEAVE_WINDOW, this.lastWindow, 1);
    this.hide(WINDOW.back);
    this.lastWindow = number;
  }
  private closeWindow() {
    if (!this.window) return;
    this.send({ type: "varcs", numbers: [{ id: OPEN_WINDOW, value: -1 }], texts: [] });
    this.window.groups.forEach((_, i) => this.close(WINDOW.parts[i]));
    this.window = null;
    this.script(LEAVE_WINDOW, this.lastWindow, 1);
    for (const frame of WINDOW_FRAMES) this.script(HIDE_WINDOW, frame);
  }

  /** Builds the game screen for someone who enters, without the panels that come and go. */
  start() {
    this.send({ type: "varcs", numbers: [{ id: OPEN_WINDOW, value: -1 }], texts: [] });
    for (const panel of ALWAYS) this.fill(panel);
    this.script(WATCH_OPENED, component(VIEWPORT));
    for (const window of HIDDEN_WINDOWS) this.script(ALLOW_WINDOW, window, 0);
    this.show(GAME_AREA);
    this.script(START);
  }
  openPanel(...names: PanelName[]) { for (const name of names) { this.fill(PANELS[name]); this.fills.get(name)?.(); } }
  closePanel(...names: PanelName[]) {
    for (const name of names) {
      for (const [place] of PANELS[name].open) this.close(place);
      const { window } = PANELS[name];
      if (window !== undefined) this.script(ALLOW_WINDOW, window, 0);
    }
  }

  text(on: ComponentName, text: string) { this.send({ type: "if_text", component: component(on), text }); }
  hide(on: ComponentName, hidden = true) { this.send({ type: "if_hide", component: component(on), hidden }); }
  show(on: ComponentName) { this.hide(on, false); }
  /** What the player may do with a component or its children `from` to `to`: bits of IfEvent. */
  events(on: ComponentName, events: number, from = -1, to = from) { this.send({ type: "if_events", component: component(on), from, to, events }); }
  animation(on: ComponentName, animation: number) { this.send({ type: "if_animation", component: component(on), animation }); }
  npcHead(on: ComponentName, npc: number) { this.send({ type: "if_npc_head", component: component(on), npc }); }
  playerHead(on: ComponentName) { this.send({ type: "if_player_head", component: component(on) }); }
  item(on: ComponentName, item: number, amount: number) { this.send({ type: "if_item", component: component(on), item, amount }); }
  sprite(on: ComponentName, sprite: number) { this.send({ type: "if_sprite", component: component(on), sprite }); }
  script(id: number, ...args: (number | string)[]) { this.send({ type: "script", id, args }); }

  /**
   * Has Esc close the menu behind Esc again. The ribbon's button closes a modal window and opens that menu in one script; only then the window gives
   * its keys back (script 1364), number 18, and Esc goes with them, as the menu has the same key. To take keys for nothing and give them back
   * sets those of whatever is on top anew. UNRESOLVED: whether the live client runs its scripts in another order.
   */
  giveEscBack() { for (const on of [1, 0]) this.script(GIVE_KEYS_BACK, NO_KEYS, on); }

  /** Makes components blink, instead of those that did: "Click here". A child is written as [component, child]. */
  highlight(...targets: (ComponentName | [ComponentName, number])[]) {
    const numbers = HIGHLIGHTS.slice(0, Math.max(targets.length, this.highlighted)).flatMap((id, i) => {
      const [on, child] = Array.isArray(targets[i]) ? targets[i] : [targets[i], -1];
      return [{ id, value: on ? component(on) : -1 }, { id: id + 1, value: child as number }];
    });
    this.highlighted = targets.length;
    if (numbers.length) this.send({ type: "varcs", numbers, texts: [] });
  }

  private fill({ open, events = [], scripts = [], window }: Panel) {
    for (const [place, group] of open) this.open(place, group);
    for (const [on, from, to, bits] of events) this.events(on, bits, from, to);
    for (const id of scripts) this.script(id);
    if (window !== undefined) this.script(ALLOW_WINDOW, window, 1);
  }
  private closeAt(parent: number) {
    const open = this.open_.get(parent);
    if (!open) return;
    this.open_.delete(parent);
    this.send({ type: "if_close", parent });
    this.forget(open.group);
    open.onClose?.();
    if (!open.over) return;
    this.script(open.over.left);
    for (const window of open.over.windows) this.script(ALLOW_WINDOW, window, 1);
  }
  /** What was open inside an interface that went is gone too. The client closes by itself only what its scripts had opened there. */
  private forget(group: number) {
    if (group in TAKES_KEYS) this.script(GIVE_KEYS_BACK, TAKES_KEYS[group], 0);
    for (const parent of [...this.open_.keys()]) if (groupOf(parent) === group) this.closeAt(parent);
  }
}
