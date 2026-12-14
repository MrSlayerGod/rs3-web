export interface ChatLine { uid: number; type: number; /** when it was said: in client cycles, and as a time of day */ clock: number; time: string; name: string; text: string }
const KEPT = 500;

/** The lines of the chat box, newest first. */
export class ChatHistory {
  private lines: ChatLine[] = [];
  private nextUid = 1; // the scripts take 0 for "no line"
  /** goes up with every line */
  changes = 0;
  add(type: number, text: string, name = "", clock = 0) {
    this.lines.unshift({ uid: this.nextUid++, type, clock, time: new Date().toTimeString().slice(0, 8), name, text });
    this.lines.length = Math.min(this.lines.length, KEPT);
    this.changes++;
  }
  clear() { this.lines = []; this.changes++; }
  ofType(type: number) { return this.lines.filter((l) => l.type === type); }
  byUid(uid: number) { return this.lines.find((l) => l.uid === uid); }
  get last() { return this.lines[0]; }
  older(uid: number) { return this.lines.find((l) => l.uid < uid); }
  newer(uid: number) { return this.lines.filter((l) => l.uid > uid).at(-1); }
}
