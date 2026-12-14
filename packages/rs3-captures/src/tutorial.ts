import { numberOf, parseEntries, playerIndexOf, readCapture, splitTicks, textOf, tileOf, type Entry, type Tick } from "./packets.ts";
import { parseTranscript, spawnOf, type Tile } from "./transcript.ts";

/**
 * What a capture of the tutorial island says in words, plus where its people and things stand: the data next to the
 * step-by-step description in docs/formats/tutorial.md. The texts are the game's own, so the result stays on this
 * machine. The names the player has or tried are replaced by {name}.
 */
export interface Tutorial {
  steps: Step[];
  conversations: Conversation[];
  /** texts set on interfaces other than the dialogue boxes */
  interfaceTexts: Said[];
  /** texts handed to interface scripts: popups, the target panel, quest journal titles */
  scriptTexts: (Said & { args: (string | number)[] })[];
  /** hover texts of the map arrows */
  mapTexts: Said[];
  messages: Said[];
  /** pages of the guidance panel (uitutorial, 955); their texts are in the cache under these dbrows */
  panels: { step: number; tick: number; until: number; parent: number; page: number; okButton: boolean }[];
  npcs: IslandNpc[];
  groundItems: (Tile & { id: number; name: string; amount: number; step: number; tick: number; until: number | null })[];
  locs: (Tile & { change: "add" | "remove" | "animate"; id: number; name: string; shape: string; rotation: number; step: number; tick: number })[];
  /** everything the player did and the server sent, as our own packets, without moves of NPCs */
  ticks: (Tick & { step: number })[];
}
/** One value of tut6_main; `objective` is the achievement the tracker shows. */
export interface Step { step: number; tick: number; objectives: { id: number; tick: number }[] }
export interface Conversation { key: string; step: number; tick: number; npc: number | null; pages: Page[] }
export interface Page {
  /** conversation key + "#" + number, the name to use for this page */
  key: string; step: number; tick: number;
  kind: "npc" | "player" | "object" | "message" | "choices";
  /** raw text; `<p=n>` at the start belongs to the head's expression */
  text: string;
  npc?: number; title?: string; animation?: { id: number; name: string };
  items?: { id: number; name: string; zoom: number }[];
  options?: string[]; /** index into options, or null when the player walked away */ picked?: number | null;
}
interface Said { step: number; tick: number; id: number; name: string; text: string }
export interface IslandNpc extends Tile { id: number; name: string; face: string | null; walk: number; box: { min: [number, number]; max: [number, number] }; firstTick: number }

const DIALOGUES: Record<number, Page["kind"]> = { 1184: "npc", 1191: "player", 1189: "object", 1186: "message", 1188: "choices" };
/** 1477:796, where dialogue boxes open */
const DIALOGUE_WINDOW = (1477 << 16) | 796;
const CHOICES_SCRIPT = 5589;
/** hands out three free player names */
const NAME_SUGGESTIONS_SCRIPT = 15557;
const Var = { progress: 7825, objective: 7124, panelParent: 8745, panelPage: 8746 };
/** the map squares of the island, its mine and its cellars */
const ISLAND = { x: [3648, 3904], y: [4160, 4352] };
const OK_BUTTON = (955 << 16) | 17;
/** the player's own account sheet, notes and friends: nothing of the tutorial's */
const ACCOUNT_INTERFACES = new Set([1656, 1417, 1427, 550, 1110, 137, 906, 907, 910]);

const nameOf = (value: string | undefined) => /^(.*?) \([-\d:]+\)$/.exec(value ?? "")?.[1] ?? "";
const groupOf = (component: number) => component >>> 16;

