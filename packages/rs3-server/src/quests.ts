import { RS3_SKILLS } from "../../rs3-formats/src/itemStats.ts";
import { celebrate, offerQuest, setActive } from "./content/questBook.ts";
import type { GameData, ListedQuest } from "./gameData.ts";
import type { Player } from "./player.ts";
import { nameOf, type Skill } from "./skills.ts";

/** Params of a quest's config (cache 20261212): what it asks for besides other quests, levels and points, and what it gives. `hidden` ones are not counted. */
const Param = { combat: 7859, kudos: 7860, morytania: 7861, special: 7862, hidden: 7838, items: [6852, 6853, 6854, 6855, 6856, 6857, 6858, 6859, 6860, 6861, 6862, 6863], amounts: [6864, 7705, 7817, 7866, 7867, 7868, 7869, 7870, 7871, 7872, 7873, 7874], suffixes: 7875, xp: [7818, 7819, 7820, 7821, 7822], other: 7823 };
/** The player's quest points; varbits for kudos and for being let into Morytania. */
const POINTS = 1297, KUDOS = 16307, MORYTANIA = 9663;
const PLAIN_XP = /^([\d,]+) (\w+) XP$/;
/** The line of the account summary, and the script that fits its box to it. */
const SUMMARY_LINE = "1656:32", FIT_SUMMARY = 21646;

/** How far a player is, as the quest's own variable says it. */
const stageOf = ({ vars }: Player, { progress: [{ kind, id }] }: ListedQuest) => (kind === "varp" ? vars.get(id) : vars.bit(id));
export const hasStarted = (player: Player, quest: ListedQuest) => stageOf(player, quest) >= quest.progress[0].started;
export const hasDone = (player: Player, quest: ListedQuest) => stageOf(player, quest) >= quest.progress[0].done;
/** By its number in the quest list, as items, recipes and the quest window have it. It is not the one that `game.quest` takes. */
export const questByKey = (data: GameData, key: number) => data.quests.find((q) => q.key === key);
/** By its name in the quest list, where no two are the same. A wrong one is a mistake in content, and must not look like a quest nobody has done. */
function questNamed(data: GameData, name: string): ListedQuest {
  const quest = data.quests.find((q) => q.name === name);
  if (!quest) throw new Error(`the game's quest list has no "${name}"`);
  return quest;
}

/** How far a player is with any quest, for every file: "new" until it has begun. */
export function questState(player: Player, name: string): "new" | "going" | "done" {
  const quest = questNamed(player.world.data, name);
  return hasDone(player, quest) ? "done" : hasStarted(player, quest) ? "going" : "new";
}
/** What to tell a player who can't have something before a quest is done, or undefined when it is. For items, recipes, tasks and all else. */
export function questMissing(player: Player, which: string | ListedQuest): string | undefined {
  const quest = typeof which === "string" ? questNamed(player.world.data, which) : which;
  return hasDone(player, quest) ? undefined : `You need to have completed ${quest.name} to do that.`;
}

/** Tells the account summary how many quests the player has done. */
export function tellQuests(player: Player) {
  const counted = player.world.data.quests.filter(({ params }) => params[Param.hidden] !== 1), done = counted.filter((q) => hasDone(player, q));
  player.screen.text(SUMMARY_LINE, `${done.length}/${counted.length}`);
  player.screen.script(FIT_SUMMARY);
}

/** What a quest asks for, in the order and words of the game's own list (client script 2126). */
export function requirementsOf(player: Player, { questsNeeded, statsNeeded, pointsNeeded, params }: ListedQuest): { text: string; met: boolean }[] {
  const { vars, skills, world } = player, kudos = Number(params[Param.kudos] ?? 0), combat = Number(params[Param.combat] ?? 0);
  return [
    ...questsNeeded.flatMap((id) => world.data.quests.filter((q) => q.id === id)).map((q) => ({ text: q.name, met: hasDone(player, q) })),
    ...(kudos ? [{ text: `${kudos} Kudos`, met: vars.bit(KUDOS) >= kudos }] : []),
    ...(combat ? [{ text: `Combat Level ${combat}`, met: skills.combatLevel >= combat }] : []),
    ...(pointsNeeded ? [{ text: `${pointsNeeded} Quest Points`, met: vars.get(POINTS) >= pointsNeeded }] : []),
    ...(params[Param.morytania] ? [{ text: "Ability to enter Morytania", met: vars.bit(MORYTANIA) === 1 }] : []),
    ...(params[Param.special] ? [{ text: "Something that this server does not know yet", met: false }] : []), // UNRESOLVED: client script 7087 has a rule for each of the 34 quests
    ...statsNeeded.map(({ skill, level }) => ({ text: `Level ${level} ${nameOf(RS3_SKILLS[skill])}`, met: skills.base(RS3_SKILLS[skill]) >= level })),
  ];
}

