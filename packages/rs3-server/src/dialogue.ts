import type { GameData } from "./gameData.ts";
import { component, type ComponentName } from "./components.ts";
import type { Npc } from "./npc.ts";
import type { Player } from "./player.ts";
import { Place } from "./screen.ts";

/**
 * How a speaker looks: a code the text starts with, and the animations of the head. A head of the older make has one for
 * each number of lines, the first for one line; laughing is the same for all. Names of the cache's animations, DOCUMENTED.
 */
const MOODS: Record<"happy" | "calm" | "neutral" | "confused" | "asking" | "laughing" | "scared" | "worried" | "shocked" | "surprised" | "stern" | "angry" | "sad" | "grieving" | "scornful" | "sly", { code: number; head: number; oldHead: number; sameForAll?: true }> = {
  happy: { code: 1, head: 37905, oldHead: 9847 },
  calm: { code: 310, head: 37904, oldHead: 9843 },
  neutral: { code: 2, head: 37902, oldHead: 9807 },
  confused: { code: 5, head: 37933, oldHead: 9811 },
  asking: { code: 3, head: 37930, oldHead: 9827 },
  laughing: { code: 7, head: 37915, oldHead: 9841, sameForAll: true },
  scared: { code: 11, head: 37927, oldHead: 9773 },
  shocked: { code: 13, head: 37921, oldHead: 9746 },
  // the next ones were seen on one make of head only; the other is the animation of the same name
  worried: { code: 302, head: 37926, oldHead: 9769 },
  surprised: { code: 313, head: 37920, oldHead: 9742 },
  stern: { code: 300, head: 37907, oldHead: 9781 },
  angry: { code: 4, head: 37908, oldHead: 9785 },
  sad: { code: 308, head: 37910, oldHead: 9757 },
  grieving: { code: 0, head: 37911, oldHead: 9761 },
  scornful: { code: 6, head: 37929, oldHead: 9831 },
  sly: { code: 12, head: 37931, oldHead: 9836 },
};
export type Mood = keyof typeof MOODS;
/** The mood for a code the game's own texts start with. */
export const moodOf = (code: number) => (Object.keys(MOODS) as Mood[]).find((mood) => MOODS[mood].code === code);

/** The dialogue boxes: the component that goes on, and where the text wraps. */
const NPC_BOX = { group: 1184, next: "1184:15", width: 362, font: 13 } as const;
const PLAYER_BOX = { group: 1191, next: "1191:15", width: 362, font: 13 } as const;
const ITEM_BOX = { group: 1189, next: "1189:20", width: 440, font: 16 } as const;
const MESSAGE_BOX = { group: 1186, next: "1186:8", width: 440, font: 13 } as const;
const CHOICE_BOX = { group: 1188, answers: ["1188:8", "1188:13", "1188:18", "1188:23", "1188:28"] } as const;
/** Varps: whether the player clicked on, and the number of lines in the box. */
const ANSWERED = 101, LINES = 8180;
/** Asks for something to be typed. No recording has it; script 1364 looks for it in this place in this frame, which covers the chat [C]. */
const INPUT_BOX = { group: 1469, place: "1418:2", frame: 1418, over: "1477:795" } as const;
/** Scripts that lay out a box, fill in the answers, and ask for a number or a text. */
const LAY_OUT = 8178, SET_ANSWERS = 5589, ASK_NUMBER = 108, ASK_TEXT = 110;
/** Client variables of a field that scripts have in a window of their own: which one is being filled in, with what (a number), how much fits, what is in it, and where its caret is (script 9833). */
const FIELD = { listener: 2235, mode: 2236, room: 2237, text: 2250, caret: 1029 }, A_NUMBER = 7, NUMBER_ROOM = 10;
const ITEM_ZOOM = 400;

/** What a player answered to a dialogue. */
export type Answer = { button: ComponentName } | { text: string } | { number: number };

/** The dialogue on one player's screen. */
export class Dialogue {
  private readonly player: Player;
  private readonly data: GameData;
  private answer: Answer | null = null;
  private open = false;
  /** puts the open box on the screen, also once more */
  private draw: (() => void) | null = null;
  /** the open page stays while the script goes on, until something else comes */
  private stays = false;
  /** a field of a window waits for what the player types */
  private inField = false;

  constructor(player: Player, data: GameData) { this.player = player; this.data = data; }

