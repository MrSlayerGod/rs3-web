import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import { component, type ComponentName } from "../components.ts";
import type { Content } from "../content.ts";
import type { ListedQuest } from "../gameData.ts";
import type { Player } from "../player.ts";
import { hasDone, hasStarted, questByKey, requirementsOf, rewardsOf, tellQuests, type Quest } from "../quests.ts";
import { Place, WINDOW_NUMBER } from "../screen.ts";
import { onWindowOpened } from "./bigWindows.ts";
import { pointAt, pointedAt, stopPointing } from "./tutorial/arrow.ts";

/** The quest window: its number, the list and the book in it, and the same list as a panel. Children are numbers of the list. */
const WINDOW = 17, LIST = 1783, BOOK = 1500, LISTS = ["1783:20", "190:7"] as const, LAST_QUEST = 375;
/** Varps with the quest that is open and the one that is offered; varbits for the open tab, the active quest and whether the map shows where it is. */
const OPEN = 3936, OFFERED = 118, TAB = 14868, ACTIVE = 3260, ON_MAP = 544;
const Journal = { layer: "1500:1", title: 4021, length: 4017, first: 26, lines: 299 } as const;
/** Client variables with the config of the quest that the overview tells of (script 4011 fills it in), and a text: what that asks for, or what a finished one gives. */
const Overview = { layer: "1500:329", quest: 699, text: 2554 } as const;
const Offer = { layer: "1500:400", other: "1500:411", switch: "1500:423", accept: "1500:410", decline: "1500:407", map: "1500:404", sounds: { opens: 8099, accepted: 8102 } } as const;
/** CAPTURE_VERIFIED on the tutorial island and for The Restless Ghost: the sound of a click on the list, and the colours of what is done, which is not struck out, what is next and names in it. */
export const QUEST_OPENED = 36961;
const DONE = "<col=999999>", NEXT = "<col=EB981F>", NAME = "<col=EBE076>";
/** Letters in a line of the journal: the recorded ones have 66 at most, and never room for the next word. */
const WIDTH = 66;
/** Params: what it is about, where it begins, its icon, the age it is in, its achievement. */
const Param = { about: 5968, start: 7814, icon: 7829, age: 7831, achievement: 7158 };

export const QUEST_DONE = 1244;
/** Of who has none in the cache. CAPTURE_VERIFIED for "Necromancy!" (T2250); [I] for the 33 others without one. */
const SIXTH_AGE = 2;
const Complete = { close: ["1244:23", "1244:3"], title: "1244:25", points: "1244:27", item: "1244:24", icon: "1244:20", ages: ["1244:21", "1244:22"], banner: { on: "1244:29", sprite: 37043 } } as const;
/** CAPTURE_VERIFIED at the end of "Learning the Ropes"; other quests have jingles of their own, UNRESOLVED which. The script colours a quest in a list: with 1 white as the active one, with 0 by how far it is [C]. */
const JINGLE = 8695, FANFARE = 3550, RECOLOUR = 4039, QUEST_POINTS = 1297;
/** Varps with the last four achievements, the newest first. */
const LAST_ACHIEVEMENTS = [9612, 9613, 9614, 9615];
/** The objective window: varps for its five places, each with what kind of thing it follows and the achievement; a varp for each, and one that has it draw again. */
const Tracker = { places: [6901, 6902, 1269, 8738, 8739], QUEST: 13, shift: 9, counted: 9622, redraw: 8740 } as const;
const Popup = { place: "1477:657", group: 512, show: 14708, sound: 48145, ticks: 7 } as const;
/** What stands above an achievement, with its picture: a step is one that the adventure guide has, by itself or by its quest. DERIVED from eleven recorded ones and the cache, without an exception. */
const Heading = { whole: { title: "Achievement Complete!", sprite: 37245 }, step: { title: "Step Complete!", sprite: 37095 } } as const;
const ARROW_SLOT = 1;

