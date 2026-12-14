import { Reader, Writer, WireError, argument, bool, list, record, string, u16, u32, u8, i32, i64, type FieldType } from "./wire.ts";

/**
 * Every packet of the game, defined once for both sides (docs/ROADMAP.md "Protocol").
 * One WebSocket message is one packet: a byte of packet id, then the fields in the order written here.
 * Raise PROTOCOL_VERSION whenever an existing packet changes.
 */
export const PROTOCOL_VERSION = 11;

type Fields = Record<string, FieldType<any>>;
type Definitions = Record<string, { id: number; fields: Fields }>;
type Values<F extends Fields> = { [K in keyof F]: F[K] extends FieldType<infer T> ? T : never };
/** Union of `{ type, ...fields }` over a set of packet definitions. */
type PacketOf<D extends Definitions> = { [K in keyof D]: { type: K } & Values<D[K]["fields"]> }[keyof D];

/**
 * A loc (object) on the map. `level` is the level the map file has it on, which on a bridge is one above the plane
 * people walk on. `shape` says how it stands there, e.g. 0 for a straight wall (docs/formats/locs.md).
 */
const LOC = { id: u32, x: u16, y: u16, level: u8, shape: u8 };

/** A player or NPC, by its index. */
const WHO = { npc: bool, index: u16 };
const POINT = { x: u32, y: u32, height: i32 };
const TILE = { x: u16, y: u16, plane: u8 };
/**
 * A component of the interface: group << 16 | component. `child` is the number of one a script made in it, which for
 * an item container is its slot (NO_CHILD when the component itself is meant); `item` the item shown there, or -1.
 */
const ON_INTERFACE = { component: u32, child: u16, item: i32 };

/** What one can walk to; the numbers are those of the live game's map flag [M]. */
export const WalkTargetKind = { Tile: 0, Loc: 1, Item: 2, Npc: 3, Player: 4 } as const;
/** What a click was on: `id` is that of the loc or item, or the index of the NPC or player, who may walk on, so that they have no `x` and `y`. */
const WALK_TARGET = { kind: u8, id: u32, x: u16, y: u16 };

const CLIENT_PACKETS = {
  /**
   * First packet: `cache` is the OpenRS2 id of the cache the client draws from. `protocol` must stay the first field.
   * `token` is what `login_kept` gave earlier, or empty. `withPassword` says that a `login` is to follow, so that the
   * token does not count either and no new name enters; without it a name that has no password enters by itself on the computer the server runs on.
   */
  hello: { id: 1, fields: { protocol: u16, cache: u32, name: string, token: string, withPassword: bool } },
  /** Answer to `login_needed`, as often as it takes. `isNew` makes a character of that name; `remember` asks for `login_kept`. */
  login: { id: 19, fields: { password: string, isNew: bool, remember: bool } },
  /** Makes the token this connection came with, or was given, worthless. */
  forget_login: { id: 21, fields: {} },
  /** Walk to a tile on your plane, or as near to it as you can get. */
  walk: { id: 2, fields: { x: u16, y: u16 } },
  /** A button of the game's interface; `option` is the menu option from 1. For a drop-down list `item` is the entry that was picked. */
  if_button: { id: 3, fields: { ...ON_INTERFACE, option: u8 } },
  /** Walk to a loc and pick one of its five menu options (0 to 4), e.g. "Open" on a door; EXAMINE needs no walking. */
  use_loc: { id: 4, fields: { ...LOC, option: u8 } },
  /** Say something to the players around you. */
  chat: { id: 5, fields: { text: string } },
  /** Walk to an NPC and pick one of its menu options (0 to 4), e.g. "Talk to", or EXAMINE. */
  use_npc: { id: 6, fields: { index: u16, option: u8 } },
  /** Something of the interface (an item, a spell) used on another part of it, on a loc or on an NPC. */
  use_on_interface: { id: 7, fields: { ...ON_INTERFACE, on: record(ON_INTERFACE) } },
  use_on_loc: { id: 8, fields: { ...ON_INTERFACE, on: record(LOC) } },
  use_on_npc: { id: 9, fields: { ...ON_INTERFACE, index: u16 } },
  /** Walk to an item on the ground and pick one of its menu options (0 to 4), e.g. "Take", or EXAMINE. */
  use_ground_item: { id: 10, fields: { id: u32, ...TILE, option: u8 } },
  /** A dialogue waiting for a click goes on: which of its buttons, e.g. "Click here to continue" or an answer. */
  resume: { id: 11, fields: { component: u32, child: u16 } },
  /** The answer to a question for a text or a number. */
  resume_text: { id: 12, fields: { text: string } },
  resume_number: { id: 13, fields: { value: i32 } },
  /** Or none: the player closed the box they were to type in. */
  resume_abort: { id: 22, fields: {} },
  /** A component was dragged onto another one, e.g. an item to another slot. */
  drag: { id: 14, fields: { ...ON_INTERFACE, on: record(ON_INTERFACE) } },
  /** The player closed the modal panels (a cross, or Esc): the interfaces that went. Others may be open on the server by the time it hears. */
  close_modal: { id: 15, fields: { groups: list(u16) } },
  /** Once: the interface stands, with its windows in place. What comes before this may be shown many seconds late, while data loads. */
  ready: { id: 16, fields: {} },
  /** The world around where `place` put the player is there and seen: the tile says which `place` is meant. */
  arrived: { id: 23, fields: TILE },
  /** A song has played to its end, and nothing plays until the next `music`. Not for jingles, nor for one that could not be played. */
  song_end: { id: 24, fields: { id: u32 } },
  /** The film of `film_play` is over: it has played to its end, the player skipped it where they may, or it can't be shown here. Whether that is true only the server's own clock tells. */
  film_end: { id: 25, fields: { id: u16 } },
  /** Client variables that scripts changed and that the server keeps for the next visit, e.g. which windows are open. */
  keep_varcs: { id: 20, fields: { values: list(record({ id: u16, value: i32 })) } },
  /** Pick an option of another player (0 to 7), as `player_ops` gave them, e.g. "Follow". */
  use_player: { id: 17, fields: { index: u16, option: u8 } },
  use_on_player: { id: 18, fields: { ...ON_INTERFACE, index: u16 } },
} satisfies Definitions;

