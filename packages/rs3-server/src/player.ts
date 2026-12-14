import { defaultLook } from "../../rs3-formats/src/playerDesign.ts";
import { WearSlot, type PlayerLook } from "../../rs3-formats/src/playerLook.ts";
import { MessageKind, RUN, type ServerPacket, type GamePacket } from "../../rs3-protocol/src/index.ts";
import { Actor, distance, type Tile } from "./actor.ts";
import { component, groupOf, type Click, type ComponentName } from "./components.ts";
import { Container, type Item } from "./container.ts";
import { Dialogue, type Mood } from "./dialogue.ts";
import type { Errand } from "./errand.ts";
import type { GameData } from "./gameData.ts";
import { baseLifePoints, basePrayerPoints, LEVEL_RECOVERY_TICKS } from "../../rs3-mechanics/src/life.ts";
import { Focus } from "./combat/focus.ts";
import { Effects, modified, type SavedEffect } from "./effects.ts";
import { NEW_PLAYER } from "./interface.ts";
import type { Instance } from "./instances.ts";
import { MapFlag } from "./mapFlag.ts";
import { Npc } from "./npc.ts";
import { Screen } from "./screen.ts";
import { Scripts } from "./script.ts";
import { Skills, type SavedSkills } from "./skills.ts";
import { Songs } from "./songs.ts";
import { Vars } from "./vars.ts";
import type { Session, World } from "./world.ts";
import type { Trade } from "./content/trade.ts";

const BACKPACK = { id: 93, size: 28 }, WORN = { id: 94, size: 19 }, BANK = { id: 95, size: 800 }, COIN_POUCH = { id: 623, size: 1 }, METAL_BANK = { id: 858, size: 60 }, OFFER = { id: 90, size: 28 }, HELD = { id: 676, size: 47 }, OVERFLOW = { id: 930, size: 50 };
/** Varps: life points now and at most, and what the action bar shows of them. */
const LIFE_POINTS = 13537, MAX_LIFE_POINTS = 13538;
/** Varbits: prayer points in tenths, and the prayer level they belong to; each level is worth 10 points. */
const PRAYER_POINTS = 16736, PRAYER_LEVEL = 16738;

/** How a player looks without clothes from items: an identity kit for each of the 16 wear slots, -1 for none. */
export interface Look { female: boolean; kits: number[]; /** palette indices of hair, body, legs, feet and skin */ colours: number[] }

export const lookOf = ({ female, slots, colours: c }: PlayerLook): Look =>
  ({ female, kits: slots.map((s) => (s && "kit" in s ? s.kit : -1)), colours: [c.hair, c.body, c.legs, c.feet, c.skin] });

/** An NPC as someone to talk to. */
export interface Speaker { npc: Npc | number; say(text: string, mood?: Mood): Promise<void>; /** a page that can't be clicked away for some ticks, or at all (`goesOn`): see `Dialogue.held` */ held(text: string, mood: Mood, ticks: number, how?: { goesOn?: boolean }): Promise<void> }

/** What is kept of a player between visits. */
export interface SavedPlayer {
  account: string; name: string; x: number; y: number; plane: number; look: Look; lifePoints: number;
  varps: Record<number, number>; /** client variables */ varcs: Record<number, number>; /** `counters`; saves from before there were any have none */ counters?: Record<string, number>; skills: SavedSkills; effects: readonly SavedEffect[]; containers: Record<number, (Item | null)[]>;
}

