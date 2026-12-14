import { canReach } from "../../rs3-collision/src/reach.ts";
import { findRoute } from "../../rs3-collision/src/route.ts";
import type { PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import { EXAMINE, EXAMINE_PLAYER, MAX_CHAT, PROTOCOL_VERSION, RUN_BUTTON, walkTargetOf, type GamePacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import { apart, distance, type Actor, type Tile } from "./actor.ts";
import { climb, isClimb } from "./climbing.ts";
import { Combat } from "./combat.ts";
import { childOf, groupOf, nameOf, type Click } from "./components.ts";
import { Content, type Fighter, type Handlers, type HeldItem } from "./content.ts";
import { Doors } from "./doors.ts";
import { beside, canSee, TAKEN, TOO_FAR, within, type Errand } from "./errand.ts";
import { NO_EXAMINES, type Examines } from "./examines.ts";
import { NO_DATA, type GameData } from "./gameData.ts";
import { optionsOf, type Ground } from "./ground.ts";
import { GroundItems, type GroundItem } from "./groundItems.ts";
import { Instances } from "./instances.ts";
import { Locs } from "./locs.ts";
import type { Npc, Spawn } from "./npc.ts";
import { Npcs } from "./npcs.ts";
import { npcStats, type MonsterFacts } from "./npcStats.ts";
import { PANELS } from "./panels.ts";
import { Player, type SavedPlayer } from "./player.ts";
import type { Saves } from "./saves.ts";
import type { Skill } from "./skills.ts";
import { View, VIEW_DISTANCE } from "./view.ts";

export const TICK_MS = 600;
/** Lumbridge castle courtyard; `RS3_SPAWN=x,y,plane` starts players somewhere else, without making a character first. */
export const SPAWN: Readonly<Tile> = { x: 3222, y: 3218, plane: 0, ...startFrom(process.env.RS3_SPAWN) };
function startFrom(text: string | undefined): Partial<Tile> {
  if (!text) return {};
  const [x, y, plane = 0] = text.split(",").map(Number);
  return { x, y, plane };
}
const MAX_PLAYERS = 2047;
/** Players this many tiles away hear what someone says. */
const HEARING = 15;
/** Packets kept per player per tick; a real client sends a few. */
const MAX_INBOX = 50;
/** Locs this far away can be looked at: as far as the map is drawn. */
const SIGHT = 128;
/** Ticks between saving everybody. */
const SAVE_TICKS = 17;
/** What can be done with other players, by option number; all come below "Walk here" in the menu (seen in the recording). */
export const PLAYER_OPTIONS: Record<number, string> = { 2: "Follow", 3: "Trade with", 5: "Req Assist", [EXAMINE_PLAYER]: "Examine" };
/** Tiles from which one deals with who stands behind a counter: the booth between. */
const COUNTER = 2;
const NOTHING = "Nothing interesting happens.";

/** The player's end of a connection, as the game sees it. */
export interface Session {
  send(packet: ServerPacket): void;
  /** End the connection because the same player entered from somewhere else. */
  replaced(): void;
  /** End the connection with a reason for the player. */
  refuse(reason: string): void;
  /** End the connection because the player logged out: their page shows the login screen. */
  loggedOut(): void;
}

/** Everything a player in the world can send. */
type Packet<T extends GamePacket["type"]> = Extract<GamePacket, { type: T }>;

/** What a world is made of besides its map. Without them it has doors and stairs, but nothing else to do. */
export interface WorldOptions {
  data?: GameData;
  content?: Content;
  npcs?: readonly Spawn[];
  /** what is known of a monster besides the cache, by NPC id; without its life points it can't be fought */
  monsters?: (npc: number) => MonsterFacts | undefined;
  examines?: Examines;
  saves?: Saves;
  /** where new players start and the dead wake up */
  start?: Tile;
  /** what every chance is decided with; tests choose the numbers */
  random?: () => number;
}

/**
 * The game state. It changes only inside `tick` and in scripts, which go on right after one; connections queue what
 * they want between ticks. It knows nothing about sockets or timers.
 */
export class World {
  readonly ground: Ground;
  readonly data: GameData;
  readonly content: Content;
  readonly locs: Locs;
  readonly npcs: Npcs;
  readonly groundItems: GroundItems;
  readonly combat: Combat;
  readonly instances = new Instances(this);
  readonly spawn: Readonly<Tile>;
  readonly random: () => number;
  /** ticks since the world started */
  now = 0;
  private readonly players = new Map<number, Player>();
  private readonly views = new Map<Player, View>();
  private readonly entering = new Map<Session, string>();
  private readonly leaving = new Set<Session>();
  readonly doors: Doors;
  private readonly examines: Examines;
  private readonly saves: Saves | undefined;
  /** Players whose last save failed, by account in lower case: tried again with every other, also after they left. */
  private readonly unsaved = new Map<string, SavedPlayer>();
  private later: { at: number; then: () => void }[] = [];

  constructor(ground: Ground, { data = NO_DATA, content = new Content(), npcs = [], monsters = () => undefined, examines = NO_EXAMINES, saves, start = SPAWN, random = Math.random }: WorldOptions = {}) {
    this.ground = ground; this.spawn = start; this.data = data; this.content = content; this.examines = examines; this.saves = saves; this.random = random;
    this.doors = new Doors(ground);
    const world = this;
    this.locs = new Locs(ground, { get now() { return world.now; }, sendAll: (packet) => { for (const p of this.online) p.send(packet); }, after: (ticks, then) => this.after(ticks, then) });
    this.groundItems = new GroundItems(data, () => this.now);
    this.npcs = new Npcs({
      get online() { return world.online; },
      get now() { return world.now; },
      map: ground.map, random,
      config: (id) => data.npc(id),
      stats: (id) => {
        // one who shows each player another NPC fights as the first of them does: it is the same one for all
        const { morph } = data.npc(id) ?? {}, as = morph ? [...morph.ids, morph.otherwise].find((child) => child >= 0) ?? id : id;
        return npcStats(data.npc(as), factsOf(monsters(id) ?? monsters(as), content.fighters.get(id)));
      },
      showNpc: (npc, packet, to = () => true) => { for (const p of this.online) if (this.view(p).sees(npc) && to(p)) p.send(packet); },
      meet: (npc) => { for (const p of this.online) this.view(p).meet(npc); },
      stays: (npc) => { const { hunts, rooted } = content.fighters.get(npc.type) ?? {}; return !!hunts || !!rooted; },
    });
    this.combat = new Combat(this);
    for (const spawn of npcs) this.npcs.spawn(spawn);
    content.emit("start", this);
  }

  get online(): readonly Player[] { return [...this.players.values()]; }
  view(player: Player) { return this.views.get(player)!; }

  // --- what connections do

  enter(name: string, session: Session) { this.entering.set(session, name); }
  leave(session: Session) { if (!this.entering.delete(session)) this.leaving.add(session); }
  receive(session: Session, packet: GamePacket) {
    const p = this.online.find((o) => o.session === session);
    if (p && p.inbox.length < MAX_INBOX) p.inbox.push(packet);
  }

  // --- for content

  /** Does something after a number of ticks, whoever is still there. For a player's own things use `player.delay`. */
  after(ticks: number, then: () => void) { this.later.push({ at: this.now + ticks, then }); }
  /** The way from someone to a tile, or to one that `arrived` accepts. */
  route(from: Tile, x: number, y: number, arrived?: (x: number, y: number) => boolean) { return findRoute(this.ground.map, from.x, from.y, from.plane, x, y, arrived); }
  teleport(player: Player, to: Tile) {
    const before = { x: player.x, y: player.y, plane: player.plane };
    player.moveTo(to);
    player.loading = { x: to.x, y: to.y, plane: to.plane };
    player.send({ type: "place", ...player.loading });
    this.instances.left(player);
    this.content.arrive(player, before);
  }
  /** Something that flies from one to the other, or to a tile, for all who see either. Times in 20 ms, heights above the ground. */
  projectile(from: Actor, to: Actor | Tile, o: { id: number; start: number; end: number; fromHeight: number; toHeight: number; progress: number; angle?: number }) {
    const ends = "who" in to ? [from, to] : [from], middle = (a: Actor | Tile) => ("size" in a ? [a.x * 2 + a.size, a.y * 2 + a.size] : [a.x * 2 + 1, a.y * 2 + 1]), [fromX, fromY] = middle(from), [toX, toY] = middle(to);
    const packet: ServerPacket = {
      type: "projectile", id: o.id, plane: from.plane, fromX, fromY, toX, toY, to: ends.slice(1).map(({ who }) => who),
      start: o.start, end: o.end, fromHeight: o.fromHeight, toHeight: o.toHeight, angle: o.angle ?? 0, progress: o.progress,
    };
    for (const p of this.online) if (ends.some((end) => p === end || p.sees(end))) p.send(packet);
  }
  /**
   * Runs the content for something a player does, as a script; says so when there is none. When the script before has yet to
   * end, this one begins only after everybody's turn in the tick: an item is looked up again then, and may be gone.
   */
  use<K extends keyof Handlers>(kind: K, player: Player, ids: number | readonly number[], option: string | number | readonly number[], ...args: Tail<Parameters<Handlers[K]>>) {
    if (player.locked) return;
    const handler = this.content.find(kind, ids, option, player) as ((player: Player, ...args: unknown[]) => unknown) | undefined;
    if (!handler) { player.message(NOTHING); return; }
    const [thing, ...others] = args as unknown[];
    player.start(() => {
      const now = kind === "groundItem" ? this.stillLying(player, thing as GroundItem) : kind.startsWith("item") ? this.stillHeld(player, thing as HeldItem) : thing;
      return now ? handler(player, now, ...others) : undefined;
    });
  }
  levelUp(player: Player, skill: Skill, level: number, gained: number) { this.content.emit("levelUp", player, skill, level, gained); }

  /** Whether a character name belongs to someone else. */
  nameTaken(name: string, player: Player) {
    const same = (other: string) => other.toLowerCase() === name.toLowerCase();
    return this.characters().some((p) => p.account.toLowerCase() !== player.account.toLowerCase() && (same(p.account) || same(p.name)));
  }

  /** The account and name of everyone there is. */
  characters(): { account: string; name: string }[] {
    const here = [...this.online, ...this.unsaved.values()], accounts = new Set(here.map((p) => p.account.toLowerCase()));
    return [...here, ...this.saves?.names().filter((p) => !accounts.has(p.account.toLowerCase())) ?? []];
  }

  saveAll() { safely(() => this.save(...this.online)); }
  /** Saves these players in one go, so that what went from one to the other is never with both of them or with neither, and with them everyone whose last save failed. */
  save(...players: Player[]) {
    for (const p of players) this.unsaved.set(p.account.toLowerCase(), p.saved);
    if (!this.unsaved.size) return;
    this.saves?.save(...this.unsaved.values());
    this.unsaved.clear();
  }

  // --- the tick

  tick() {
    this.now++;
    for (const p of this.online) if (this.leaving.has(p.session)) this.remove(p);
    this.leaving.clear();
    for (const [session, name] of this.entering) safely(() => this.add(name, session));
    this.entering.clear();

    const due = this.later.filter((l) => l.at <= this.now);
    this.later = this.later.filter((l) => l.at > this.now);
    for (const { then } of due) safely(then);

    for (const p of this.online) for (const packet of p.inbox.splice(0)) {
      const target = walkTargetOf(packet), { locked } = p;
      safely(() => this.handle(p, packet));
      if (target) p.flag.answer(locked ? undefined : target);
    }
    for (const p of this.online) safely(() => p.scripts.tick());
    this.npcs.wake();
    safely(() => this.combat.begin());
    safely(() => this.npcs.tick());
    for (const p of this.online) safely(() => this.act(p));
    safely(() => this.combat.tick());
    for (const p of this.online) p.passTime();
    this.groundItems.tick();
    for (const p of this.online) p.flag.update(p, (packet) => p.send(packet)); // before the last step itself, as the live game sends it [M]
    for (const [bit, value] of this.content.keptBits) for (const p of this.online) safely(() => p.vars.setBit(bit, Number(value(p))));
    this.showAll();
    for (const p of this.online) this.speak(p);
    if (this.now % SAVE_TICKS === 0) this.saveAll();
  }

  /** Tells every player what changed around them, now that everyone has moved. */
  private showAll() {
    const around = { online: this.online, npcs: this.npcs, groundItems: this.groundItems.all };
    for (const p of this.online) safely(() => this.view(p).update(around));
    // who was shown to somebody that has just arrived may be asleep still
    for (const a of [...this.online, ...this.npcs.awake, ...this.online.flatMap((p) => this.view(p).shown)]) { a.steps = []; a.moved = false; }
  }

  private act(p: Player) {
    this.ground.loadAround(p.x, p.y);
    if (p.following) this.follow(p, p.following);
    if (p.enemy) this.combat.approach(p, p.enemy);
    if (p.using?.who && !p.using.valid()) this.arrive(p, p.using); // says so instead of walking on
    if (p.using?.who) p.route = this.routeTo(p, p.using); // they may have walked on
    if (p.route.length) this.move(p);
    else if (p.using) this.arrive(p, p.using);
    if (p.using?.charge && p.using.reached(p.x, p.y)) this.arrive(p, p.using);
  }

  /** Walks to where the other one came from, so that it looks like walking behind them. Two who follow each other never get there for good: they go round and round [I]. */
  private follow(p: Player, other: Player) {
    if (!this.canFollow(p, other)) { p.interrupt(); p.message(goneFrom(other)); return; }
    const { behind } = other, next = (x: number, y: number) => beside(this.ground.map, x, y, other);
    if (distance(behind, other) === 1) p.route = this.route(p, behind.x, behind.y);
    else p.route = this.route(p, other.x, other.y, next); // they have not walked yet
    if (!p.route.length && other.following === p) p.route = this.route(p, other.x, other.y, (x, y) => next(x, y) && (x !== p.x || y !== p.y));
  }

  /** Not any more when they are gone, or far off by a teleport: nobody is to cross the map after them. */
  private canFollow(p: Player, other: Player) { return this.online.includes(other) && distance(p, other) <= VIEW_DISTANCE; }

  private move(p: Player) {
    const before = { x: p.x, y: p.y, plane: p.plane };
    for (const d of p.route.splice(0, p.run ? 2 : 1)) {
      if (!p.passing && !this.ground.map.canStep(p.x, p.y, p.plane, d)) { p.route = []; break; } // someone closed a door since
      p.behind = { x: p.x, y: p.y, plane: p.plane };
      p.step(d);
    }
    if (!p.steps.length) return;
    this.content.arrive(p, before);
    this.content.emit("walk", p);
  }

  /** The player stands still with something to do: do it, on the tick after arriving. */
  private arrive(p: Player, errand: Errand) {
    p.using = null;
    p.route = [];
    p.flag.drop(); // the walk that was clicked for is over, also when the errand starts another
    if (!errand.valid()) { p.face(null); if (errand.gone) p.message(errand.gone); return; }
    if (errand.reached(p.x, p.y)) errand.act();
    else { p.face(null); p.message(TOO_FAR); }
  }

  private speak(p: Player) {
    for (const text of p.said.splice(0)) for (const to of this.online) if (to === p || (!to.alone && !p.alone && to.near(p, HEARING))) to.send({ type: "chat", index: p.index, name: p.name, text });
  }

  // --- what players ask for; none of it can be trusted

  private handle(p: Player, packet: GamePacket) {
    switch (packet.type) {
      case "walk": if (this.free(p)) p.route = this.route(p, packet.x, packet.y); break;
      case "use_loc":
        if (packet.option === EXAMINE) this.examineLoc(p, packet);
        else this.useOn(p, () => this.locErrand(p, packet, (loc, option) => this.useLocNow(p, loc, option)));
        break;
      case "use_npc":
        if (packet.option === EXAMINE) this.examineNpc(p, packet.index);
        else if (!this.attacksAlready(p, packet)) this.useOn(p, () => this.useNpc(p, packet));
        break;
      case "use_ground_item":
        if (packet.option === EXAMINE) this.examineItem(p, packet);
        else this.useOn(p, () => this.useGroundItem(p, packet));
        break;
      case "use_player": this.usePlayer(p, packet); break;
      case "use_on_loc": this.useOn(p, () => {
        const item = this.heldItem(p, packet);
        return item && this.locErrand(p, { ...packet.on, option: null }, (loc) => { if (!this.stillHeld(p, item)) return; p.turnTo(middleOf(loc)); this.use("itemOnLoc", p, item.id, [this.shownLoc(p, loc)?.id ?? loc.id, loc.id], item, loc); });
      }); break;
      case "use_on_npc": this.useOn(p, () => {
        const item = this.heldItem(p, packet), npc = this.visibleNpc(p, packet.index), shown = npc && this.shownNpc(p, npc);
        return item && shown ? this.npcErrand(p, npc, () => { if (this.stillHeld(p, item)) this.use("itemOnNpc", p, item.id, [shown.id, npc.type], item, npc); }) : null;
      }); break;
      case "use_on_player": this.useOn(p, () => {
        const item = this.heldItem(p, packet), other = this.visiblePlayer(p, packet.index);
        return item && other ? this.personErrand(p, other, () => { if (this.stillHeld(p, item)) this.use("itemOnPlayer", p, item.id, "any", item, other); }) : null;
      }); break;
      case "use_on_interface": this.useOnInterface(p, packet); break;
      case "if_button":
        if (packet.component === RUN_BUTTON) { if (packet.option === 1) p.run = !p.run; }
        else if (usable(p, packet.component)) this.click(p, clickOf(packet));
        break;
      case "drag": if (!p.locked && [packet, packet.on].every((c) => usable(p, c.component))) this.content.drag(p, clickOf(packet), clickOf(packet.on)); break;
      case "close_modal": if (p.locked) p.dialogue.again(packet.groups); else if (packet.groups.some((group) => p.screen.isModal(group))) p.closeModals(); break;
      case "ready": if (!p.isReady) { p.isReady = true; this.content.emit("ready", p); } break;
      case "arrived": if (p.loading && packet.x === p.loading.x && packet.y === p.loading.y && packet.plane === p.loading.plane) p.loading = null; break; // else it is about a place from before
      case "song_end": p.songs.ended(packet.id); break;
      case "film_end": p.filmEnded?.(packet.id); break;
      case "keep_varcs": p.vars.keepClient(packet.values); break;
      case "resume": { // a dialogue's button, or one of a window that goes on with what was chosen there
        const button = nameOf(packet.component);
        if (!p.receiveClick({ component: button, child: childOf(packet.child), item: null, option: 1 })) p.dialogue.receive({ button });
        break;
      }
      case "resume_text": p.dialogue.receive({ text: packet.text }); break;
      case "resume_number": p.dialogue.receive({ number: packet.value }); break;
      case "resume_abort": p.dialogue.abort(); break;
      case "chat": {
        const line = packet.text.replace(/\p{C}/gu, "").trim().slice(0, MAX_CHAT);
        if (line) p.said.push(line);
      }
    }
  }

  /** Stops what the player does for something new; false when a script doesn't let them. */
  private free(p: Player) {
    if (p.locked) return false;
    p.interrupt();
    return true;
  }
  private useOn(p: Player, errandOf: () => Errand | null | undefined) {
    if (!this.free(p)) return;
    const errand = errandOf();
    if (!errand) return; // nothing to do there: it changed since the player saw it, or they follow someone
    p.using = errand;
    if (errand.who) p.face(errand.who);
    p.route = this.routeTo(p, errand);
  }
  private routeTo(p: Player, { target, reached, charge }: Errand) { return charge?.() ?? this.route(p, target.x, target.y, reached); }

  private click(p: Player, click: Click) { if (!p.receiveClick(click) && p.locked !== "everything") this.content.click(p, click); }

  private locErrand(p: Player, at: Omit<Packet<"use_loc">, "type" | "option"> & { option: number | null }, act: (loc: PlacedLoc, option: string) => void): Errand | null {
    const { map } = this.ground, loc = map.find({ ...at, type: at.shape }) ?? this.doors.ajarAt(at);
    const option = loc && at.option !== null ? optionsOf(this.shownLoc(p, loc))[at.option] : "";
    if (!loc || (at.option !== null && !option)) return null;
    const sides = this.ground.config(loc.id)?.closedSides, reach = this.content.reachOf(loc.id);
    return { target: loc, valid: () => this.locs.has(loc) || this.doors.ajar.has(loc), reached: (x, y) => (reach > 1 ? p.plane === loc.plane && within(loc, reach, x, y) : canReach(map, x, y, p.plane, loc, sides)), act: () => act(loc, option ?? "") };
  }

  private useLocNow(p: Player, loc: PlacedLoc, option: string) {
    const ids = [this.shownLoc(p, loc)?.id ?? loc.id, loc.id];
    if (this.content.find("loc", ids, option, p)) { p.turnTo(middleOf(loc)); this.use("loc", p, ids, option, loc); return; }
    if (isClimb(option)) {
      const to = climb(this.ground, p, loc, option);
      if (to === "loading") p.using = { target: p, valid: () => true, reached: () => true, act: () => this.useLocNow(p, loc, option) }; // try again next tick
      else if (to) this.teleport(p, to);
      else p.message(NOTHING);
    } else if (this.doors.isDoor(loc) && /^(open|close)$/i.test(option)) {
      const change = this.doors.use(loc);
      if (change) this.locs.change(change); else p.message("It's locked.");
    } else p.message(NOTHING);
  }

  // --- looking at things: the text comes at once, without walking there or stopping anything

  private examineNpc(p: Player, index: number) {
    const npc = this.visibleNpc(p, index), shown = npc && this.shownNpc(p, npc);
    if (shown) p.message(this.content.lookOf("npc", [shown.id, npc.type], p) ?? this.examines.npcs[shown.id] ?? this.examines.npcs[npc.type] ?? (npc.calledName || shown.config.name));
  }
  private examineLoc(p: Player, at: Packet<"use_loc">) {
    const loc = this.ground.map.find({ ...at, type: at.shape }), shown = loc && this.shownLoc(p, loc);
    const text = shown && (this.content.lookOf("loc", [shown.id, loc.id], p) ?? this.examines.locs[shown.id] ?? this.examines.locs[loc.id] ?? shown.name);
    if (text && distance(p, { ...loc, plane: p.plane }) <= SIGHT) p.message(text);
  }
  private examineItem(p: Player, { id, x, y, plane }: Packet<"use_ground_item">) {
    const item = this.groundItems.find(id, { x, y, plane }, p);
    if (item && distance(p, item) <= VIEW_DISTANCE) p.message(this.examineOf(id, p));
  }
  /** What is said of an item when one looks at it. */
  examineOf(id: number, player: Player) { const item = this.data.item(id); return this.content.lookOf("item", [id], player) ?? (item?.examine || (this.examines.items[id] ?? item?.name ?? "")); }

  /** The loc or NPC that this player sees there: some show another one, depending on the player's variables. */
  private shownLoc(p: Player, { id }: PlacedLoc) {
    const { morph } = this.ground.config(id) ?? {}, shown = morph ? p.vars.shown(morph) : id, config = this.ground.config(shown);
    return config && { ...config, id: shown };
  }
  shownNpc(p: Player, npc: Npc) {
    const { morph } = npc.config ?? {}, id = morph ? p.vars.shown(morph) : npc.type, config = this.data.npc(id);
    // where nobody is for this player, many show an NPC without a model, a name or an option, such as 23780
    return config && (!morph || config.name || config.options.some(Boolean)) ? { id, config } : undefined;
  }

  private visiblePlayer(p: Player, index: number) {
    const other = this.players.get(index);
    return other && this.view(p).sees(other) ? other : undefined;
  }
  private usePlayer(p: Player, { index, option }: Packet<"use_player">) {
    const other = this.visiblePlayer(p, index), name = PLAYER_OPTIONS[option];
    if (name === "Examine") { if (other) p.message(`${other.name} (level: ${other.skills.combatLevel})`); return; }
    this.useOn(p, () => {
      if (!other || !name) return null;
      if (name !== "Follow") return this.personErrand(p, other, () => this.use("player", p, other.index, name, other));
      p.following = other; p.face(other);
      return null;
    });
  }
  private personErrand(p: Player, other: Player, act: () => void): Errand {
    const reached = (x: number, y: number) => beside(this.ground.map, x, y, other);
    // the live game does it in the tick of the last step [C]
    return { target: other, who: other, valid: () => this.canFollow(p, other), gone: goneFrom(other), reached, act, charge: () => this.route(p, other.x, other.y, reached) };
  }

  private visibleNpc(p: Player, index: number) {
    const npc = this.npcs.get(index);
    return npc && this.view(p).sees(npc) && npc.lifePoints > 0 ? npc : undefined;
  }
  private npcErrand(p: Player, npc: Npc, act: () => void, way?: Pick<Errand, "reached" | "charge">): Errand {
    const place = this.content.placeBefore(npc.type), heard = this.content.heardFrom(npc.type);
    if (heard) way ??= { reached: (x, y) => apart({ x, y, plane: p.plane }, npc) <= heard };
    way ??= { reached: place ? (x, y) => x === place.x && y === place.y : this.canDealWith(p, npc) };
    return { target: npc, who: npc, valid: () => !npc.hidden && npc.lifePoints > 0 && npc.plane === p.plane, act, ...way };
  }
  /** Next to an NPC; or, with one that stands where nobody gets to, such as a banker, across the counter. UNRESOLVED: how far that is in the live game; none here needs more. */
  private canDealWith(p: Player, npc: Npc) {
    const { map } = this.ground, near = (x: number, y: number) => beside(map, x, y, npc);
    let found = npc.wanders;
    if (!found) this.route(p, npc.x, npc.y, (x, y) => (found = near(x, y)));
    if (found) return near;
    return (x: number, y: number) => apart({ x, y, plane: p.plane }, npc) <= COUNTER && canSee(map, { x, y, plane: p.plane }, npc);
  }
  /** Another click on who one fights changes nothing: a fight that began anew with each would never come to a blow. */
  private attacksAlready(p: Player, { index, option }: Packet<"use_npc">) {
    return p.enemy?.who.index === index && isAttack(this.shownNpc(p, p.enemy)?.config.options[option]);
  }
  private useNpc(p: Player, { index, option }: Packet<"use_npc">) {
    const npc = this.visibleNpc(p, index), shown = npc && this.shownNpc(p, npc), name = shown?.config.options[option];
    if (!npc || !name || npc.disabled & (1 << option)) return null;
    return this.npcErrand(p, npc, () => this.use("npc", p, [shown.id, npc.type], name, npc), isAttack(name) ? { reached: (x, y) => this.combat.inReach(p, npc, x, y), charge: () => this.combat.wayTo(p, npc) } : undefined);
  }

  private useGroundItem(p: Player, { id, x, y, plane, option }: Packet<"use_ground_item">): Errand | null {
    const item = this.groundItems.find(id, { x, y, plane }, p), name = this.data.item(id)?.groundActions[option];
    if (!item) p.message(TAKEN);
    if (!item || !name || plane !== p.plane) return null;
    const { map } = this.ground, onTop = map.canStand(x, y, plane); // otherwise it lies on a table
    const reached = (px: number, py: number) => (onTop ? px === x && py === y : Math.abs(px - x) + Math.abs(py - y) <= 1);
    return { target: item, valid: () => this.groundItems.all.includes(item), gone: TAKEN, reached, act: () => this.use("groundItem", p, id, name, item as GroundItem) };
  }

  private useOnInterface(p: Player, packet: Packet<"use_on_interface">) {
    const item = this.heldItem(p, packet), on = this.heldItem(p, packet.on);
    if (!item || !on || item.slot === on.slot || p.locked) return;
    const found = this.content.findPair(item.id, on.id, p);
    if (!found) { p.message(NOTHING); return; }
    p.start(() => {
      const used = this.stillHeld(p, item), other = this.stillHeld(p, on);
      if (used && other) return found.swapped ? found.run(p, other, used) : found.run(p, used, other);
    });
  }

  /** The backpack item a client says it clicked, if it is really there. */
  private heldItem(p: Player, at: { component: number; child: number; item: number }): HeldItem | null {
    const item = nameOf(at.component) === "1473:5" ? p.backpack.slots[at.child] : null;
    return item && item.id === at.item && usable(p, at.component) ? { ...item, slot: at.child } : null;
  }
  /** What is left of it in its slot: part of it may be gone. */
  private stillHeld(p: Player, { id, slot }: HeldItem): HeldItem | null {
    const now = p.backpack.slots[slot];
    return now?.id === id ? { ...now, slot } : null;
  }
  private stillLying(p: Player, item: GroundItem) {
    if (this.groundItems.all.includes(item)) return item;
    p.message(TAKEN);
    return null;
  }

  // --- coming and going

  private add(name: string, session: Session) {
    const same = this.online.find((p) => p.account.toLowerCase() === name.toLowerCase());
    if (same) { this.remove(same); same.session.replaced(); }
    const index = this.freeIndex();
    if (index === undefined) { session.refuse("The world is full."); return; }
    const p = new Player(this, this.data, index, name, session, this.spawn);
    this.content.emit("defaults", p);
    try {
      const saved = this.unsaved.get(name.toLowerCase()) ?? this.saves?.load(name);
      if (saved) p.restore(saved); else this.content.emit("newPlayer", p);
    } catch (e) {
      console.error(`[server] can't load a player:`, e);
      session.refuse("Your character could not be loaded.");
      return;
    }
    this.players.set(index, p);
    this.views.set(p, new View(p));
    p.send({ type: "welcome", protocol: PROTOCOL_VERSION, index, tickMs: TICK_MS });
    p.vars.sendAll();
    p.send({ type: "place", x: p.x, y: p.y, plane: p.plane });
    p.send(this.locs.packet);
    this.content.emit("enter", p);
    if (p.lifePoints <= 0) this.combat.wake(p);
  }

  private remove(p: Player) {
    safely(() => p.interrupt());
    safely(() => { if (p.lifePoints <= 0) { this.combat.wake(p); p.interrupt(); } });
    safely(() => this.content.emit("leave", p));
    safely(() => this.save(p));
    for (const n of this.npcs.all) if (n.owner === p) this.npcs.remove(n);
    if (p.instance) this.instances.close(p.instance);
    this.players.delete(p.index);
    this.views.delete(p);
  }

  private freeIndex() {
    for (let i = 1; i <= MAX_PLAYERS; i++) if (!this.players.has(i)) return i;
    return undefined;
  }
}

/** A mistake in one piece of content, or a file that can't be written, must not stop the world for everyone. */
function safely(act: () => void) { try { act(); } catch (e) { console.error("[server] content failed:", e); } }

/** What nobody can click on while they trade: their backpack's own window, which the trade has beside it, and what they wear, or that could fill the room for what they offered. */
const CLOSED_IN_TRADE = [PANELS.backpack, PANELS.worn].map(({ open }) => open[0][1]);
/** Whether an interface is there for a player to use. */
const usable = (p: Player, component: number) => p.screen.isOpen(groupOf(component)) && !(p.trade && CLOSED_IN_TRADE.includes(groupOf(component)));

/** What is known of a monster; its life points as content has them, if it says anything of them. */
const factsOf = (wiki: MonsterFacts | undefined, { lifePoints, aggressive }: Fighter = {}): MonsterFacts | undefined => (lifePoints === undefined ? wiki : { aggressive, ...wiki, lp: lifePoints });

type Tail<T extends unknown[]> = T extends [unknown, ...infer Rest] ? Rest : never;

const clickOf = (c: { component: number; child: number; item: number; option?: number }): Click =>
  ({ component: nameOf(c.component), child: childOf(c.child), item: c.item < 0 ? null : c.item, option: c.option ?? 0 });

const goneFrom = ({ name }: Player) => `You can't see ${name} any more.`;
const isAttack = (option: string | undefined) => option?.toLowerCase() === "attack";
const middleOf = ({ x, y, rotation, sizeX, sizeY }: PlacedLoc) => {
  const [w, h] = rotation & 1 ? [sizeY, sizeX] : [sizeX, sizeY];
  return { x: x + (w - 1) / 2, y: y + (h - 1) / 2 };
};