/** What a quest gives, as the cache has it; `plain` are the lines of experience that say it all, such as "300 Cooking XP". */
export function rewardsOf(data: GameData, { points, params }: ListedQuest) {
  const lines = (param: number) => String(params[param] ?? "").split("<br>").filter(Boolean);
  const items = Param.items.flatMap((param, i) => (param in params ? [{ id: Number(params[param]), amount: Number(params[Param.amounts[i]] ?? 1), suffix: String(params[Param.suffixes + i] ?? "") }] : []));
  const xp = Param.xp.flatMap(lines), skillIn = (line: string) => RS3_SKILLS.find((s) => s === PLAIN_XP.exec(line)?.[2].toLowerCase());
  return {
    points, items, plain: xp.flatMap((line) => { const skill = skillIn(line); return skill ? [{ skill, points: Number(PLAIN_XP.exec(line)![1].replaceAll(",", "")) }] : []; }) as { skill: Skill; points: number }[],
    rest: xp.filter((line) => !skillIn(line)),
    lines: [...(points ? [`${points} Quest Point${points > 1 ? "s" : ""}`] : []), ...xp, ...items.map(({ id, amount, suffix }) => `${amount.toLocaleString("en")} x ${data.item(id)?.name ?? ""} ${suffix}`.trim()), ...lines(Param.other)],
  };
}

/** Whether the player has an item anywhere: for who gives it again only to those who lost it. */
export const owns = ({ backpack, worn, bank }: Player, item: number) => [backpack, worn, bank].some((c) => c.has(item));

/** Gives something that must not get lost: what has no room in the backpack goes to the bank. */
export function award(player: Player, id: number, amount = 1) {
  const left = amount - player.backpack.add(id, amount), { note = -1, noteTemplate = -1 } = player.world.data.item(id) ?? {};
  if (!left) return;
  const banked = player.bank.add(note >= 0 && noteTemplate >= 0 ? note : id, left);
  if (banked) player.message("Your backpack is full, so some of it was sent to your bank.");
  if (banked < left) player.give(id, left - banked);
}

/** A line of a journal: what is done is grey. Names to look for stand between *asterisks*. A text alone is shown as it is, with its own tags. */
export type JournalLine = { text: string; done: boolean } | string;
/** What a quest is besides what the cache has of it: its name, variable, requirements, points, items and experience. */
export interface QuestPlan {
  /** what the player did and what comes next, once it has begun */
  journal(player: Player): readonly JournalLine[];
  /** the item that is pictured when it is complete */
  picture: number;
  /** the music when it is complete, if it has its own: one piece, or several at once */
  jingle?: number | readonly number[];
  /** gives what the cache has only in words: lamps, choices, things that open up. Must not wait for anything. */
  reward?(player: Player): void;
}

/**
 * A quest that can be played. How far a player is stands in the quest's own variable and nowhere else, so the quest list,
 * the maps, NPCs and locs follow by themselves, and it is saved with the rest. Stages are the values of that variable,
 * from `started` to below `done`. docs/CONTENT.md says how to write one.
 */
export class Quest {
  readonly id: number;
  readonly plan: QuestPlan;
  private type: ListedQuest | undefined;

  constructor(id: number, plan: QuestPlan) { this.id = id; this.plan = plan; }