export class Player extends Actor {
  readonly index: number;
  /** who entered, which the game keeps them under; `name` is what they called their character */
  readonly account: string;
  name: string;
  readonly session: Session;
  readonly world: World;
  readonly who: { npc: false; index: number };
  readonly vars: Vars;
  readonly screen: Screen;
  readonly skills: Skills;
  readonly effects = new Effects();
  readonly songs = new Songs(this);
  /** numbers that the game's own variables have no place for, by a name content gives them, e.g. how far a spool is used up */
  readonly counters = new Map<string, number>();
  readonly scripts: Scripts;
  readonly dialogue: Dialogue;
  readonly backpack: Container;
  readonly worn: Container;
  readonly bank: Container;
  readonly coinPouch: Container;
  /** ores and bars, for furnaces and anvils */
  readonly metalBank: Container;
  /** what they offer in a trade. It is saved, and goes back to them if the server stopped in the middle (content/trade) */
  readonly offer: Container;
  trade: Trade | null = null;
  /** what Death keeps for them since they last died, and what he still had then. Only his window shows them, so they are not sent as they change (content/death) */
  readonly held: Container;
  readonly overflow: Container;
  look = lookOf(defaultLook());
  lifePoints: number;
  private readonly enteredAt: number;

  /** received since the last tick */
  readonly inbox: GamePacket[] = [];
  /** said since the last tick */
  readonly said: string[] = [];
  /** what to do at the end of the route */
  using: Errand | null = null;
  /** shows them where they walk to */
  readonly flag = new MapFlag();
  /** who this player walks after */
  following: Player | null = null;
  /** where they were before their last step: who follows them goes there */
  behind: Tile;
  override enemy: Npc | null = null;
  /** who the target's window shows: for as long as the fight lasts, also when they have walked off */
  target: Npc | null = null;
  /** where they have been for a while, and since when: monsters there lose interest (combat/aggression.ts) */
  settled: Tile & { since: number };
  readonly focus = new Focus();
  /** the first tick of the next go of work that is done over and over (repeat.ts), also when they start anew */
  worksAt = 0;
  /** when they stand up again, if they are dead; 0 for the living */
  wakesAt = 0;
  /** does the same thing over and over (repeat.ts): a blow ends that, if they fight back */
  working = false;
  /** from when they can eat again */
  eatsAt = 0;
  /** part of a tenth of a prayer point that is used but not taken yet */
  prayerOwed = 0;
  /** can't walk or use anything in the world; with "everything", as in a cutscene, buttons don't work either */
  locked: false | "world" | "everything" = false;
  /** the route goes through a door that is open only for them, so it is not checked against the map */
  passing = false;
  /** the tile they were put on last, until their client shows the world there; null from then on */
  loading: Tile | null = null;
  /** their client has said that its screen stands, which it does once */
  isReady = false;
  /** nobody sees how they look, as while they arrive by a lodestone */
  private unseen = false;
  /** in a place of their own: they see no other players, nor do those see them */
  alone = false;
  /** the copy of the map they are in, if they are */
  instance: Instance | null = null;
  /** NPC types this player does not see */
  readonly hiddenNpcs = new Set<number>();
  private readonly talkingTo = new Set<Npc>();
  /** Hears which film of pictures the client has played to its end, while one plays. */
  filmEnded: ((id: number) => void) | null = null;
  /** the components a script waits for a click on, and the click */
  private clickable: { on: ComponentName[]; got?: Click } | null = null;

  constructor(world: World, data: GameData, index: number, name: string, session: Session, at: Tile) {
    super();
    Object.assign(this, { x: at.x, y: at.y, plane: at.plane });
    this.behind = { x: at.x, y: at.y, plane: at.plane };
    this.world = world; this.index = index; this.account = this.name = name; this.session = session;
    this.enteredAt = world.now;
    this.settled = { ...this.behind, since: world.now };
    this.who = { npc: false, index };
    const send = (packet: ServerPacket) => this.send(packet);
    this.vars = new Vars(data, send);
    this.screen = new Screen(send);
    this.skills = new Skills(send, (skill, level, gained) => world.levelUp(this, skill, level, gained));
    this.scripts = new Scripts(() => this.settle());
    this.dialogue = new Dialogue(this, data);
    this.backpack = new Container(BACKPACK.id, BACKPACK.size, data, send);
    this.worn = new Container(WORN.id, WORN.size, data, send);
    this.bank = new Container(BANK.id, BANK.size, data, send, true);
    this.coinPouch = new Container(COIN_POUCH.id, COIN_POUCH.size, data, send, true);
    this.metalBank = new Container(METAL_BANK.id, METAL_BANK.size, data, send, true);
    this.offer = new Container(OFFER.id, OFFER.size, data, (packet) => {
      send(packet);
      if (packet.type === "items") this.trade?.other(this).send({ ...packet, other: true });
    });
    this.held = new Container(HELD.id, HELD.size, data, () => {});
    this.overflow = new Container(OVERFLOW.id, OVERFLOW.size, data, () => {});
    this.vars.setAll({ ...NEW_PLAYER, [RUN]: 0 });
    this.lifePoints = this.maxLifePoints;
  }

