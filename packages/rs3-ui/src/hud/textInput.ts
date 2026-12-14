import type { Hud } from "./hud.ts";

/** Why a text changed, as the hooks want to know it. */
const TYPED = 0;
const BACKSPACE = 85, ENTER = 84, ESCAPE = 13;

/** The keyboard for the text inputs of the interface (component type 13), one of which can have the focus. */
export class TextInput {
  focused: number | null = null;
  private readonly hud: Hud;
  constructor(hud: Hud) { this.hud = hud; }

  private contentOf(uid: number) {
    if (!this.hud.components.exists(uid)) return undefined;
    const { content } = this.hud.components.get(uid); return content.kind === "input" && content.enabled ? content : undefined;
  }
  focus(uid: number | null) {
    if (this.focused !== null && this.hud.components.exists(this.focused)) this.hud.redraw(this.focused);
    this.focused = uid !== null && this.contentOf(uid) ? uid : null;
    if (this.focused !== null) this.hud.redraw(this.focused);
  }

  /** True when an input took the key, so that it means nothing else. */
  key(key: number, character: number): boolean {
    const uid = this.focused, content = uid === null ? undefined : this.contentOf(uid);
    if (uid === null || !content) { this.focused = null; return false; }
    const { label, maxLength } = content;
    if (key === ESCAPE) this.focus(null);
    else if (key === ENTER) this.hud.fire(uid, "inputsubmit", { text: label.text });
    else {
      const text = key === BACKSPACE ? label.text.slice(0, -1) : character >= 32 ? (label.text + String.fromCodePoint(character)).slice(0, maxLength) : label.text;
      if (text === label.text) return true;
      this.hud.components.edit(uid, { content: { ...content, label: { ...label, text } } });
      this.hud.fire(uid, "contentchanged", { text, option: TYPED });
    }
    return true;
  }
}