const SERVER_PACKETS = {
  /** Answer to `hello`: you are in the world. `protocol` must stay the first field. */
  welcome: { id: 1, fields: { protocol: u16, index: u16, tickMs: u16 } },
  /**
   * Instead of `welcome`: a `login` has to follow, on this connection. `reason` is a LoginReason, `message` what to tell
   * the player (empty for the first question), `seconds` how long to wait first.
   */
  login_needed: { id: 35, fields: { reason: u8, seconds: u16, message: string } },
  /** Before `welcome`: next time this token enters without a password, with the name spelled as here. */
  login_kept: { id: 36, fields: { account: string, token: string } },
  /** Every ALIVE_MS, as a page can't see the pings of the WebSocket: without it the connection is dead. */
  alive: { id: 37, fields: {} },
  /** Your position, set outright: on entering the world and after a teleport. */
  place: { id: 2, fields: { x: u16, y: u16, plane: u8 } },
  /** Who moved this tick: one step when walking, two when running, each an index into DIRECTIONS. */
  players: { id: 3, fields: { moved: list(record({ index: u16, steps: list(u8) })) } },
  /**
   * Locs that differ from the map files, e.g. an opened door: first `removed` go, then `added` come.
   * `reset` first puts everything back as in the map files.
   */
  locs: { id: 4, fields: { reset: bool, removed: list(record(LOC)), added: list(record({ ...LOC, rotation: u8 })) } },
  /** A line for this player's chat window. `kind` is a MessageKind, `name` who it is from, for the kinds that come from someone. */
  message: { id: 5, fields: { kind: u8, name: string, text: string } },
  /** Player variables that changed; the interface's scripts read them. They start at 0. */
  varps: { id: 6, fields: { values: list(record({ id: u16, value: i32 })) } },
  /** Player variables of 64 bits; these start at -1. */
  long_varps: { id: 59, fields: { values: list(record({ id: u16, value: i64 })) } },
  /** A player said something nearby. Two can have the same name, so `index` says whose head the words go above. */
  chat: { id: 7, fields: { index: u16, name: string, text: string } },

  // --- players and NPCs

  /**
   * NPCs around the player: those that left, came and moved this tick. One that comes and is there already was put
   * somewhere else, and is otherwise as it was. `angle` is where a new one looks, in 1/16384
   * turns, 0 being south and 4096 west. Steps are as for `players`; `pace` 0 is crawling, 1 walking, 2 running.
   */
  npcs: { id: 8, fields: { removed: list(u16), added: list(record({ index: u16, id: u32, ...TILE, angle: u16 })), moved: list(record({ index: u16, pace: u8, steps: list(u8) })) } },
  /**
   * How a player looks, sent when someone appears and after each change. `kits` and `worn` hold an identity kit and an
   * item for each of the 16 wear slots, -1 for none (an item covers the kit); `colours` are the palette indices of
   * hair, body, legs, feet and skin (rs3-formats playerLook.ts).
   */
  look: { id: 9, fields: { index: u16, name: string, combatLevel: u16, female: bool, kits: list(i32), colours: list(u8), worn: list(i32) } },
  /** An NPC becomes another type (-1: itself again). */
  npc_type: { id: 10, fields: { index: u16, id: i32 } },
  /** Someone stands and walks with another set of animations (-1: their own), as players do in a fight. */
  stance: { id: 11, fields: { who: record(WHO), stance: i32 } },
  /** Plays an animation, -1 stops it. `delay` in 20 ms cycles, as everywhere below. */
  animate: { id: 12, fields: { who: record(WHO), animation: i32, delay: u8 } },
  /** Keeps looking at someone (an empty list stops that), turns to a tile, or turns to an angle (as in `npcs`). */
  face: { id: 13, fields: { who: record(WHO), to: list(record(WHO)) } },
  face_tile: { id: 14, fields: { who: record(WHO), x: u16, y: u16 } },
  face_angle: { id: 15, fields: { who: record(WHO), angle: u16 } },
  /** Words above someone's head that are not in the chat. */
  say: { id: 16, fields: { who: record(WHO), text: string } },
  /** A spot animation on someone, -1 ends it. `slot`: several can play at once. `rotation` in 1/8 turns. */
  graphic: { id: 17, fields: { who: record(WHO), slot: u8, id: i32, delay: u16, height: u16, rotation: u8 } },
  /** A number on a splat; `mark` is the hit mark's type. */
  hit: { id: 18, fields: { who: record(WHO), mark: u16, amount: u32, delay: u16 } },
  /** A bar above someone goes from one fill to another (0 to 255), or disappears. */
  bar: { id: 19, fields: { who: record(WHO), bar: u16, shown: bool, from: u8, to: u8, delay: u16 } },

  /**
   * Other players around this one: those that left and came this tick, before `players` moves those who stay. `angle`
   * as in `npcs`, and who is there already too. A `look` follows for each that came.
   */
  players_near: { id: 30, fields: { removed: list(u16), added: list(record({ index: u16, ...TILE, angle: u16 })) } },

  /** What can be done with other players: these are all options there are. `low` ones come below "Walk here" in the menu. */
  player_ops: { id: 32, fields: { options: list(record({ option: u8, text: string, low: bool })) } },
  /** Takes options away from an NPC: a bit for each, EXAMINE included. All are there at first. */
  npc_ops: { id: 33, fields: { index: u16, disabled: u8 } },
  /** Another name for an NPC; an empty one gives it its own back. */
  npc_name: { id: 34, fields: { index: u16, name: string } },

  // --- the world

  /**
   * The flag on the map and the square on the ground: where the walk that a click began ends, and what was clicked on. It
   * answers every packet that makes one walk (`walkTargetOf`) on the tick that handles it, and is empty as soon as the last
   * step is taken: at once for who is there already [M, docs/UI-GUIDE.md].
   */
  map_flag: { id: 57, fields: { to: list(record({ ...TILE, target: record(WALK_TARGET) })) } },
  map_graphic: { id: 20, fields: { id: i32, ...TILE, height: u16, delay: u16 } },
  /** Flies from one place to another between two moments. Places are in half tiles; heights above the ground there. */
  projectile: { id: 21, fields: { id: u32, plane: u8, fromX: u16, fromY: u16, toX: u16, toY: u16, to: list(record(WHO)), start: u16, end: u16, fromHeight: u16, toHeight: u16, angle: u8, progress: u16 } },
  animate_loc: { id: 22, fields: { ...TILE, shape: u8, animation: i32 } },
  /** Items on the ground that went and came; `reset` first removes all. A changed amount is a removal and an addition. */
  ground_items: { id: 23, fields: { reset: bool, removed: list(record({ id: u32, ...TILE })), added: list(record({ id: u32, amount: u32, ...TILE })) } },
  /** An arrow pointing at an NPC or a tile, one per slot; empty lists take it away. `height` above the ground. */
  hint: { id: 24, fields: { slot: u8, npc: list(u16), tile: list(record(TILE)), height: u16, sprite: u8, graphic: i32 } },
  /** A path drawn on the ground with a model per tile between these points; -1 takes it away. */
  trail: { id: 25, fields: { slot: u8, model: i32, plane: u8, points: list(record({ x: u16, y: u16 })) } },
  /** Turns the camera (1/16384 turns), or gives it back to the player. */
  camera: { id: 26, fields: { reset: bool, pitch: u16, yaw: u16 } },
  /**
   * Takes the camera away for a cutscene, until `camera` gives it back. It stands at the first place and looks at the
   * first target, and glides on to the second ones. Without `accel` evenly: `speed` is how much of the way per cycle, in 1/65535. With it
   * as the game's older cutscenes: fast at first, `speed` + `accel` thousandths of what is left per step, along each axis. Points are in
   * 1/512 tiles, their height above the sea. `fov` is how much it sees from top to bottom, in 1/16384 turns.
   */
  cutscene_camera: { id: 31, fields: { place: record({ from: record(POINT), to: record(POINT), speed: u16, accel: u8 }), target: record({ from: record(POINT), to: record(POINT), speed: u16, accel: u8 }), fov: u16 } },
  /** Gives the camera back after a cutscene, too, but it glides from where that left it to where the player has it, in two seconds. */
  camera_return: { id: 60, fields: {} },
  /**
   * A film of pictures, which the cache has in index 66: plays it from its beginning in the interface for that (1197), which is open by then and says
   * whether it can be skipped (script 17562). `film_end` follows once, for this `id`. It is over, without an answer, as soon as that interface closes.
   */
  film_play: { id: 61, fields: { id: u16 } },
  /** 0 shown, 1 not clickable, 2 black. */
  minimap: { id: 27, fields: { state: u8 } },
  /** Sound effects; with a range they come from a place. `volume` 0 to 255, `rate` 256 is normal speed. */
  sound: { id: 28, fields: { id: u32, volume: u8, loops: u8, delay: u16, rate: u16, at: list(record({ ...TILE, range: u8 })) } },
  /** A song, which plays once (`song_end`); the one that plays already goes on. Or a jingle that plays over it once. */
  music: { id: 29, fields: { id: i32, volume: u8, jingle: bool } },

  // --- the interface. Components are group << 16 | component. Nothing here is remembered for a panel opened later.

  /** Opens a panel in a component, replacing what is there. `modal` ones close when the player walks off or presses Esc. */
  if_open: { id: 40, fields: { parent: u32, group: u16, modal: bool } },
  if_close: { id: 41, fields: { parent: u32 } },
  if_text: { id: 42, fields: { component: u32, text: string } },
  if_hide: { id: 43, fields: { component: u32, hidden: bool } },
  /** What the player may do with children `from` to `to` (-1: the component itself): the bits of IfEvent. */
  if_events: { id: 44, fields: { component: u32, from: i32, to: i32, events: u32 } },
  if_animation: { id: 45, fields: { component: u32, animation: i32 } },
  /** Shows the head of an NPC type, or the player's own. */
  if_npc_head: { id: 46, fields: { component: u32, npc: u32 } },
  if_player_head: { id: 47, fields: { component: u32 } },
  /** Shows an item; `amount` may be its zoom instead, depending on the component. */
  if_item: { id: 48, fields: { component: u32, item: i32, amount: i32 } },
  if_sprite: { id: 49, fields: { component: u32, sprite: i32 } },
  /** Runs one of the game's client scripts. */
  script: { id: 50, fields: { id: u16, args: list(argument) } },
  /** Client variables; what `keep_varcs` told comes back this way. */
  varcs: { id: 51, fields: { numbers: list(record({ id: u16, value: i32 })), texts: list(record({ id: u16, value: string })) } },
  /** The client variables that scripts read as 64-bit numbers; none needs that many here. */
  varc_longs: { id: 58, fields: { values: list(record({ id: u16, value: i32 })) } },
  varbits: { id: 52, fields: { values: list(record({ id: u16, value: i32 })) } },
  /** Item containers, e.g. 93 the backpack and 94 what is worn: `reset` empties it first; item -1 empties a slot. `other`: that of the player one trades with. */
  items: { id: 53, fields: { container: u16, other: bool, reset: bool, slots: list(record({ slot: u16, item: i32, amount: u32, vars: list(i32) })) } },
  stats: { id: 54, fields: { stats: list(record({ skill: u8, level: u8, xp: u32 })) } },
  /** Who the player is fighting; empty for nobody. */
  target: { id: 55, fields: { who: list(record(WHO)) } },
  /** The life points of an NPC that was attacked. */
  npc_life: { id: 56, fields: { index: u16, now: u32, most: u32 } },
} satisfies Definitions;