  protected get now() { return this.world.now; }
  send(packet: ServerPacket) { this.session.send(packet); }
  protected show(packet: ServerPacket, to: (player: Actor) => boolean = () => true) {
    for (const p of this.world.online) if ((p === this || p.sees(this)) && to(p)) p.send(packet);
  }
  sees(other: Actor) { return this.world.view(this).sees(other); }

  get run() { return this.vars.get(RUN) === 1; }
  set run(run: boolean) { this.vars.set(RUN, Number(run)); }
  get maxLifePoints() { return modified(this, baseLifePoints(this.skills.base("constitution")), "most life points"); }
  get weapon(): number | undefined { return this.worn.slots[WearSlot.Weapon]?.id; }

  /** Sets life points, between 0 and the most this player can have. Nothing but waking gives the dead any, e.g. not the level that their last arrow brings. */
  setLifePoints(amount: number) {
    this.lifePoints = this.wakesAt ? 0 : Math.min(this.maxLifePoints, Math.max(0, amount));
    this.vars.setAll({ [LIFE_POINTS]: this.lifePoints, [MAX_LIFE_POINTS]: this.maxLifePoints });
  }

  /** In tenths of a point. */
  get prayerPoints() { return this.vars.bit(PRAYER_POINTS); }
  set prayerPoints(tenths: number) { this.vars.setBit(PRAYER_POINTS, Math.min(this.maxPrayerPoints, Math.max(0, tenths))); this.vars.setBit(PRAYER_LEVEL, this.skills.level("prayer")); }
  get maxPrayerPoints() { return basePrayerPoints(this.skills.level("prayer")) * 10; }
  /** Fills up the prayer points, as an altar does. */
  restorePrayer() { this.prayerPoints = this.maxPrayerPoints; }

  /** ticks since they entered: what comes back by itself counts from then */
  get ticksHere() { return this.world.now - this.enteredAt; }
  /** The world calls this every tick. The minute after which boosts and drains wear off counts from when the player entered. */
  passTime() {
    this.songs.tick();
    if (this.effects.tick()) this.setLifePoints(this.lifePoints); // it may have raised the most they can have
    if (this.ticksHere % LEVEL_RECOVERY_TICKS === 0 && this.ticksHere) this.skills.settle();
  }

  // --- scripts: see docs/CONTENT.md

