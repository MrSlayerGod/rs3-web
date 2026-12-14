import type { Cs2Vm } from "../cs2vm.ts";
import type { MenuOption, Pointer } from "./pointer.ts";

/** What a menu entry is about, as the game's scripts number it; they show a hint at the mouse for things in the world. */
export const MenuKind = { Other: 0, Component: 1, Loc: 2, Item: 3, Npc: 4, Player: 7 } as const;
export interface MenuEntry extends MenuOption { kind: number }

const textOf = ({ verb, name }: MenuEntry) => (name ? `${verb} ${name}` : verb);

/**
 * What the right-click menu offers. The game draws the menu and the hint at the mouse itself, with interface 1322 and its
 * scripts; they ask for the entries with the commands below. Entries with the same name belong to one group, which
 * the scripts use when the menu gets too long for the screen.
 */
export class Minimenu {
  /** What is under the mouse now; the first is what a click does. */
  hovered: MenuEntry[] = [];
  private shown: MenuEntry[] | null = null;

  get open() { return this.shown !== null; }
  /** Shows entries; returns the number of them and of their groups, which the game's script wants to know. */
  show(entries: MenuEntry[]): [number, number] { this.shown = entries; this.hovered = []; return [entries.length, this.groups().length]; }
  close() { this.shown = null; }
  /** The line at the top left of the screen: what a click does, and how much more there is besides that and "Cancel". */
  get line() {
    const { length, 0: first } = this.hovered;
    return length < 2 ? "" : textOf(first) + (length > 2 ? ` / ${length - 2} more options` : "");
  }

  private groups(): MenuEntry[][] {
    const groups: MenuEntry[][] = [];
    for (const entry of this.shown ?? this.hovered) if (entry.name && groups.at(-1)?.[0].name === entry.name) groups.at(-1)!.push(entry); else groups.push([entry]);
    return groups;
  }
  /** `group` is -1 when the menu is one plain list. */
  private entry(group: number, index: number) { return (group < 0 ? this.shown ?? this.hovered : this.groups()[group] ?? [])[index]; }

  /** The script commands about the menu, by name; those without one in our table are numbered (docs/formats/cs2.md). */
  commands(pointer: Pick<Pointer, "aim" | "stopAim">): Record<string, (vm: Cs2Vm) => void> {
    return {
      get_active_minimenu_entry: (vm) => { const first = this.hovered[0]; vm.pushInt(first?.kind ?? 0); vm.pushString(first?.verb ?? ""); vm.pushString(first?.name ?? ""); vm.pushString(""); },
      get_minimenu_length: (vm) => { vm.pushInt(this.hovered.length); vm.pushInt(0); },
      get_minimenu_target: (vm) => { vm.pushInt(Number(pointer.aim !== null)); vm.pushString(pointer.aim?.name ?? ""); vm.pushString(pointer.aim?.verb ?? ""); },
      targetmode_active: (vm) => vm.pushInt(Number(pointer.aim !== null)),
      targetmode_cancel: () => pointer.stopAim(),
      minimenu_close: () => this.close(),
      // the first entry's text and the size of a group
      unknown_command_28: (vm) => { const group = this.groups()[vm.popInt()] ?? []; vm.pushInt(group.length); vm.pushString(group[0]?.name || (group[0] ? textOf(group[0]) : "")); },
      unknown_command_29: (vm) => { const index = vm.popInt(), entry = this.entry(vm.popInt(), index); vm.pushInt(entry?.kind ?? 0); vm.pushString(entry ? textOf(entry) : ""); vm.pushInt(0); },
      // an entry was clicked, at a point of the menu
      unknown_command_35: (vm) => { vm.popInt(); vm.popInt(); const index = vm.popInt(), entry = this.entry(vm.popInt(), index); this.close(); entry?.act(); vm.pushInt(0); },
    };
  }
}
