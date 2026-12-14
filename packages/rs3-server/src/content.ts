import type { CombatClass } from "../../rs3-formats/src/itemStats.ts";
import type { PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import { distance, type Tile } from "./actor.ts";
import type { Click, ComponentName } from "./components.ts";
import type { Item } from "./container.ts";
import type { EffectKind, ModifierSource } from "./effects.ts";
import type { GroundItem, ItemSpawn } from "./groundItems.ts";
import type { Npc, Spawn } from "./npc.ts";
import { applying, together, type Part } from "./parts.ts";
import type { Player, Speaker } from "./player.ts";
import { Quest, type QuestPlan } from "./quests.ts";
import type { Skill } from "./skills.ts";
import type { SongPlace } from "./songs.ts";
import type { Storage } from "./storage.ts";
import type { World } from "./world.ts";

type Result = void | Promise<void>;
/** One id, several, or "any" for all that have nothing of their own. */
export type Ids = number | readonly number[] | "any";
/** An item in a slot of the backpack, or of another container. */
export interface HeldItem extends Item { slot: number }
/** The south-west and north-east corner, both included. */
export interface Area { from: { x: number; y: number }; to: { x: number; y: number }; plane: number }

/** What an NPC leaves behind: `chance` from 0 to 1, always when left out; `when` is asked of who gets it. */
export interface Drop { item: number; amount?: number; chance?: number; when?(player: Player): boolean }
/** What one sees of a thing: a text, or none for what it says otherwise. */
export type Look = string | ((player: Player) => string | undefined);

/** A spell as the live game shows it: animations and graphics, how it flies, in 20 ms and heights above the ground, and its two sounds, as it is cast and as it lands. */
export interface MonsterSpell {
  cast: { animation: number; graphic?: number; height?: number; sound?: { id: number; range: number; rate?: readonly [number, number] } };
  flies: { id: number; start: number; end: number; angle: number; progress: number; fromHeight: number; toHeight: number };
  lands: { graphic: number; height: number; rotation: number; sound?: { id: number; range: number } };
}

/** One blow of who has several kinds: what one sees of it, and its hits, each with the ticks until it lands and the least and most it does. */
export interface Blow {
  animation: number;
  graphic?: { id: number; slot?: number };
  flies?: readonly (Omit<MonsterSpell["flies"], "angle"> & { angle?: number })[];
  /** on who is hit, together with the first hit */
  lands?: readonly { graphic: number; height?: number; slot?: number }[];
  hits: readonly { after: number; damage: readonly [least: number, most: number] }[];
  /** until the next one, if that is not as the cache says */
  ticks?: number;
}

/** How an NPC fights, beyond what the cache says of it. */
export interface Fighter {
  /** animations */
  attack?: number; flinch?: number; death?: number;
  /** sounds, one of each is heard at a time: as it strikes, as it strikes in vain, and when it is hurt */
  sounds?: { attack?: readonly number[]; miss?: readonly number[]; hurt?: readonly number[] };
  /** of who the wiki says nothing about, or something wrong */
  lifePoints?: number; aggressive?: boolean;
  /** the blow it strikes now, after so many others in this fight; instead of `attack`, `spell` and what the cache says of its damage */
  blow?(before: number, random: () => number): Blow;
  /** leaves its place for nobody */
  rooted?: true;
  /** what one sees and hears of the spell it casts, instead of `attack` and `sounds` */
  spell?: MonsterSpell;
  /** casts this once before the others: it takes a twentieth of a skill's level, or one, and does no harm */
  curse?: MonsterSpell & { drains: Skill; says: string };
  /** still has its wounds when a fight is over */
  keepsWounds?: boolean;
  /** ticks from its blow until that lands */
  lands?: number;
  /** goes for NPCs of these types that come beside it, and leaves its place for nobody; it looks around once in so many ticks, counted from the end of its last fight */
  hunts?: { prey: readonly number[]; every: number };
  /** ticks from its death until it is gone, and from then until it is back */
  falls?: number; respawn?: number;
  /** it has no life left: what one sees and hears besides `death` */
  falling?(npc: Npc): void;
  /** does not die: after `falls` ticks it is this type instead, with one life point, and `onNpcDeath` says so */
  yields?: number;
  /** what it leaves behind; other files add theirs with `game.drop` */
  drops?: readonly Drop[];
  /** asked before every attack, e.g. to refuse with a message */
  mayAttack?(player: Player, npc: Npc): boolean;
}

export type Handlers = {
  npc: (player: Player, npc: Npc) => Result;
  loc: (player: Player, loc: PlacedLoc) => Result;
  item: (player: Player, item: HeldItem) => Result;
  groundItem: (player: Player, item: GroundItem) => Result;
  itemOnItem: (player: Player, item: HeldItem, on: HeldItem) => Result;
  itemOnLoc: (player: Player, item: HeldItem, loc: PlacedLoc) => Result;
  itemOnNpc: (player: Player, item: HeldItem, npc: Npc) => Result;
  player: (player: Player, other: Player) => Result;
  itemOnPlayer: (player: Player, item: HeldItem, other: Player) => Result;
};
type Events = {
  start: (world: World) => unknown;
  defaults: (player: Player) => void;
  newPlayer: (player: Player) => void;
  enter: (player: Player) => void;
  ready: (player: Player) => void;
  characterMade: (player: Player) => void;
  spell: (player: Player, number: number) => void;
  npcDeath: (player: Player, npc: Npc, most: boolean) => void;
  death: (player: Player) => void;
  leave: (player: Player) => void;
  levelUp: (player: Player, skill: Skill, level: number, gained: number) => void;
  equip: (player: Player, item: number) => void;
  fightXp: (player: Player, style: CombatClass, points: number) => void;
  toolbelt: (player: Player, tool: number) => void;
  walk: (player: Player) => void;
};

type Talk = (player: Player, speaker: Speaker) => Promise<void>;
type Button = (player: Player, click: Click) => void;
/** A button in some cases only, e.g. during a quest. There is no menu to pick from, so only one file's may apply at a time. */
interface SometimesButton { when(player: Player): boolean; run: Button }
/** One file's function for all who have nothing else, or a part that other files can have beside it (parts.ts). */
type Says<F> = F | Part<F>;

/** What data/rs3/wiki/shops.json can't say of a shop. Both are asked at the click and change nothing. */
export interface ShopPlan { /** the container of the cache that this player finds there */ stock?(player: Player): number; /** what the keeper says instead of opening it */ refuses?(player: Player): string | undefined }

/** "Talk-to" and "Talk to" are the same option. */
export const plainOption = (option: string) => option.toLowerCase().replace(/[- ]/g, " ");
/** The option to talk, and the name that what is said before has among them. */
const TALK = "talk to", GREET = "(greeting)";
/** An NPC of the same type this near is the same one. */
const SAME_NPC = 8;
/** Under which names something is known, the most precise first: both by number, one of them, neither. */
function keysOf(kind: keyof Handlers, ids: number | readonly number[], option: string | number | readonly number[]): string[][] {
  const first = [ids].flat(), second = typeof option === "string" ? [plainOption(option)] : [option].flat(), each = (a: readonly (number | string)[], b: readonly (number | string)[]) => a.flatMap((x) => b.map((y) => `${kind}:${x}:${y}`));
  return [each(first, second), [...each(["any"], second), ...each(first, ["any"])], [`${kind}:any:any`]];
}
const listOf = (ids: Ids) => (ids === "any" ? ["any"] : typeof ids === "number" ? [ids] : ids);

/**
 * Where content says what happens when a player does something. Handlers run as a script of the player
 * (docs/CONTENT.md), except the ones named after an event, which are called at once.
 */
export class Content {
  private readonly handlers = new Map<string, Handlers[keyof Handlers]>();
  private readonly events = new Map<keyof Events, Events[keyof Events][]>();
  /** what several files can have for the same thing, under the same names as the handlers */
  private readonly parts = new Map<string, (Part<Handlers[keyof Handlers]> & { file: string })[]>();
  /** who wrote each handler, and who writes now */
  private readonly files = new Map<string, string>();
  private file = "";
  private readonly buttons = new Map<ComponentName, Button>();
  private readonly sometimes = new Map<ComponentName, (SometimesButton & { file: string })[]>();
  private readonly drags = new Map<ComponentName, (player: Player, from: Click, to: Click) => void>();
  private readonly areas: { area: Area; arrive: (player: Player) => void; leave?: (player: Player) => void }[] = [];
  readonly fighters = new Map<number, Fighter>();
  readonly drops = new Map<number, Drop[]>();
  readonly quests = new Map<number, Quest>();
  readonly shops = new Map<number, ShopPlan>();
  /** the songs of a place (content/songs.ts) */
  songsAt: (at: Tile) => SongPlace | undefined = () => undefined;
  private readonly places = new Map<number, { x: number; y: number }>();
  private readonly reaches = new Map<number, number>();
  private readonly voices = new Map<number, number>();
  private readonly wakes = new Map<string, (player: Player) => Tile>();
  private readonly safeDeaths: ((player: Player) => Tile | undefined)[] = [];
  private readonly looks = new Map<string, Look>();
  /** what files put in the world, so that no two put the same */
  private readonly placed: { what: string; spawn: Tile & { when?(player: Player): boolean }; file: string }[] = [];
  /** what changes chances, experience and levels (effects.ts), and where things go besides the backpack (storage.ts) */
  readonly sources: ModifierSource[] = [];
  readonly effects = new Map<string, EffectKind>();
  readonly storages: Storage[] = [];
  /** the varbits that say something of a player by themselves */
  readonly keptBits = new Map<number, (player: Player) => number | boolean>();
  /** by kind and number, as recipes name them; a recipe that asks for one that is not here is refused */
  readonly unlocks = new Map<string, (player: Player) => boolean>();

  /** Everything that is written meanwhile is this file's: errors name it, and it can't clash with itself. */
  from<T>(file: string, write: () => T): T {
    const before = this.file;
    this.file = file;
    try { return write(); } finally { this.file = before; }
  }

  /** A quest, by the number of its config in the cache; see docs/CONTENT.md. */
  quest(id: number, plan: QuestPlan): Quest {
    const quest = new Quest(id, plan);
    this.once(this.quests, id, quest, `quest ${id}`);
    this.onStart(({ data }) => quest.check(data, this.quests));
    return quest;
  }

  /** A dialogue with an NPC: the script gets its voice. */
  onTalk(npcs: Ids, script: Says<Talk>) {
    const voiced = (talk: Talk): Handlers["npc"] => (player, npc) => talk(player, player.talkTo(npc));
    this.onNpc(npcs, TALK, typeof script === "function" ? voiced(script) : { ...script, run: voiced(script.run) });
  }
  /** What an NPC says before the player picks something to talk about. */
  onGreet(npcs: Ids, script: Talk) { this.add("npc", npcs, GREET, (player, npc) => script(player, player.talkTo(npc))); }
  onNpc(npcs: Ids, option: string, handler: Says<Handlers["npc"]>) { this.add("npc", npcs, option, handler); }
  onLoc(locs: Ids, option: string, handler: Says<Handlers["loc"]>) { this.add("loc", locs, option, handler); }
  onItem(items: Ids, option: string, handler: Says<Handlers["item"]>) { this.add("item", items, option, handler); }
  onGroundItem(items: Ids, option: string, handler: Says<Handlers["groundItem"]>) { this.add("groundItem", items, option, handler); }
  /** One item used on another, whichever was clicked first. */
  onItemOnItem(items: Ids, on: Ids, handler: Says<Handlers["itemOnItem"]>) { this.add("itemOnItem", items, on, handler); }
  onItemOnLoc(items: Ids, locs: Ids, handler: Says<Handlers["itemOnLoc"]>) { this.add("itemOnLoc", items, locs, handler); }
  onItemOnNpc(items: Ids, npcs: Ids, handler: Says<Handlers["itemOnNpc"]>) { this.add("itemOnNpc", items, npcs, handler); }
  /** An option of other players; the world has the list (PLAYER_OPTIONS). */
  onPlayer(option: string, handler: Says<Handlers["player"]>) { this.add("player", "any", option, handler); }
  onItemOnPlayer(items: Ids, handler: Says<Handlers["itemOnPlayer"]>) { this.add("itemOnPlayer", items, "any", handler); }
  fighter(npcs: number | readonly number[], fighter: Fighter) { for (const id of [npcs].flat()) this.once(this.fighters, id, fighter, `fighter ${id}`); }
  /** Something more that an NPC leaves behind, from any file. */
  drop(npcs: number | readonly number[], drop: Drop) { for (const id of [npcs].flat()) this.drops.set(id, [...this.drops.get(id) ?? [], drop]); }
  /** Something that lies somewhere and is there again after a while when it is taken. */
  itemSpawn(spawn: ItemSpawn) {
    this.place(`item ${spawn.item}`, spawn, 0);
    this.onStart(({ groundItems }) => groundItems.place(spawn));
  }
  /** An NPC that no source has (data/rs3/spawns, data/rs3/wiki/spawns-*.json), or that is there only for some. */
  npcSpawn(spawn: Spawn) {
    this.place(`NPC ${spawn.id}`, spawn, SAME_NPC);
    this.onStart(({ npcs }) => {
      if (npcs.all.some((n) => n.type === spawn.id && distance(n.spawn, spawn) <= SAME_NPC && !this.placed.some((p) => p.spawn === n.spawn))) throw new Error(`NPC ${spawn.id} at ${spawn.x},${spawn.y}: the spawn files have it by now, so take it out of ${this.placed.find((p) => p.spawn === spawn)!.file}`);
      npcs.spawn(spawn);
    });
  }
  /** What a shop has for whom, by its `container` in data/rs3/wiki/shops.json. */
  shop(container: number, plan: ShopPlan) { this.once(this.shops, container, plan, `shop ${container}`); }
  /** Where players stand to talk to NPCs that nobody gets next to, as behind a desk. */
  standAt(npcs: number | readonly number[], tile: { x: number; y: number }) { for (const id of [npcs].flat()) this.once(this.places, id, tile, `the place before NPC ${id}`); }
  /** A loc that is used from some tiles away, as one behind a railing. */
  useFrom(loc: number, tiles: number) { this.once(this.reaches, loc, tiles, `how far loc ${loc} is used from`); }
  /** An NPC that can be talked to from some tiles away: nobody walks up to them. */
  talkFrom(npc: number, tiles: number) { this.once(this.voices, npc, tiles, `how far NPC ${npc} is heard`); }
  /** What "Examine" says in place of the data file (data/rs3/wiki/examines.json), or what it has no text for. */
  examine(kind: "npc" | "item" | "loc", ids: number | readonly number[], look: Look) { for (const id of [ids].flat()) this.once(this.looks, `${kind}:${id}`, look, `examining ${kind}:${id}`); }

  /** What a player's equipment, perks or place do to a skill, asked each time it matters; skill is null for the player as a whole. */
  onModify(source: ModifierSource) { this.sources.push(source); }
  /** What an effect does that lasts a while; `player.effects.start` starts it. It is saved by this name. */
  effect(name: string, kind: EffectKind) { this.once(this.effects, name, kind); }
  /** When a player has what a recipe asks for besides levels (recipes.ts), e.g. a quest. */
  unlock(kind: number, id: number, has: (player: Player) => boolean) { this.once(this.unlocks, `${kind}:${id}`, has); }
  /** A varbit that always says this of a player, e.g. whether they wear an amulet. It is asked every tick, so that nobody has to think of setting it: it may look at anything, and changes nothing. */
  keepBit(varbit: number, value: (player: Player) => number | boolean) { this.once(this.keptBits, varbit, value, `varbit ${varbit}`); }
  /** Somewhere items go and come from besides the backpack. */
  storage(storage: Storage) { this.storages.push(storage); }

  /** A click on the interface that no script waits for. Called at once; start a script with `player.start`. */
  onButton(component: ComponentName, handler: Button | SometimesButton) {
    if (typeof handler === "function") this.once(this.buttons, component, handler, `button ${component}`);
    else this.sometimes.set(component, [...this.sometimes.get(component) ?? [], { ...handler, file: this.file }]);
  }
  /** Something dragged from a component and let go over another. */
  onDrag(component: ComponentName, handler: (player: Player, from: Click, to: Click) => void) { this.once(this.drags, component, handler, `dragging ${component}`); }

  /** The world is there, with its NPCs, and nobody is in it yet: for what goes on by itself. */
  onStart(handler: Events["start"]) { this.listen("start", handler); }
  /** What every player starts with, before what was saved of them is put back over it. */
  onDefaults(handler: Events["defaults"]) { this.listen("defaults", handler); }
  /** Entering the game for the first time, before anything is sent. */
  onNewPlayer(handler: Events["newPlayer"]) { this.listen("newPlayer", handler); }
  /** Every time a player enters, once the interface is there. */
  onEnter(handler: Events["enter"]) { this.listen("enter", handler); }
  /** Once the player's own screen stands, which may be long after they entered: their client loads the game's data first. */
  onReady(handler: Events["ready"]) { this.listen("ready", handler); }
  /** A new player has made a character and stands in the world; the game begins. */
  onCharacterMade(handler: Events["characterMade"]) { this.listen("characterMade", handler); }
  /** For everyone who fought it; `most` for the one who did most, whose loot it is. */
  onNpcDeath(handler: Events["npcDeath"]) { this.listen("npcDeath", handler); }
  /** Where the dead wake up, and what they still have then: for all deaths that are not safe. Without it at the world's start, with everything. */
  onWake(wakes: (player: Player) => Tile) { this.once(this.wakes, "everyone", wakes, "where the dead wake up"); }
  /** A death that costs nothing, as in a quest's fight: gives the tile where the player wakes, with all they have, or undefined when this death is none of it. */
  safeDeath(wakes: (player: Player) => Tile | undefined) { this.safeDeaths.push(wakes); }
  /** A player has fallen, and stands where the dead wake up. Also comes for who left the game or whose server stopped while they lay there. */
  onDeath(handler: Events["death"]) { this.listen("death", handler); }
  /** A player leaves the game: before they are saved, and before the NPCs go that only they see. */
  onLeave(handler: Events["leave"]) { this.listen("leave", handler); }
  onLevelUp(handler: Events["levelUp"]) { this.listen("levelUp", handler); }
  /** A spell chosen to be cast by itself, by its number in the book. */
  onSpell(handler: Events["spell"]) { this.listen("spell", handler); }
  /** Experience that a style's skills got for an NPC's death, before anything is added to it and without Constitution's. */
  onFightXp(handler: Events["fightXp"]) { this.listen("fightXp", handler); }
  /** Something put on. */
  onEquip(handler: Events["equip"]) { this.listen("equip", handler); }
  /** A tool moved from the backpack to the tool belt. */
  onToolbelt(handler: Events["toolbelt"]) { this.listen("toolbelt", handler); }
  /** Every tick in which a player took a step. */
  onWalk(handler: Events["walk"]) { this.listen("walk", handler); }
  /** Coming into an area, on foot or by a teleport, stairs and the like; not who enters the game there. `leave`: going out of it in such a way. */
  onArrive(area: Area, arrive: (player: Player) => void, leave?: (player: Player) => void) { this.areas.push({ area, arrive, leave }); }

  // --- for the world

  /**
   * What happens when this player does something with a thing that is known by these numbers, the first one before the
   * others. For each in turn, and then for "any": the parts that apply now, or else the one handler for it.
   */
  find<K extends keyof Handlers>(kind: K, ids: number | readonly number[], option: string | number | readonly number[], player: Player): Handlers[K] | undefined {
    return this.firstOf(keysOf(kind, ids, option).flat(), player);
  }
  /** The same for an item used on another: whichever was clicked first, what names both goes before what names one, and that before what is for all. */
  findPair(item: number, on: number, player: Player): { run: Handlers["itemOnItem"]; swapped: boolean } | undefined {
    const there = keysOf("itemOnItem", item, on), back = keysOf("itemOnItem", on, item);
    for (const i of there.keys()) for (const swapped of [false, true]) {
      const run = this.firstOf<"itemOnItem">((swapped ? back : there)[i], player);
      if (run) return { run, swapped };
    }
    return undefined;
  }
  private firstOf<K extends keyof Handlers>(keys: readonly string[], player: Player): Handlers[K] | undefined {
    for (const key of keys) {
      const own = this.handlers.get(key), now = applying(this.parts.get(key), player);
      if (now.length) return together(now as unknown as Part<never>[], key.endsWith(`:${TALK}`) ? { greet: this.handlers.get(key.replace(TALK, GREET)) as never, ordinary: own as never } : undefined) as Handlers[K];
      if (own) return own as Handlers[K];
    }
    return undefined;
  }
  /** What a file says about how something looks to this player, by the numbers it is known by. */
  lookOf(kind: "npc" | "item" | "loc", ids: readonly number[], player: Player): string | undefined {
    for (const id of ids) { const look = this.looks.get(`${kind}:${id}`), text = typeof look === "function" ? look(player) : look; if (text) return text; }
    return undefined;
  }
  reachOf(loc: number) { return this.reaches.get(loc) ?? 1; }
  heardFrom(npc: number) { return this.voices.get(npc); }
  placeBefore(npc: number) { return this.places.get(npc); }
  placeOfWaking(player: Player): Tile | undefined {
    for (const wakes of this.safeDeaths) { const at = wakes(player); if (at) return at; }
    return this.wakes.get("everyone")?.(player);
  }
  emit<K extends keyof Events>(event: K, ...args: Parameters<Events[K]>) { for (const handler of this.events.get(event) ?? []) (handler as (...a: Parameters<Events[K]>) => void)(...args); }
  click(player: Player, click: Click) {
    const [own, ...more] = applying(this.sometimes.get(click.component), player), other = more.find((b) => b.file !== own.file);
    if (other) throw new Error(`button ${click.component}: ${own.file} and ${other.file} both have something for it now, and nothing to pick by`);
    (own?.run ?? this.buttons.get(click.component))?.(player, click);
  }
  drag(player: Player, from: Click, to: Click) { this.drags.get(from.component)?.(player, from, to); }
  arrive(player: Player, before: Tile) {
    for (const { area, arrive, leave } of this.areas) { const is = inside(area, player); if (is !== inside(area, before)) (is ? arrive : leave)?.(player); }
  }

  private add<K extends keyof Handlers>(kind: K, ids: Ids, options: string | Ids, handler: Says<Handlers[K]>) {
    const second = typeof options === "string" && options !== "any" ? [plainOption(options)] : listOf(options as Ids);
    for (const key of listOf(ids).flatMap((id) => second.map((option) => `${kind}:${id}:${option}`))) {
      if (typeof handler === "function") this.once(this.handlers, key, handler); else this.join(key, handler as Part<Handlers[keyof Handlers]>);
    }
  }
  /** Adds a part. Of one file's with the same `ask` the first that applies goes; between files that would be chance. */
  private join(key: string, part: Part<Handlers[keyof Handlers]>) {
    const { file } = this, there = this.parts.get(key) ?? [], other = there.find((p) => p.file !== file && p.ask === part.ask);
    if (other) throw new Error(`${key}: ${other.file} and ${file} both have a part in it, and each needs an \`ask\` of its own for the player to pick by`);
    this.parts.set(key, [...there, { ...part, file }]);
  }
  /** Two files that put the same thing in the same place are a mistake: there would be two of it. With a `when` on both, they may be for different players. */
  private place(what: string, spawn: Content["placed"][number]["spawn"], near: number) {
    const { file } = this, other = this.placed.find((p) => p.what === what && p.file !== file && distance(p.spawn, spawn) <= near && !(p.spawn.when && spawn.when));
    if (other) throw new Error(`${what} at ${spawn.x},${spawn.y}: ${other.file} and ${file} both put it there`);
    this.placed.push({ what, spawn, file });
  }
  /** Two handlers for the same thing are a mistake: one of them would never run. */
  private once<K, V>(map: Map<K, V>, key: K, value: V, name = String(key)) {
    if (map.has(key)) throw new Error(`there is already content for ${name}: in ${this.files.get(name) || "an unnamed file"}, and now in ${this.file || "an unnamed file"}`);
    map.set(key, value);
    this.files.set(name, this.file);
  }
  private listen<K extends keyof Events>(event: K, handler: Events[K]) { this.events.set(event, [...this.events.get(event) ?? [], handler]); }
}

export const inside = ({ from, to, plane }: Area, at: Tile) => at.plane === plane && at.x >= from.x && at.x <= to.x && at.y >= from.y && at.y <= to.y;