  /** The world looks the quest up when it starts, and does not start when it can't work; `written` are all that can be played. */
  check(data: GameData, written: ReadonlyMap<number, Quest>) {
    const type = data.quests.find((q) => q.id === this.id), wrong = (what: string) => new Error(`quest ${this.id}${type ? ` (${type.name})` : ""}: ${what}`);
    if (!type) throw wrong("not in the game's quest list; a config of the same name may be (docs/CONTENT.md)");
    const [variable, ...more] = type.progress, varp = variable?.kind === "varbit" ? data.varbit(variable.id)?.varp : variable?.id;
    if (varp === undefined || more.length || !data.varp(varp).saved) throw wrong("the cache has no one variable for it that is kept, so it can't be played");
    if (variable.done <= variable.started) throw wrong("its variable says the same for begun and done, so it can't be played");
    const twin = data.quests.find((q) => q !== type && written.has(q.id) && q.progress.some((p) => p.kind === variable.kind && p.id === variable.id && p.started <= variable.done && variable.started <= p.done));
    if (twin) throw wrong(`it has the same values of the same variable as ${twin.name}, so one would begin and end the other`);
    const { rest } = rewardsOf(data, type);
    if (rest.length && !this.plan.reward) throw wrong(`its \`reward\` has to give "${rest.join('", "')}"`);
    this.type = type;
  }
  /** What the cache says about it. */
  get config(): ListedQuest { if (!this.type) throw new Error(`quest ${this.id} is asked about before the world started`); return this.type; }

  /** What a player picks to talk about it, as the live game has it (wiki "Cook's Assistant/Quick guide"). */
  get topic() { return `Talk about '${this.config.name}'.`; }

  stage(player: Player) { return stageOf(player, this.config); }
  at(player: Player, ...stages: number[]) { return this.isGoing(player) && stages.includes(this.stage(player)); }
  isGoing(player: Player) { return hasStarted(player, this.config) && !this.isDone(player); }
  isDone(player: Player) { return hasDone(player, this.config); }
  /** Not begun yet, and everything it asks for is there. */
  canStart(player: Player) { return this.isNew(player) && requirementsOf(player, this.config).every((r) => r.met); }
  isNew(player: Player) { return !hasStarted(player, this.config); }

  /** Asks in the game's own window whether to begin, says what is missing, and begins. Gives whether it has begun. */
  offer(player: Player): Promise<boolean> { return offerQuest(player, this); }
  /** The talk that follows "Accept". The quest is the active one once it is over, also for who walks off during it; not when it ended the quest. */
  accepted(player: Player, talk: () => Promise<void>) { return player.tidyAfter(talk, () => { if (this.isGoing(player)) setActive(player, this.config); }); }
  /** Begins at once; false when it has begun already, or something is missing. */
  start(player: Player) {
    if (!this.canStart(player)) return false;
    this.set(player, this.config.progress[0].started);
    return true;
  }
  /** Goes on to a later stage; false, and nothing happens, when the player is there already or further. */
  advance(player: Player, stage: number) {
    const { started, done } = this.config.progress[0];
    if (stage <= started || stage >= done) throw new Error(`${this.config.name} has no stage ${stage} to go on to: ${started} begins it and ${done} ends it`);
    if (!this.isGoing(player) || stage <= this.stage(player)) return false;
    this.set(player, stage);
    return true;
  }
  /**
   * Ends it, once: everything is given in one go, then comes the game's window. False when it was not going on. Without `celebrates` the window
   * is still to come, e.g. once a film is over: `celebrate` in content/questBook.ts. Who leaves before that has everything but has not seen it.
   */
  finish(player: Player, { celebrates = true } = {}) {
    if (!this.isGoing(player)) return false;
    const { vars, world } = player, { points, items, plain } = rewardsOf(world.data, this.config);
    this.set(player, this.config.progress[0].done); // first: should something go wrong below, nothing is given twice
    vars.set(POINTS, vars.get(POINTS) + points);
    for (const { id, amount } of items) award(player, id, amount);
    this.plan.reward?.(player);
    for (const { skill, points: xp } of plain) player.skills.addXp(skill, xp); // as written there: nothing adds to the experience of a quest
    if (celebrates) celebrate(player, this);
    return true;
  }

  private set({ vars }: Player, value: number) { const { kind, id } = this.config.progress[0]; if (kind === "varp") vars.set(id, value); else vars.setBit(id, value); }
}