/** The quest list and the book with journal and overview, for every quest of the game, also those that nobody has written yet. */
export function questBook(game: Content) {
  for (const list of LISTS) game.onButton(list, (player, { child, option }) => {
    const quest = questByKey(player.world.data, child ?? -1), offered = offering.get(player);
    if (!quest || quest === offered) return;
    const views = hasStarted(player, quest) ? [openJournal, openOverview, point] : [openOverview, openJournal, point]; // as script 2162 names them
    if (option === views.length) { if (!hasDone(player, quest)) point(player, quest); return; }
    if (offered || !player.screen.isOpen(BOOK)) player.closeModals(); // looking at another quest is a way to say "not now"
    player.sound(QUEST_OPENED, { volume: 100 });
    views[option - 1]?.(player, quest);
  });
  const open = (player: Player) => (offering.has(player) ? undefined : questByKey(player.world.data, player.vars.get(OPEN)));
  for (const [button, show] of [["1500:16", openOverview], ["1500:425", openJournal]] as const) game.onButton(button, (player) => { const quest = open(player); if (quest) show(player, quest); });
  for (const activate of ["1500:19", "1500:422"] as const) game.onButton(activate, (player) => { const quest = open(player); if (quest) setActive(player, quest); });
  game.onButton(Offer.map, ({ vars }) => vars.setBit(ON_MAP, 1 - vars.bit(ON_MAP)));
  for (const close of Complete.close) game.onButton(close, (player) => player.screen.close(Place.modal));
  onWindowOpened(WINDOW, (player) => {
    allowList(player);
    const offered = offering.get(player);
    if (offered && player.screen.isOpen(BOOK)) showOffer(player, offered); // a click on the tab that is open builds the book anew
  });
}
/** Who is asked whether to begin a quest, and which. */
const offering = new WeakMap<Player, ListedQuest>();
/**
 * The quest that the player is at, which stands out in the lists; null for none. The live game sets it once the talk after "Accept" is over, or the first
 * scene, and none at the end of the quest, which `finish` does here.
 */
export function setActive(player: Player, quest: ListedQuest | null) {
  const { screen, vars } = player, before = vars.bit(ACTIVE), colour = (key: number, on: 0 | 1) => { for (const list of LISTS) screen.script(RECOLOUR, component(list), key, on); };
  if (before === (quest?.key ?? 0)) return;
  vars.setBit(ACTIVE, quest?.key ?? 0);
  if (before) colour(before, 0); // [I]: no recording has one follow another
  if (!quest) return;
  colour(quest.key, 1);
  track(player, quest);
  if (quest.starts[0] && pointedAt(player) === quest.starts[0]) stopPointing(player); // the way to where it begins [C]
}
/** Has the objective window follow a quest, in the first place that is free. CAPTURE_VERIFIED: T283 and T919, where it was the third and the fourth. [I]: a quest that is done makes room for the next. */
function track(player: Player, quest: ListedQuest) {
  const { vars, world } = player, what = ({ params }: ListedQuest) => Tracker.QUEST | (Number(params[Param.achievement] ?? 0) << Tracker.shift), over = new Set(world.data.quests.filter((q) => hasDone(player, q)).map(what));
  if (!quest.params[Param.achievement] || Tracker.places.some((varp) => vars.get(varp) === what(quest))) return;
  const place = Tracker.places.findIndex((varp) => !vars.get(varp) || over.has(vars.get(varp)));
  if (place < 0) return;
  vars.setAll({ [Tracker.places[place]]: what(quest), [Tracker.counted + place]: -1 });
  vars.resend(Tracker.redraw);
}
const allowList = ({ screen }: Player) => screen.events(LISTS[0], IfEvent.op(1) | IfEvent.op(2) | IfEvent.op(3), 0, LAST_QUEST);

/** Shows or takes away the way to where a quest begins. UNRESOLVED: what the live game points at once it has begun. */
function point(player: Player, { name, starts: [start] }: ListedQuest) {
  if (!start || pointedAt(player) === start) stopPointing(player); else pointAt(player, ARROW_SLOT, start, name);
}

