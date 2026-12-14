import type { InterfaceComponent } from "../../../rs3-formats/src/interfaceComponent.ts";
import type { Rect } from "../layout.ts";
import type { Hud } from "./hud.ts";

type Radio = Extract<InterfaceComponent["content"], { kind: "radio" }>;

/** Where one option of a group of radio buttons (component type 22) is, with its text: they fill the columns row by row. */
export function optionBox(box: Rect, { columns, spacing, buttonSize }: Radio, index: number): Rect {
  const across = Math.max(1, columns), width = (box.width - (across - 1) * spacing) / across;
  return { x: box.x + (index % across) * (width + spacing), y: box.y + Math.floor(index / across) * (buttonSize + spacing), width, height: buttonSize };
}
export const isIn = ({ x, y, width, height }: Rect, at: { x: number; y: number }) => at.x >= x && at.x < x + width && at.y >= y && at.y < y + height;

/**
 * Choose an option or not; a group has one that is chosen. `tell`: the component's hook and the server hear of it. [I], as no recording has a
 * click on one: the same as for a drop-down list. True when something changed.
 */
export function pickOption(hud: Hud, uid: number, id: number, chosen: boolean, tell: boolean): boolean {
  const { content } = hud.components.get(uid), now = content.kind === "radio" ? content.options.find((o) => o.id === id) : undefined;
  if (content.kind !== "radio" || !now || now.chosen === chosen) return false;
  hud.components.edit(uid, { content: { ...content, options: content.options.map((o) => ({ ...o, chosen: o.id === id ? chosen : o.chosen && !chosen })) } });
  if (tell) { hud.fire(uid, "selectionchanged", { mouse: { x: id, y: Number(chosen) } }); if (chosen) hud.pointer.picked(uid, id); }
  return true;
}
