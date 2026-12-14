import type { ListEntry } from "../../../rs3-formats/src/interfaceComponent.ts";
import type { Rect } from "../layout.ts";
import type { Hud, Placed } from "./hud.ts";

/** The open part of a drop-down list. */
export interface OpenList { uid: number; /** how many entries are above the first one shown */ above: number }

/** Where the open part of a list goes: below its component, with as many rows as there are entries or the list wants to show. */
export function listBody({ box, definition: { content } }: Placed): Rect {
  if (content.kind !== "list") return { ...box, height: 0 };
  const rows = Math.min(content.rows, content.entries.length), { top, bottom } = content.body.edges ?? { top: 0, bottom: 0 };
  return { x: box.x, y: box.y + box.height, width: box.width, height: rows * content.rowHeight + top + bottom };
}

/** The drop-down lists of the interface (component type 16): opening one, and picking from it. */
export class Lists {
  open: OpenList | null = null;
  private readonly hud: Hud;
  constructor(hud: Hud) { this.hud = hud; }

  private get node() { return this.open ? this.hud.layout().shown.get(this.open.uid) : undefined; }

  /** The row of the open list at a point, -1 for none. */
  rowAt(x: number, y: number) {
    const { node } = this, content = node?.definition.content;
    if (!node || content?.kind !== "list") return -1;
    const body = listBody(node), row = Math.floor((y - body.y - (content.body.edges?.top ?? 0)) / content.rowHeight);
    return x >= body.x && x < body.x + body.width && row >= 0 && row < Math.min(content.rows, content.entries.length) ? row : -1;
  }

  /** True when the press was for an open list. */
  press(x: number, y: number): boolean {
    if (!this.open) return false;
    const { uid, above } = this.open, row = this.rowAt(x, y), content = this.node?.definition.content;
    this.toggle(uid);
    if (row >= 0 && content?.kind === "list") this.pick(uid, content.entries[above + row].id, true, true);
    return true;
  }
  toggle(uid: number) {
    this.open = this.open?.uid === uid ? null : { uid, above: 0 };
    this.hud.redraw(uid);
  }
  /** True when it was an open list that scrolled. */
  wheel(x: number, y: number, notches: number): boolean {
    const content = this.node?.definition.content;
    if (!this.open || content?.kind !== "list" || this.rowAt(x, y) < 0) return false;
    this.open.above = Math.max(0, Math.min(content.entries.length - content.rows, this.open.above + notches));
    this.hud.redraw(this.open.uid);
    return true;
  }

  /** Choose an entry or not. One list has one chosen entry; its hook gets the entry's number, and whether it is chosen. */
  pick(uid: number, id: number, chosen: boolean, tell: boolean) {
    const { content } = this.hud.components.get(uid);
    if (content.kind !== "list" || !content.entries.some((entry) => entry.id === id)) return;
    const entries = content.entries.map((entry): ListEntry => ({ ...entry, chosen: entry.id === id ? chosen : entry.chosen && !chosen }));
    this.hud.components.edit(uid, { content: { ...content, entries } });
    if (!tell) return;
    this.hud.fire(uid, "selectionchanged", { mouse: { x: id, y: Number(chosen) } });
    this.hud.pointer.picked(uid, id);
  }
}