function openBook(player: Player, quest: ListedQuest, layer: typeof Journal.layer | typeof Overview.layer) {
  const { screen, vars } = player;
  vars.set(OPEN, quest.key);
  if (!screen.isOpen(BOOK)) {
    screen.closeModals();
    vars.setBit(TAB, 1);
    vars.setBit(WINDOW_NUMBER, WINDOW);
    screen.openWindow(WINDOW, LIST, BOOK);
    allowList(player);
  }
  for (const part of [Journal.layer, Overview.layer] as const) screen.hide(part, part !== layer);
}

export function openJournal(player: Player, quest: ListedQuest) {
  const { screen } = player, lines = journalOf(player, quest).flatMap((line) => (typeof line === "string" ? [line] : written(line)));
  openBook(player, quest, Journal.layer);
  screen.script(Journal.title, quest.name, 1);
  for (let i = 0; i < Journal.lines; i++) screen.text(`${BOOK}:${Journal.first + i}` as ComponentName, lines[i] ?? "");
  screen.script(Journal.length, lines.length, 0);
}

/** What was played says it itself; before that the cache tells what it is about, how to begin and what it takes. */
function journalOf(player: Player, quest: ListedQuest) {
  const plan = player.world.content.quests.get(quest.id)?.plan, needs = requirementsOf(player, quest), say = (text: unknown, done = false) => ({ text: String(text ?? ""), done });
  if (plan && hasStarted(player, quest)) return plan.journal(player);
  return [
    say(quest.params[Param.about]), " ", say(`*To begin:* ${quest.params[Param.start] ?? ""}`), " ",
    say(needs.length ? "*You need:*" : "You need nothing in particular to begin."), ...needs.map(({ text, met }) => say(text, met)),
    ...(plan ? [] : [" ", say("Nobody has brought this quest to this world yet, so it can't be played here for now.")]),
  ];
}

/** Breaks a line to the width of the page, with its colour on every piece: lines are texts of their own there. */
function written({ text, done }: { text: string; done: boolean }): string[] {
  const length = (line: string) => line.replaceAll("*", "").length, colour = done ? DONE : NEXT;
  const pieces = text.split(" ").reduce((lines: string[], word) => (lines.length && length(`${lines.at(-1)} ${word}`) <= WIDTH ? [...lines.slice(0, -1), `${lines.at(-1)} ${word}`] : [...lines, word]), []);
  let name = false;
  const now = () => (name && !done ? NAME : colour);
  return pieces.map((piece) => now() + piece.replace(/\*/g, () => { name = !name; return done ? "" : now(); }));
}

/** The game's script writes the overview; only what the quest asks for comes from here, met ones struck out as script 1164 does. */
function openOverview(player: Player, quest: ListedQuest) {
  const needs = requirementsOf(player, quest).map(({ text, met }) => (met ? `<str=FFFFFE>${text}` : text));
  openBook(player, quest, Overview.layer);
  player.vars.setClient(Overview.text, needs.length ? needs.map((n) => `${n}<br>`).join("") : "None.");
  player.vars.setClient(Overview.quest, quest.id);
  for (const part of [Offer.other, Offer.switch] as const) player.screen.show(part);
  player.screen.hide(Offer.layer);
}

function showOffer(player: Player, quest: ListedQuest) {
  openOverview(player, quest);
  for (const part of [Offer.other, Offer.switch] as const) player.screen.hide(part);
  player.screen.show(Offer.layer);
}

/**
 * The overview with its buttons to begin or not, and the list beside it. CAPTURE_VERIFIED (R13, T260-T268 and T859-T866): while it is open the quest
 * counts as the active one. UNRESOLVED: whether "Not Right Now" has a sound, and that what was active before is so again [I].
 */