  /** A click or an answer came in; the waiting script checks it on the next tick. */
  receive(answer: Answer) { this.answer = answer; }

  /** The client took the box away by itself, as Esc does, while the player may not stop what goes on: it comes again, or nobody could click on. */
  again(closed: readonly number[]) { if (this.open && [this.player.screen.at(Place.dialogue), this.player.screen.at(INPUT_BOX.over)].some((group) => group !== undefined && closed.includes(group))) { const { stays } = this; this.draw?.(); this.stays = stays; } }

  /** The box to type in was closed by the player: what asked for it is over, and whatever else is open stays. */
  abort() { if (this.inField || this.player.screen.isOpen(INPUT_BOX.group)) this.player.scripts.cancel(); }

  npcSays(npc: Npc | number, text: string, mood: Mood) { return this.page(NPC_BOX, () => this.npcPage(npc, text, mood)); }

  /**
   * A page that can't be clicked away yet: it comes without its button, and after `ticks` once more with it, as ever. With `goesOn` it never gets
   * one: the script goes on after `ticks`, and the page stays through its waits until the next one comes or the script is over. CAPTURE_VERIFIED: T1405 to T1409 and T1855 to T1864.
   */
  async held(npc: Npc | number, text: string, mood: Mood, ticks: number, { goesOn = false } = {}) {
    const { scripts, vars, world } = this.player, until = world.now + ticks;
    this.shown(() => { this.layOut(NPC_BOX.group, this.npcPage(npc, text, mood, false)); vars.set(ANSWERED, 1); });
    await scripts.wait(() => world.now >= until || undefined);
    if (goesOn) this.stays = true; else await this.npcSays(npc, text, mood);
  }

  /** Fills in what an NPC says; gives the number of lines. */
  private npcPage(npc: Npc | number, text: string, mood: Mood, button = true) {
    const type = typeof npc === "number" ? npc : npc.type, { morph } = this.data.npc(type) ?? {}, id = morph ? this.player.vars.shown(morph) : type;
    const { screen } = this.player, lines = this.wrap(text, NPC_BOX);
    const { code, head, oldHead, sameForAll } = MOODS[mood];
    screen.hide("1184:11", !button);
    screen.animation("1184:8", !this.data.hasOldHead(id) ? head : oldHead + (sameForAll ? 0 : Math.min(lines.length, 4) - 1));
    screen.text("1184:4", this.data.npc(id)?.name ?? "");
    screen.text("1184:10", `<p=${code}>${lines.join("<br>")}`);
    screen.npcHead("1184:8", id);
    return lines.length;
  }

  playerSays(text: string, mood: Mood) {
    const { screen, name } = this.player, { code, head } = MOODS[mood], lines = this.wrap(text, PLAYER_BOX);
    return this.page(PLAYER_BOX, () => {
      screen.show("1191:11");
      screen.animation("1191:8", head);
      screen.text("1191:4", name);
      screen.text("1191:10", `<p=${code}>${lines.join("<br>")}`);
      screen.playerHead("1191:8");
      return lines.length;
    });
  }

  /** A box with a picture of one item, or of two. */
  shows(items: number[], text: string) {
    const { screen } = this.player, two = items.length > 1, lines = this.wrap(text, ITEM_BOX);
    return this.page(ITEM_BOX, () => {
      for (const on of ["1189:16", "1189:4"] as const) screen.show(on);
      screen.hide("1189:10", !two);
      screen.hide("1189:8");
      screen.hide("1189:7", two);
      (two ? ["1189:12", "1189:14"] as const : ["1189:7"] as const).forEach((on, i) => screen.item(on, items[i], ITEM_ZOOM));
      screen.text("1189:3", lines.join("<br>"));
      screen.show("1186:4");
    });
  }

  message(text: string) {
    const { screen } = this.player, lines = this.wrap(text, MESSAGE_BOX);
    return this.page(MESSAGE_BOX, () => {
      screen.text("1186:3", lines.join("<br>"));
      screen.show("1186:4");
      return lines.length;
    });
  }