  /** Starts a script for this player, in place of the one that runs. */
  start(script: () => unknown) { this.scripts.start(script); }
  /** Waits a number of game ticks (0.6 seconds each). */
  delay(ticks: number) {
    const until = this.world.now + ticks;
    return this.until(() => this.world.now >= until);
  }
  /** Waits until something is so; asked once every tick. */
  async until(so: () => boolean) {
    this.dialogue.goOn();
    await this.scripts.wait(() => so() || undefined);
  }
  /** Waits for a click on one of these components. The script ends when none of them is open any more, e.g. because another window took their place. */
  async click(...on: ComponentName[]): Promise<Click> {
    this.dialogue.close();
    const clickable: { on: ComponentName[]; got?: Click } = this.clickable = { on }, isThere = () => on.some((c) => this.screen.isOpen(groupOf(component(c))));
    try { return await this.scripts.wait(() => clickable.got ?? (isThere() ? undefined : void this.scripts.cancel())); } finally { if (this.clickable === clickable) this.clickable = null; }
  }
  /** Runs part of a script during which the player can't walk or click on anything, except what it waits for. */
  uninterrupted<T>(part: () => Promise<T>): Promise<T> {
    this.locked = "everything";
    return this.tidyAfter(part, () => { this.locked = false; });
  }
  /** Runs part of a script and then cleans up, at once when the player does something else: before that begins. */
  tidyAfter<T>(part: () => Promise<T>, undo: () => void) { return this.scripts.tidyAfter(part, undo); }
  /** Walks somewhere, or as near as it gets, and waits until there. */
  async walkTo(x: number, y: number) {
    this.route = this.world.route(this, x, y);
    await this.until(() => this.route.length === 0);
  }
  /** Stops what the player is doing: the script, the fight, the walk, and what is open in the middle of the screen. */
  interrupt() {
    this.closeModals();
    this.stand();
    this.face(null);
  }
  /** Stops the fight, the walk and what was to be done at the end of it: who works does nothing else. */
  stand() {
    if (this.enemy) this.world.combat.stop(this);
    else if (this.using || this.following) this.face(null);
    this.using = this.following = null;
    this.route = [];
    this.flag.drop();
  }
  /** Closes what is open in the middle of the screen, and ends the script that may wait for it. */
  closeModals() {
    this.scripts.cancel();
    this.screen.closeModals();
  }
  /** Hands a click on the interface to the script if it waits for one there; returns whether it did. */
  receiveClick(click: Click) {
    if (!this.clickable?.on.includes(click.component)) return false;
    this.clickable.got ??= click;
    return true;
  }

  // --- dialogues

  /** Turns to an NPC, which turns back, and gives it a voice. Give an id to let someone talk who isn't there. */
  talkTo(npc: Npc | number): Speaker {
    if (npc instanceof Npc) {
      this.turnTo(npc);
      npc.listenTo(this);
      this.talkingTo.add(npc);
    }
    return { npc, say: (text, mood = "calm") => this.dialogue.npcSays(npc, text, mood), held: (text, mood, ticks, how) => this.dialogue.held(npc, text, mood, ticks, how) };
  }
  say(text: string, mood: Mood = "calm") { return this.dialogue.playerSays(text, mood); }
  /** Lets the player choose and gives the index of the answer, from 0. */
  choice(answers: readonly string[], title = "Select an Option") { return this.dialogue.choice(answers, title); }
  messageBox(text: string) { return this.dialogue.message(text); }
  /** A box with a picture of an item, or of two. */
  objectBox(items: number | [number, number], text: string) { return this.dialogue.shows([items].flat(), text); }
  askNumber(question: string) { return this.dialogue.askNumber(question); }
  askText(question: string) { return this.dialogue.askText(question); }
  /** A line in the chat window; `name` is who it is from, for the kinds that come from someone. */
  message(text: string, kind: number = MessageKind.Game, name = "") { this.send({ type: "message", kind, name, text }); }

  // --- what only this player sees and hears