export function readTutorial(transcript: string): Tutorial {
  const text = withoutNames(transcript), ticks = splitTicks(text);
  const out: Tutorial = { steps: [{ step: 0, tick: 0, objectives: [] }], conversations: [], interfaceTexts: [], scriptTexts: [], mapTexts: [], messages: [], panels: [], npcs: [], groundItems: [], locs: [], ticks: [] };
  const stepAt = new Map<number, number>();
  let step = 0, parent = -1, panel: Tutorial["panels"][number] | null = null;
  const dialogue = new DialogueReader();
  for (const { tick, lines } of ticks) {
    for (const e of parseEntries(lines)) {
      const { name, fields: f } = e;
      dialogue.read(e, step, tick);
      const said = (id: string, value: string): Said => ({ step, tick, id: numberOf(id), name: nameOf(id), text: value });
      if (name === "varp_small" || name === "varp_large") {
        const id = numberOf(f.varp), value = numberOf(f.value);
        if (id === Var.progress && (value & 127) !== step) { step = value & 127; out.steps.push({ step, tick, objectives: [] }); }
        else if (id === Var.objective && value > 0) out.steps.at(-1)!.objectives.push({ id: value, tick });
        else if (id === Var.panelParent) parent = value;
        else if (id === Var.panelPage) {
          if (panel) { panel.until = tick; panel = null; }
          if (value > 0) panel = push(out.panels, { step, tick, until: -1, parent, page: value, okButton: false });
        }
      } else if (name === "if_sethide" && numberOf(f.com) === OK_BUTTON) { if (panel) panel.okButton = f.hide === "false"; }
      else if (name === "if_settext") {
        const component = numberOf(f.com), value = textOf(f.text);
        if (value.trim() && !(groupOf(component) in DIALOGUES) && !ACCOUNT_INTERFACES.has(groupOf(component))) out.interfaceTexts.push(said(f.com, value));
      } else if (name.startsWith("client_setvarcstr") && textOf(f.value) && /worldmap_arrow/.test(f.varc)) out.mapTexts.push(said(f.varc, textOf(f.value)));
      else if (name === "message_game" && /^(general|spam)$/.test(f.type)) out.messages.push({ step, tick, id: 0, name: f.type, text: textOf(f.message) });
      else if (name === "runclientscript" && f.types?.includes("s")) {
        const id = numberOf(f.id), args = scriptArgs(e);
        if (id !== CHOICES_SCRIPT && id !== NAME_SUGGESTIONS_SCRIPT) out.scriptTexts.push({ ...said(f.id, args.filter((a) => typeof a === "string" && a).join(" | ")), args });
      } else if (/^obj_(add|reveal)/.test(name)) out.groundItems.push({ ...tileOf(f.coord), id: numberOf(f.id), name: nameOf(f.id), amount: numberOf(f.count), step, tick, until: null });
      else if (name.startsWith("obj_del")) {
        const at = tileOf(f.coord), item = out.groundItems.filter((i) => i.until === null && i.id === numberOf(f.id) && i.x === at.x && i.y === at.y && i.plane === at.plane).pop();
        if (item) item.until = tick;
      } else if (/^loc_(add_change|del|anim)$/.test(name)) {
        const change = name === "loc_del" ? "remove" : name === "loc_anim" ? "animate" : "add", what = f.id ?? f.anim;
        out.locs.push({ change, id: numberOf(what), name: nameOf(what), ...tileOf(f.coord), shape: nameOf(f.shape), rotation: numberOf(f.rotation), step, tick });
      }
    }
    stepAt.set(tick, step);
  }
  const npcNames = npcNamesIn(text);
  out.conversations = dialogue.conversations;
  nameConversations(out.conversations, npcNames);
  out.npcs = islandNpcs(text, npcNames);
  out.ticks = readCapture(text).ticks.map((t) => ({ ...t, step: stepAt.get(t.tick)!, server: t.server.filter((p) => p.type !== "npcs") }));
  return out;
}

function push<T>(list: T[], item: T): T { list.push(item); return item; }

const scriptArgs = (script: Entry) => (script.children[0]?.children ?? []).map((a) => (a.fields.type === "string" ? textOf(a.fields.value) : numberOf(a.fields.value)));

/** Follows the dialogue boxes: their parts are set first, then the box opens; a choice box opens first and gets its options from a script. */
class DialogueReader {
  readonly conversations: Conversation[] = [];
  /** last packet of each kind per component, as "packet component" */
  private readonly parts = new Map<string, Entry["fields"]>();
  private talk: Conversation | null = null;
  private page: Page | null = null;
  private closedAt: number | null = null;