export async function offerQuest(player: Player, quest: Quest): Promise<boolean> {
  const { screen, vars } = player, { config } = quest, short = requirementsOf(player, config).filter((r) => !r.met);
  if (!quest.isNew(player)) return false;
  if (short.length) { await player.messageBox(`You can't begin ${config.name} yet. You still need: ${short.map((r) => r.text).join(", ")}.`); return false; }
  const before = vars.bit(ACTIVE);
  player.sound(Offer.sounds.opens);
  vars.set(OFFERED, config.key);
  vars.setBit(ACTIVE, config.key);
  showOffer(player, config);
  offering.set(player, config);
  const { component: answer } = await player.tidyAfter(() => player.click(Offer.accept, Offer.decline), () => { offering.delete(player); vars.set(OFFERED, 0); vars.setBit(ACTIVE, before); });
  if (answer === Offer.accept) player.sound(Offer.sounds.accepted);
  screen.closeModals();
  return answer === Offer.accept && quest.start(player);
}

/** The music, messages and window of a finished quest. Call it last: what is said afterwards stands before the window. */
export function celebrate(player: Player, { config, plan }: Quest) {
  const { screen, vars, world } = player, age = Number(config.params[Param.age] ?? SIXTH_AGE);
  for (const jingle of [plan.jingle ?? JINGLE].flat()) player.jingle(jingle); // after that of a level which the quest gave: the client plays both. UNRESOLVED: how the live game orders them
  player.sound(FANFARE);
  tellQuests(player);
  Complete.ages.forEach((on, i) => screen.hide(on, age !== i + 1));
  screen.text(Complete.title, `You have completed ${config.name}!`);
  screen.text(Complete.points, `Quest Points: <col=BF0000>${vars.get(QUEST_POINTS)}</col>`);
  screen.item(Complete.item, plan.picture, 1);
  screen.sprite(Complete.icon, Number(config.params[Param.icon] ?? -1));
  screen.sprite(Complete.banner.on, Complete.banner.sprite);
  if (vars.bit(ACTIVE) === config.key) vars.setBit(ACTIVE, 0);
  screen.script(RECOLOUR, component(LISTS[0]), config.key, 0);
  vars.setClient(Overview.text, rewardsOf(world.data, config).lines.map((line) => `${line}<br>`).join(""));
  screen.openModal(QUEST_DONE);
  screen.events(Complete.close[0], IfEvent.op(1));
  achieve(player, Number(config.params[Param.achievement] ?? -1));
}

/** The first tick in which the next popup can come: one follows the other. [I]: the only two at once, T605, came at T606 and T614. */
const toldFrom = new WeakMap<Player, number>();
/**
 * An achievement is finished: it is remembered, and told of one tick later. Whether it is done the game sees by itself, from the variables it asks for.
 * A step of the adventure guide is told of in the words of that, and not in the chat [C].
 */
export function achieve(player: Player, number: number) {
  const { vars, world } = player, achievement = world.data.achievement(number);
  if (!achievement) return;
  vars.setAll(Object.fromEntries([number, ...LAST_ACHIEVEMENTS.map((varp) => vars.get(varp))].slice(0, LAST_ACHIEVEMENTS.length).map((value, i) => [LAST_ACHIEVEMENTS[i], value])));
  const { name, description, sprite } = achievement.step ?? achievement, heading = achievement.step ? Heading.step : Heading.whole;
  if (!achievement.step) player.message(`Congratulations! You have completed: '${name}' - ${description}`);
  popup(player, heading, sprite, name, description);
}

/** Tells of something gained in the game's own popup, one tick later; a picture above the words is -1 for none. */
export function popup(player: Player, heading: { title: string; sprite: number }, sprite: number, name: string, text: string) {
  const { screen, world } = player, from = Math.max(world.now + 1, toldFrom.get(player) ?? 0);
  toldFrom.set(player, from + Popup.ticks + 1);
  world.after(from - world.now, () => {
    if (!world.online.includes(player)) return;
    player.sound(Popup.sound, { volume: 200 });
    screen.open(Popup.place, Popup.group);
    screen.script(Popup.show, heading.sprite, sprite, -1, heading.title, name, text);
    world.after(Popup.ticks, () => screen.close(Popup.place));
  });
}