  /** A sound effect; `at` a place it comes from that far around. `delay` in 20 ms; `rate` is how fast, and so how high, with 256 as it was made. */
  sound(id: number, o: { volume?: number; delay?: number; loops?: number; rate?: number; at?: Tile & { range: number } } = {}) {
    this.send({ type: "sound", id, volume: o.volume ?? 255, loops: o.loops ?? 1, delay: o.delay ?? 0, rate: o.rate ?? 256, at: o.at ? [{ x: o.at.x, y: o.at.y, plane: o.at.plane, range: o.at.range }] : [] });
  }
  /** Plays a piece of music over and over until the player comes to the next place with songs of its own, or another one is sent. */
  music(id: number, volume?: number) { this.songs.play(id, volume); }
  /** The same for as long as `here` is so: once it no longer is, however they left, the songs of where they are by then go on, or the one from before. */
  musicHere(id: number, here: () => boolean, volume?: number) { this.songs.playHere(id, here, volume); }
  jingle(id: number, volume = 160) { this.send({ type: "music", id, volume, jingle: true }); }
  /** An arrow at an NPC or a tile, one per slot; null takes it away. */
  hint(slot: number, at: Npc | Tile | null, o: { height?: number; graphic?: number; sprite?: number } = {}) {
    const npc = at instanceof Npc ? [at.who.index] : [], tile = at && !(at instanceof Npc) ? [{ x: at.x, y: at.y, plane: at.plane }] : [];
    this.send({ type: "hint", slot, npc, tile, height: at ? o.height ?? 60 : 0, sprite: o.sprite ?? 0, graphic: at ? o.graphic ?? -1 : -1 });
  }
  /** A path on the ground with a model per tile between these points; null takes it away. */
  trail(slot: number, path: { model: number; points: { x: number; y: number }[] } | null) {
    this.send({ type: "trail", slot, model: path?.model ?? -1, plane: this.plane, points: path?.points ?? [] });
  }
  /** Turns the camera (1/16384 turns); without arguments the player gets it back. */
  camera(to?: { pitch: number; yaw: number }) { this.send({ type: "camera", reset: !to, pitch: to?.pitch ?? 0, yaw: to?.yaw ?? 0 }); }
  /** Gives the camera back after a film: it glides there instead of jumping. */
  cameraReturns() { this.send({ type: "camera_return" }); }
  minimap(state: "shown" | "locked" | "hidden") { this.send({ type: "minimap", state: ["shown", "locked", "hidden"].indexOf(state) }); }
  /** A spot animation on a tile. */
  graphicAt(id: number, at: Tile, o: { height?: number; delay?: number } = {}) { this.send({ type: "map_graphic", id, x: at.x, y: at.y, plane: at.plane, height: o.height ?? 0, delay: o.delay ?? 0 }); }

  hideNpcs(...types: number[]) { for (const t of types) this.hiddenNpcs.add(t); }

  /** Gives an item, or puts it at the player's feet when the backpack is full. */
  give(id: number, amount = 1) {
    const left = amount - this.backpack.add(id, amount);
    if (left) this.world.groundItems.drop({ id, amount: left }, this, this);
  }

  /** Tells everyone who sees this player how they look now. */
  showLook() { this.show(this.lookPacket); }
  hide(unseen: boolean) { if (this.unseen !== unseen) { this.unseen = unseen; this.showLook(); } }
  get lookPacket(): ServerPacket {
    const { unseen } = this, kits = unseen ? this.look.kits.map(() => -1) : this.look.kits, worn = kits.map((_, slot) => (unseen ? -1 : this.worn.slots[slot]?.id ?? -1));
    return { type: "look", index: this.index, name: this.name, combatLevel: this.skills.combatLevel, female: this.look.female, kits, colours: this.look.colours, worn };
  }

  near(other: Tile, tiles: number) { return distance(this, other) <= tiles; }

  private get containers() { return [this.backpack, this.worn, this.bank, this.coinPouch, this.metalBank, this.offer, this.held, this.overflow]; }
  get saved(): SavedPlayer {
    const { account, name, look, lifePoints } = this, { x, y, plane } = this.instance?.exit ?? this; // a copy is gone with them
    return {
      account, name, x, y, plane, look, lifePoints, varps: this.vars.saved, varcs: this.vars.savedClient, counters: Object.fromEntries(this.counters), skills: this.skills.saved, effects: this.effects.all,
      containers: Object.fromEntries(this.containers.map((c) => [c.id, c.saved])),
    };
  }
  restore(saved: SavedPlayer) {
    Object.assign(this, { name: saved.name, x: saved.x, y: saved.y, plane: saved.plane, look: saved.look });
    this.vars.setAll(saved.varps);
    this.vars.keepClient(Object.entries(saved.varcs).map(([id, value]) => ({ id: Number(id), value })));
    for (const [name, value] of Object.entries(saved.counters ?? {})) this.counters.set(name, value);
    this.skills.load(saved.skills);
    this.effects.load(saved.effects);
    for (const c of this.containers) c.restore(saved.containers[c.id] ?? []);
    this.lifePoints = saved.lifePoints;
  }

  /** The script is over: its dialogue closes and the NPCs go their own way. */
  private settle() {
    this.dialogue.close();
    for (const npc of this.talkingTo) npc.leaveAlone(this);
    this.talkingTo.clear();
  }
}
