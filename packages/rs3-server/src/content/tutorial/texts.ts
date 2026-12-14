import fs from "node:fs";
import path from "node:path";
import { moodOf } from "../../dialogue.ts";
import type { Player } from "../../player.ts";
import { OWN_TEXTS } from "./ownTexts.ts";

/**
 * What the tutors and the game say. The texts are the game's own, so they are not in the repository: `node
 * tools/build-tutorial.ts` makes this file from a recording. Without it ownTexts.ts speaks. Content names pages by conversation and number, from 1.
 */
const FILE = path.resolve(import.meta.dirname, "../../../../../.local/tutorial/tutorial.json");

interface Page { kind: "npc" | "player" | "object" | "message" | "choices"; text: string; npc?: number; items?: { id: number }[]; options?: string[] }
export interface SentText { step: number; id: number; text: string; args?: (number | string)[] }
export interface TextFile { conversations: { key: string; pages: Page[] }[]; messages: SentText[]; interfaceTexts: SentText[]; scriptTexts: SentText[]; ticks: { server: { type: string; text?: string; texts?: { id: number; value: string }[] }[] }[] }

/** Client variable with the reward of a quest. */
const REWARD = 2554;

export class Texts {
  private readonly file: TextFile | null;
  private readonly conversations: Map<string, Page[]>;

  constructor(file: TextFile | null) {
    this.file = file;
    this.conversations = new Map(file?.conversations.map(({ key, pages }) => [key, pages]));
  }

  /** Shows pages of a conversation, one after the other. */
  async say(player: Player, conversation: string, ...pages: number[]) {
    for (const number of pages) {
      const page = this.conversations.get(conversation)?.[number - 1];
      if (!page) { await player.messageBox(placeholder(conversation, number)); continue; }
      const [, code, rest] = /^(?:<p=(\d+)>)?([^]*)$/.exec(page.text.replaceAll("{name}", player.name))!, mood = moodOf(Number(code ?? 1));
      if (page.kind === "npc") await player.talkTo(page.npc!).say(rest, mood);
      else if (page.kind === "player") await player.say(rest, mood);
      else if (page.kind === "object") await player.objectBox(page.items!.map((i) => i.id) as [number, number], rest);
      else await player.messageBox(rest);
    }
  }

  /** Shows a page with answers to choose from, and gives the index of the chosen one; -1 without the texts. */
  async ask(player: Player, conversation: string, number: number): Promise<number> {
    const page = this.conversations.get(conversation)?.[number - 1];
    if (page?.options) return player.choice(page.options.filter((o) => o), page.text);
    await player.messageBox(placeholder(conversation, number));
    return -1;
  }

  /** The game's message in the chat that came during a step, for the steps with more than one the how manieth. */
  message(step: number, number = 1) { return this.sent("messages", step)[number - 1]?.text ?? placeholder(`message@${step}`, number); }
  /** The texts of an interface by component number. */
  interface(group: number): [component: number, text: string][] {
    return (this.file?.interfaceTexts ?? []).filter((t) => t.id >>> 16 === group).map((t) => [t.id & 0xffff, t.text]);
  }
  /** What a script that shows text was called with. */
  script(id: number, step: number): (number | string)[] | undefined { return this.sent("scriptTexts", step).find((t) => t.id === id)?.args; }
  /** What a finished quest gives, as its window shows it. */
  get reward() { return this.file?.ticks.flatMap((t) => t.server).flatMap((p) => p.texts ?? []).find((t) => t.id === REWARD)?.value ?? ""; }
  /** What the first one to say something says. */
  get shout() { return this.file?.ticks.flatMap((t) => t.server).find((p) => p.type === "say")?.text ?? placeholder("shout", 1); }

  private sent(section: "messages" | "scriptTexts", step: number) { return (this.file?.[section] ?? []).filter((t) => t.step === step); }
}

const placeholder = (conversation: string, number: number) => `[${conversation} #${number}]`;

/** Reads the texts of a recording, or takes our own. */
export const readTexts = (file = FILE): Texts => new Texts(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as TextFile : OWN_TEXTS);