export type ClientPacket = PacketOf<typeof CLIENT_PACKETS>;
/** What a client sends once it is in the game. */
export type GamePacket = Exclude<ClientPacket, { type: "hello" | "login" | "forget_login" }>;
export type ServerPacket = PacketOf<typeof SERVER_PACKETS>;
export type WalkTarget = Values<typeof WALK_TARGET>;

function codec<D extends Definitions>(definitions: D) {
  const byId = new Map(Object.entries(definitions).map(([type, d]) => [d.id, { type, fields: d.fields }]));
  return {
    encode(packet: PacketOf<D>): Uint8Array {
      const { id, fields } = definitions[packet.type as keyof D];
      const w = new Writer();
      w.uint(id, 1);
      for (const [name, field] of Object.entries(fields)) field.write(w, (packet as Record<string, unknown>)[name]);
      return w.finish();
    },
    decode(data: Uint8Array): PacketOf<D> {
      const r = new Reader(data);
      const id = r.uint(1);
      const definition = byId.get(id);
      if (!definition) throw new WireError(`unknown packet id ${id}`);
      const packet: Record<string, unknown> = { type: definition.type };
      for (const [name, field] of Object.entries(definition.fields)) packet[name] = field.read(r);
      r.end();
      return packet as PacketOf<D>;
    },
  };
}