  read({ name, fields: f, children }: Entry, step: number, tick: number) {
    const component = f.com === undefined ? -1 : numberOf(f.com);
    if (name.startsWith("if_set") && groupOf(component) in DIALOGUES) this.parts.set(`${name} ${component}`, f);
    else if (name === "if_opensub" && component === DIALOGUE_WINDOW) this.open(DIALOGUES[numberOf(f.id)], step, tick);
    else if (name === "if_closesub" && component === DIALOGUE_WINDOW) { this.page = null; this.closedAt = tick; }
    else if (name === "resume_pausebutton" && this.page?.options) {
      const option = /option_(\d+) /.exec(f.com);
      if (option) this.page.picked = +option[1] - 1;
    } else if (name === "runclientscript" && numberOf(f.id) === CHOICES_SCRIPT && this.page) {
      const [title, count, ...options] = (children[0]?.children ?? []).map((a) => textOf(a.fields.value));
      this.page.text = title;
      this.page.options = options.slice(0, Number(count));
    }
  }

  private open(kind: Page["kind"], step: number, tick: number) {
    const part = (packet: string, group: number, component: number) => this.parts.get(`if_set${packet} ${(group << 16) | component}`) ?? {};
    const words = (group: number, component: number) => textOf(part("text", group, component).text);
    const head = (group: number) => {
      const animation = part("anim", group, 8).id;
      return { title: words(group, 4), text: words(group, 10), animation: { id: numberOf(animation), name: nameOf(animation) } };
    };
    const item = (component: number) => { const { id, zoomorcount } = part("object_v2", 1189, component); return { id: numberOf(id), name: nameOf(id), zoom: numberOf(zoomorcount) }; };
    const base = { key: "", step, tick, kind };
    const page: Page =
      kind === "npc" ? { ...base, npc: numberOf(part("npchead", 1184, 8).id), ...head(1184) }
      : kind === "player" ? { ...base, ...head(1191) }
      : kind === "object" ? { ...base, text: words(1189, 3), items: part("hide", 1189, 10).hide === "false" ? [item(12), item(14)] : [item(7)] }
      : kind === "message" ? { ...base, text: words(1186, 3) }
      : { ...base, text: "", options: [], picked: null };
    // the next page comes in the tick of the answer or the one after; anything later is a new conversation
    if (!this.talk || (this.closedAt !== null && tick > this.closedAt + 1)) this.talk = push(this.conversations, { key: "", step, tick, npc: null, pages: [] });
    this.talk.npc ??= page.npc ?? null;
    this.talk.pages.push(page);
    this.page = page;
    this.closedAt = null;
  }
}

/** Keys like "tut6_guide@0#1": who talks, the step it started in, the page; a second one in the same step gets "@0.2". */
function nameConversations(conversations: Conversation[], npcNames: Map<number, string>) {
  const used = new Map<string, number>();
  for (const talk of conversations) {
    const who = `${talk.npc === null ? "text" : npcNames.get(talk.npc) ?? `npc_${talk.npc}`}@${talk.step}`, nth = (used.get(who) ?? 0) + 1;
    used.set(who, nth);
    talk.key = nth === 1 ? who : `${who}.${nth}`;
    talk.pages.forEach((page, i) => { page.key = `${talk.key}#${i + 1}`; });
  }
}

const npcNamesIn = (text: string) => new Map([...text.matchAll(/\((?:index=\d+, )?id=([^\s,]+) \((\d+)\), coord=/g)].map((m) => [+m[2], m[1]]));

function islandNpcs(text: string, names: Map<number, string>): IslandNpc[] {
  const onIsland = (t: Tile) => t.x >= ISLAND.x[0] && t.x < ISLAND.x[1] && t.y >= ISLAND.y[0] && t.y < ISLAND.y[1];
  return parseTranscript(text).npcs.filter((n) => onIsland(n.first)).map((n) => ({
    id: n.id, name: names.get(n.id) ?? "", ...spawnOf(n), face: n.spawnAngle, box: { min: [n.min.x, n.min.y] as [number, number], max: [n.max.x, n.max.y] as [number, number] }, firstTick: n.first.tick,
  }));
}

/** Replaces the player's name, the placeholder before it and every name typed in character creation. */
function withoutNames(text: string) {
  const names = new Set([...text.matchAll(new RegExp(`player=\\(index=${playerIndexOf(text)}, name=([^,]*),`, "g"))].map((m) => m[1]));
  for (const [, typed] of text.matchAll(/\[resume_p_stringdialog\] string="([^"]*)"/g)) names.add(typed);
  // the longest first, as one try may be the start of the next
  return [...names].filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, name) => t.replaceAll(name, "{name}"), text);
}