  /** Lets the player choose and gives the index of the answer. */
  async choice(answers: readonly string[], title: string): Promise<number> {
    if (answers.length < 1 || answers.length > CHOICE_BOX.answers.length) throw new Error(`a choice has 1 to ${CHOICE_BOX.answers.length} answers, not ${answers.length}`);
    this.shown(() => {
      this.show(CHOICE_BOX.group);
      this.player.screen.script(LAY_OUT);
      this.player.screen.script(SET_ANSWERS, title, answers.length, ...CHOICE_BOX.answers.map((_, i) => answers[i] ?? ""));
    });
    const { button } = await this.wait((a) => "button" in a && CHOICE_BOX.answers.slice(0, answers.length).some((b) => b === a.button));
    return CHOICE_BOX.answers.findIndex((b) => b === button);
  }

  async askNumber(question: string): Promise<number> {
    this.asks(ASK_NUMBER, question);
    return (await this.wait((a) => "number" in a)).number!;
  }
  async askText(question: string): Promise<string> {
    this.asks(ASK_TEXT, question);
    return (await this.wait((a) => "text" in a)).text!;
  }

  /** Lets the player type a number in a field of an open window. No recording has it; its scripts do the rest as soon as they know that it is being filled in [I]. */
  askNumberIn(field: ComponentName): Promise<number> {
    const { player } = this;
    this.inField = true;
    player.send({ type: "varcs", numbers: [[FIELD.mode, A_NUMBER], [FIELD.room, NUMBER_ROOM], [FIELD.caret, 0], [FIELD.listener, component(field)]].map(([id, value]) => ({ id, value })), texts: [{ id: FIELD.text, value: "" }] });
    return player.tidyAfter(async () => (await this.wait((a) => "number" in a)).number!, () => {
      this.inField = false;
      player.vars.setClient(FIELD.listener, -1); // or the keyboard stays with a window that is gone
    });
  }

  /** Waits for a text that another interface asks for. */
  async typedText(): Promise<string> { return (await this.wait((a) => "text" in a)).text!; }

  /** The script waits for something else than an answer: the box goes, but for a page that is to stay. */
  goOn() { if (!this.stays) this.close(); }

  /** The box stays after the last click until something else comes. */
  close() {
    this.stays = false;
    if (!this.open) return;
    this.open = false;
    this.draw = null;
    for (const place of [Place.dialogue, INPUT_BOX.over]) this.player.screen.close(place);
  }

  private shown(draw: () => void) { draw(); this.draw = draw; }
  /** `fill` writes into the box before it opens, and may give its number of lines. */
  private async page({ group, next }: { group: number; next: ComponentName }, fill: () => number | void) {
    this.shown(() => this.layOut(group, fill() ?? undefined));
    await this.wait((a) => "button" in a && a.button === next);
    this.player.vars.set(ANSWERED, 1);
  }
  private layOut(group: number, lines?: number) {
    this.player.vars.set(ANSWERED, 0);
    if (lines !== undefined) this.player.vars.set(LINES, lines);
    this.show(group);
    this.player.screen.script(LAY_OUT);
  }
  private show(group: number) {
    this.open = true;
    this.stays = false;
    this.player.screen.close(INPUT_BOX.over);
    this.player.screen.open(Place.dialogue, group, true);
  }
  private asks(script: number, question: string) { this.shown(() => { this.showInput(); this.player.screen.script(script, question); }); }
  private showInput() {
    this.close();
    this.open = true;
    this.player.screen.open(INPUT_BOX.over, INPUT_BOX.frame, true);
    this.player.screen.open(INPUT_BOX.place, INPUT_BOX.group);
  }

  private wait(fits: (answer: Answer) => boolean): Promise<{ button?: ComponentName; text?: string; number?: number }> {
    this.answer = null;
    return this.player.scripts.wait(() => {
      const { answer } = this;
      this.answer = null;
      return answer && fits(answer) ? answer : undefined;
    });
  }

  /** Breaks text into the lines the box has room for; `<br>` forces one. */
  private wrap(text: string, box: { width: number; font: number }): string[] {
    const width = (line: string) => [...line.replace(/<[^>]*>/g, "")].reduce((sum, c) => sum + this.data.charWidth(c), 0) * box.font;
    return text.split("<br>").flatMap((paragraph) => paragraph.split(" ").reduce((lines: string[], word) => {
      const last = lines.at(-1), longer = last === undefined ? word : `${last} ${word}`;
      return last !== undefined && width(longer) > box.width ? [...lines, word] : [...lines.slice(0, -1), longer];
    }, []));
  }
}