export const clientPackets = codec(CLIENT_PACKETS);
export const serverPackets = codec(SERVER_PACKETS);

/** Bits of `if_events` [C, RSProx' names]. Menu option n (1 to 10) is bit n; bits 18 to 20 say how many layers up a drag may go. */
export const IfEvent = {
  Resume: 1 << 0, op: (n: number) => 1 << n,
  OnItem: 1 << 11, OnNpc: 1 << 12, OnLoc: 1 << 13, OnPlayer: 1 << 14, OnSelf: 1 << 15, OnComponent: 1 << 16, OnTile: 1 << 17,
  DragTarget: 1 << 21, Target: 1 << 22, DragRoot: 1 << 23, Input: 1 << 24,
} as const;

export const NO_CHILD = 0xffff;
/** The run button under the minimap, and the player variable that is 1 when running. */
export const RUN_BUTTON = (1465 << 16) | 15, RUN = 463;
/** The option to look at an NPC, a loc or an item on the ground, after the five from the cache. */
export const EXAMINE = 5;
/** The same for a player, whose options are numbered differently. */
export const EXAMINE_PLAYER = 7;
/** What a packet makes the player walk to; null when it is about something else, or only looks. */
export function walkTargetOf(packet: ClientPacket): WalkTarget | null {
  if ("option" in packet && packet.option === (packet.type === "use_player" ? EXAMINE_PLAYER : EXAMINE)) return null;
  const someone = (kind: number, index: number): WalkTarget => ({ kind, id: index, x: 0, y: 0 });
  switch (packet.type) {
    case "walk": return { kind: WalkTargetKind.Tile, id: 0, x: packet.x, y: packet.y };
    case "use_loc": return { kind: WalkTargetKind.Loc, id: packet.id, x: packet.x, y: packet.y };
    case "use_on_loc": return { kind: WalkTargetKind.Loc, id: packet.on.id, x: packet.on.x, y: packet.on.y };
    case "use_ground_item": return { kind: WalkTargetKind.Item, id: packet.id, x: packet.x, y: packet.y };
    case "use_npc": case "use_on_npc": return someone(WalkTargetKind.Npc, packet.index);
    case "use_player": case "use_on_player": return someone(WalkTargetKind.Player, packet.index);
    default: return null;
  }
}
/**
 * Kinds of line in the chat window, which decide its colour, its filter and what a click on it does [C: script 84]. Request: from someone
 * who wants to trade; a click picks "Trade with" on them. Trade: how that goes on. Always: shown whatever the filters say.
 */
export const MessageKind = { Game: 0, TradeRequest: 100, Trade: 103, Always: 120 } as const;
/** Longest line of chat, in characters. */
export const MAX_CHAT = 100;

/** WebSocket close codes the server uses; the close reason is text for the player. */
export const CloseCode = { BadPacket: 4000, Refused: 4001, Replaced: 4002, LoggedOut: 4003 } as const;

/**
 * Why `login_needed` asks: the password is wanted; no character has this name; one has it already; the password is wrong;
 * or too short or long; wait some seconds; the character has no password yet, and the same one once more sets it; nothing
 * helps on this computer now, e.g. because that can only be done where the server runs.
 */
export const LoginReason = { Password: 0, UnknownName: 1, NameTaken: 2, Wrong: 3, BadPassword: 4, Wait: 5, SetPassword: 6, Refused: 7 } as const;
/** Length of a password, in characters; the field of the login screen takes no more. */
export const MIN_PASSWORD = 8, MAX_PASSWORD = 20;
export const ALIVE_MS = 10_000;

const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9 _-]{0,10}[A-Za-z0-9])?$/;
/** Player names: 1 to 12 letters, digits, spaces, `_` or `-`, starting and ending with a letter or digit. */
export const isPlayerName = (name: string) => NAME.test(name);
