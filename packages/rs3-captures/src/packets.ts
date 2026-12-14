import { TILE_UNITS } from "../../rs3-formats/src/units.ts";
import { DIRECTIONS, IfEvent, MessageKind, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import { RS3_SKILLS } from "../../rs3-formats/src/itemStats.ts";

/**
 * Turns an RSProx transcript of the live game into our own packets, tick by tick, so that a capture can be played back
 * through our client (tools/replay-capture.ts) or read by a script. Packets we have no counterpart for are counted.
 * The result holds whatever the capture holds, account data included: keep it on this machine (docs/formats/captures.md).
 */
export interface Tick {
  tick: number; server: ServerPacket[];
  /** what the player did, as the transcript words it */
  client: Entry[];
  /** where the camera went by tile (`cam_moveto`, `cam_lookat`): the heights are above the ground of `plane`, which a transcript does not have, and the live client still bends what it looks at (`leaning`) */
  onGround: { plane: number; camera: CameraPacket }[];
}
export type CameraPacket = Extract<ServerPacket, { type: "cutscene_camera" }>;
export interface Entry { name: string; fields: Record<string, string>; children: Entry[]; text: string }

const FIELD = /(\w+)=("(?:.*)"(?=, \w+=|$)|\((?:[^()]|\([^()]*(?:\([^()]*\))?[^()]*\))*\)|\[[^\]]*\]|[^,]*(?: \([^)]*\))?)(?:, |$)/g;

/** The transcript's lines as a tree: packets at 4 spaces, their parts 4 deeper each. */
export function parseEntries(lines: string[]): Entry[] {
  const root: Entry = { name: "", fields: {}, children: [], text: "" }, path: Entry[] = [root];
  for (const line of lines) {
    const m = /^( +)(?:\[([\w]+)\]|-) ?(.*)$/.exec(line);
    if (!m) continue;
    const depth = m[1].length / 4, entry: Entry = { name: m[2] ?? "-", fields: {}, children: [], text: m[3] };
    for (const [, key, value] of m[3].matchAll(FIELD)) entry.fields[key] = value;
    path.length = Math.min(depth, path.length);
    path[path.length - 1].children.push(entry);
    path.push(entry);
  }
  return root.children;
}

/** A value as the number the game means: `name (12)`, `name (1477:97)`, `(x, y, plane)`, `true`, `null`. */
export function numberOf(value: string | undefined): number {
  if (value === undefined || value === "null") return -1;
  if (value === "true" || value === "false") return Number(value === "true");
  let m: RegExpExecArray | null;
  if ((m = /\((\d+):(\d+)\)$/.exec(value))) return ((+m[1] << 16) | +m[2]) >>> 0;
  if (value === "-1:-1") return -1;
  if ((m = /^\((\d+), (\d+), (\d+)\)$/.exec(value))) return (+m[3] << 28) | (+m[1] << 14) | +m[2];
  if ((m = /\((-?\d+)\)$/.exec(value))) return +m[1];
  const n = Number(value);
  if (Number.isNaN(n)) throw new Error(`not a number: ${value}`);
  return n;
}
export const textOf = (value: string | undefined) => (value ?? "").replace(/^"|"$/g, "");
export function tileOf(value: string) {
  const m = /\((\d+(?:\.5)?), (\d+(?:\.5)?), (\d+)\)$/.exec(value);
  if (!m) throw new Error(`not a tile: ${value}`);
  return { x: +m[1], y: +m[2], plane: +m[3] };
}
const indexOf = (who: string) => Number(/index=(\d+)/.exec(who)![1]);
const clamp = (n: number, most: number) => Math.max(0, Math.min(most, Math.round(n)));

const ANGLES: Record<string, number> = { south: 0, "south-west": 2048, west: 4096, "north-west": 6144, north: 8192, "north-east": 10240, east: 12288, "south-east": 14336 };
const PACES: Record<string, number> = { crawl: 0, walk: 1, run: 2 };
const EVENTS: Record<string, number> = {
  PAUSEBUTTON: IfEvent.Resume, TGTOBJ: IfEvent.OnItem, TGTNPC: IfEvent.OnNpc, TGTLOC: IfEvent.OnLoc, TGTPLAYER: IfEvent.OnPlayer, TGTSELF: IfEvent.OnSelf, TGTCOM: IfEvent.OnComponent, TGTCOORD: IfEvent.OnTile,
  DRAGTARGET: IfEvent.DragTarget, TARGET: IfEvent.Target, DRAGROOT: IfEvent.DragRoot, TRANSMITINPUT: IfEvent.Input,
};
const eventBits = (list: string) => list.replace(/[[\]]/g, "").split(", ").filter(Boolean).reduce((bits, name) => {
  const m = /^(OP|DEPTH|BIT)(\d+)$/.exec(name);
  const bit = m ? (m[1] === "OP" ? IfEvent.op(+m[2]) : m[1] === "DEPTH" ? +m[2] << 18 : 2 ** +m[2]) : EVENTS[name];
  if (bit === undefined) throw new Error(`unknown interface event ${name}`);
  return (bits | bit) >>> 0;
}, 0);

/** Single steps from one tile to another by way of the given ones, as indices into DIRECTIONS; null for a jump. */
function stepsOf(from: { x: number; y: number }, to: { x: number; y: number }[]): number[] | null {
  const steps: number[] = [];
  let at = from;
  for (const next of to) {
    while (at.x !== next.x || at.y !== next.y) {
      const d = DIRECTIONS.findIndex(([dx, dy]) => dx === Math.sign(next.x - at.x) && dy === Math.sign(next.y - at.y));
      steps.push(d);
      at = { x: at.x + DIRECTIONS[d][0], y: at.y + DIRECTIONS[d][1] };
      if (steps.length > 4) return null;
    }
  }
  return steps;
}

/** Slots of an `update_inv`. An item with variables of its own has them below it. */
const slotsOf = (objs: Entry[]) => objs.flatMap((obj, i) => (obj.name !== "-" ? [] : [{
  slot: obj.fields.slot === undefined ? i : numberOf(obj.fields.slot), item: numberOf(obj.fields.id), amount: Math.max(0, numberOf(obj.fields.count ?? "0")),
  vars: (obj.children[0]?.children ?? []).reduce<number[]>((vars, { fields }) => { vars[numberOf(fields.id)] = numberOf(fields.value); return vars; }, []),
}]));

/** An `appearance`; its body is only in transcripts made with every RSProx filter on (docs/formats/captures.md §6). */
function lookOf(index: number, parts: Entry[]): ServerPacket | null {
  const part = (name: string) => parts.find((p) => p.name === name), details = part("details")?.fields, kit = part("identkit");
  if (!details || !kit) return null;
  const slots = (entry: Entry | undefined, key: string, size: number, none: number) => {
    const values: number[] = Array(size).fill(none);
    for (const { fields } of entry?.children ?? []) if (+fields.slot < size) values[+fields.slot] = numberOf(fields[key]);
    return values;
  };
  return {
    type: "look", index, name: textOf(details.name), combatLevel: numberOf(details.combatlevel), female: details.gender === "1",
    kits: slots(kit, "id", 16, -1), colours: slots(part("colours"), "primary", 5, 0), worn: slots(part("equipment"), "id", 16, -1),
  };
}

/**
 * A scene can be a copy of the map (`rebuild_region`). All that a transcript has is where the original is, but for cameras: those have to be moved by this
 * many tiles. This one is of the film on the tutorial island, for transcripts from before they had the rebuilds (tools/rsprox/Transcribe.java).
 */
const TUTORIAL_COPY = { x: 8672, y: -1632 };
interface Offset { x: number; y: number }

/** A `camera_update` that moves the camera along a path, as cutscenes do; others only change settings the client has no use for. */
function splineCamera(parts: Entry[], from: Offset, fov: number): CameraPacket | null {
  const all = (entries: Entry[], name: string): Entry[] => entries.flatMap((e) => [...(e.name === name ? [e] : []), ...all(e.children, name)]);
  const part = (name: string) => parts.find((p) => p.name === name)?.children ?? [];
  const path = (entries: Entry[]) => {
    const points = all(entries, "point").map((p) => p.children.find((c) => c.name === "position")!.fields), speed = all(entries, "parameters").at(-1);
    if (points.length !== 2 || !speed) return null;
    const [first, last] = points.map(({ x, y, z }) => ({ x: Math.round(+x - from.x * TILE_UNITS), y: Math.round(+z - from.y * TILE_UNITS), height: Math.round(+y) }));
    return { from: first, to: last, speed: clamp(+speed.fields.value1 * 65535, 65535), accel: 0 };
  };
  const place = path(part("position")), target = path(part("look"));
  return place && target && { type: "cutscene_camera", place, target, fov };
}
/** How much the film of the tutorial island sees from top to bottom, and the player at other times, in 1/16384 turns. */
const FILM_VIEW = 2418, PLAYER_VIEW = 2048;
/** The setting of a `camera_update` that has the view: across and from top to bottom, in radians. It holds until the next one. */
const VIEW_SETTING = "5";
/** A `cam_moveto` is at once from here on; below that it glides as `cutscene_camera` says. Heights count 1/128 tiles. */
const CUTS = 100, WHOLE_WAY = 65535, HEIGHT = 4;

const LIFE_POINTS = 3;
const KINDS: Record<string, number> = { trade_request: MessageKind.TradeRequest, trade_notification: MessageKind.Trade, all_panes: MessageKind.Always };

/** Reads packets of one capture; `me` is the player who made it. Others only appear as someone an NPC looks at. */
export class CaptureReader {
  /** packets without a counterpart here, and how many there were */
  readonly skipped = new Map<string, number>();
  private readonly me: number;
  /** what can be done with players so far; the live game sends one option at a time */
  private readonly playerOptions = new Map<number, { option: number; text: string; low: boolean }>();
  /** the corner that `localx` and `localz` count from, and what the scene is moved by if it is a copy; undefined while the transcript said neither */
  private corner: Offset | undefined;
  private copy: Offset | undefined;
  private view = FILM_VIEW;
  private plane = 0;
  /** where `cam_moveto` and `cam_lookat` brought the camera last */
  private byTile: { place?: CameraPacket["place"]; target?: CameraPacket["target"] } = {};
  constructor(me: number) { this.me = me; }

  read(tick: number, lines: string[]): Tick {
    const out: Tick = { tick, server: [], client: [], onGround: [] };
    let moved = false;
    for (const e of parseEntries(lines)) {
      if (/^(if_button|op(npc|loc|obj|player)|resume_|move_|close_modal)/.test(e.name)) { out.client.push(e); continue; }
      if (this.camera(e)) { moved = true; continue; }
      const packets = e.name === "npc_info_v2" ? this.npcs(e) : e.name === "player_info" ? this.players(e) : this.packet(e);
      if (packets === null) this.skipped.set(e.name, (this.skipped.get(e.name) ?? 0) + 1);
      else out.server.push(...(Array.isArray(packets) ? packets : [packets]));
    }
    const { place, target } = this.byTile;
    if (moved && place && target) out.onGround.push({ plane: this.plane, camera: { type: "cutscene_camera", place, target, fov: PLAYER_VIEW } });
    return out;
  }

  /** Remembers a `cam_moveto` or `cam_lookat`, which come in pairs; false for anything else. */
  private camera({ name, fields: f }: Entry) {
    if ((name !== "cam_moveto" && name !== "cam_lookat") || !this.corner) return false;
    const which = name === "cam_moveto" ? "place" : "target", middle = (local: string, corner: number, copy = 0) => (numberOf(local) + corner - copy + 0.5) * TILE_UNITS;
    const to = { x: middle(f.localx, this.corner.x, this.copy?.x), y: middle(f.localz, this.corner.y, this.copy?.y), height: numberOf(f.height) * HEIGHT }, speed = numberOf(f.speed), accel = numberOf(f.accel);
    this.byTile[which] = accel >= CUTS ? { from: to, to, speed: WHOLE_WAY, accel: 0 } : { from: this.byTile[which]?.to ?? to, to, speed, accel };
    return true;
  }

  private rebuild({ basetile }: Entry["fields"], children: Entry[]) {
    const { x, y } = tileOf(basetile), zones = children.find((c) => c.name === "build_area")?.children ?? [];
    this.corner = { x, y };
    this.copy = { x: 0, y: 0 };
    // The way that most zones went: every copy recorded is one piece of the map, not turned, and around that the same empty zone over and over.
    const went = new Map<string, number>();
    let most = 0;
    for (const { fields } of zones) {
      const from = tileOf(fields.source), to = tileOf(fields.dest), way = { x: to.x - from.x, y: to.y - from.y }, key = `${way.x},${way.y}`, count = (went.get(key) ?? 0) + 1;
      went.set(key, count);
      if (count > most) { most = count; this.copy = way; }
    }
  }

  private packet({ name, fields: f, children }: Entry): ServerPacket | ServerPacket[] | null {
    const num = (key: string) => numberOf(f[key]);
    switch (name) {
      case "varp_small": case "varp_large": return { type: "varps", values: [{ id: num("varp"), value: num("value") }] };
      case "varp_long": return { type: "long_varps", values: [{ id: num("varp"), value: BigInt(f.value) }] };
      case "varbit": return { type: "varbits", values: [{ id: num("varbit"), value: num("value") }] };
      case "client_setvarc_small": case "client_setvarc_large": return { type: "varcs", numbers: [{ id: num("varc"), value: num("value") | 0 }], texts: [] };
      case "client_setvarcstr_small": case "client_setvarcstr_large": return { type: "varcs", numbers: [], texts: [{ id: num("varc"), value: textOf(f.value) }] };
      case "update_stat": return { type: "stats", stats: [{ skill: (RS3_SKILLS as readonly string[]).indexOf(f.skill), level: num("level"), xp: num("xp") }] };
      case "if_opensub": case "if_opensub_active_npc": case "if_opensub_active_loc": return { type: "if_open", parent: num("com"), group: num("id"), modal: f.type === "modal" };
      case "if_closesub": return { type: "if_close", parent: num("com") };
      case "if_settext": return { type: "if_text", component: num("com"), text: textOf(f.text) };
      case "if_sethide": return { type: "if_hide", component: num("com"), hidden: f.hide === "true" };
      case "if_setevents": return { type: "if_events", component: num("com"), from: num("start"), to: num("end"), events: eventBits(f.events) };
      case "if_setanim": return { type: "if_animation", component: num("com"), animation: num("id") };
      case "if_setnpchead": return { type: "if_npc_head", component: num("com"), npc: num("id") };
      case "if_setplayerhead": return { type: "if_player_head", component: num("com") };
      case "if_setobject_v2": return { type: "if_item", component: num("com"), item: num("id"), amount: num("zoomorcount") };
      case "if_setgraphic": return { type: "if_sprite", component: num("com"), sprite: num("graphic") };
      case "runclientscript": return { type: "script", id: num("id"), args: (children[0]?.children ?? []).map((a) => (a.fields.type === "string" ? textOf(a.fields.value) : numberOf(a.fields.value) | 0)) };
      case "update_inv_full": case "update_inv_partial": return {
        type: "items", container: num("id"), other: f.secondary === "true", reset: name === "update_inv_full",
        slots: slotsOf(children[0]?.children ?? []),
      };
      case "loc_add_change": { const t = tileOf(f.coord); return { type: "locs", reset: false, removed: [], added: [{ id: num("id"), x: t.x, y: t.y, level: t.plane, shape: num("shape"), rotation: num("rotation") }] }; }
      case "loc_del": { const t = tileOf(f.coord); return { type: "locs", reset: false, removed: [{ id: 0, x: t.x, y: t.y, level: t.plane, shape: num("shape") }], added: [] }; }
      case "loc_anim": return { type: "animate_loc", ...tileOf(f.coord), shape: num("shape"), animation: num("anim") };
      case "obj_add_v3": case "obj_reveal_v3": return { type: "ground_items", reset: false, removed: [], added: [{ id: num("id"), amount: num("count"), ...tileOf(f.coord) }] };
      case "obj_del_v2": return { type: "ground_items", reset: false, removed: [{ id: num("id"), ...tileOf(f.coord) }], added: [] };
      case "obj_count_v3": { const item = { id: num("id"), ...tileOf(f.coord) }; return { type: "ground_items", reset: false, removed: [item], added: [{ ...item, amount: num("newcount") }] }; }
      case "hint_arrow": {
        const set = f.type !== "reset";
        return { type: "hint", slot: num("slot"), npc: set && f.npc ? [indexOf(f.npc)] : [], tile: set && f.coord ? [tileOf(f.coord)] : [], height: f.height ? num("height") : 0, sprite: f.sprite ? num("sprite") : 0, graphic: f.parameter32 ? num("parameter32") : -1 };
      }
      case "hint_trail": {
        const points = (children[0]?.children ?? []).map((w) => tileOf(w.fields.coord));
        return { type: "trail", slot: num("slot"), model: num("model"), plane: points[0]?.plane ?? 0, points: points.map(({ x, y }) => ({ x, y })) };
      }
      case "rebuild_normal": case "rebuild_region": this.rebuild(f, children); return [];
      case "camera_update": {
        const setting = children.find((c) => c.name === "settings")?.children.find((c) => c.fields.bit === VIEW_SETTING);
        if (setting) this.view = Math.round((+setting.fields.second / (2 * Math.PI)) * 16384);
        return splineCamera(children, this.copy ?? TUTORIAL_COPY, this.view);
      }
      case "cam_smoothreset": this.byTile = {}; return { type: "camera_return" };
      case "cam_reset": this.byTile = {}; return { type: "camera", reset: true, pitch: 0, yaw: 0 };
      // the live packet counts 2048 to a turn
      case "cam_forceangle": return { type: "camera", reset: false, pitch: (num("pitch") * 8) & 16383, yaw: (num("yaw") * 8) & 16383 };
      case "minimap_toggle": return { type: "minimap", state: num("state") };
      case "vorbis_sound": return { type: "sound", id: num("sound"), volume: num("volume"), loops: clamp(num("loops"), 255), delay: num("delay"), rate: num("pitch"), at: [] };
      case "sound_area_v2": return { type: "sound", id: num("id"), volume: num("volume"), loops: clamp(num("loops"), 255), delay: f.delay ? num("delay") : 0, rate: num("rate"), at: [{ ...tileOf(f.coord), range: num("range") }] };
      case "midi_song": return { type: "music", id: num("id"), volume: num("volume"), jingle: false };
      case "midi_jingle": return { type: "music", id: num("id"), volume: num("volume"), jingle: true };
      case "message_game": return { type: "message", kind: KINDS[f.type] ?? MessageKind.Game, name: f.sender ? textOf(f.sender) : "", text: textOf(f.message) };
      case "npc_anim_specific": case "player_anim_specific": return { type: "animate", who: f.npc ? { npc: true, index: indexOf(f.npc) } : { npc: false, index: this.me }, animation: num("id"), delay: 0 };
      case "npc_say_specific": return { type: "say", who: { npc: true, index: indexOf(f.npc) }, text: textOf(f.text) };
      case "spotanim_specific": {
        const id = f.id ?? f.spotanim, delay = f.delay ? num("delay") : 0, height = f.height ? num("height") : 0;
        if (f.coord) return { type: "map_graphic", id: numberOf(id), ...tileOf(f.coord), height, delay };
        return { type: "graphic", who: { npc: !!f.npc, index: indexOf(f.npc ?? f.player) }, slot: f.slot ? num("slot") : 0, id: numberOf(id), delay, height, rotation: f.rotation ? num("rotation") : 0 };
      }
      case "map_anim_v1": return { type: "map_graphic", id: num("id"), ...tileOf(f.coord), height: 0, delay: 0 };
      case "map_projanim": case "map_projanim_halfsq_v2": {
        const [source, target] = children, from = tileOf(source.fields.coord), to = tileOf(target.fields.coord);
        const half = (n: number) => Math.round(n * 2) + (Number.isInteger(n) && name === "map_projanim" ? 1 : 0);
        return {
          type: "projectile", id: num("id"), plane: from.plane, fromX: half(from.x), fromY: half(from.y), toX: half(to.x), toY: half(to.y),
          to: target.fields.npc ? [{ npc: true, index: indexOf(target.fields.npc) }] : target.fields.player ? [{ npc: false, index: indexOf(target.fields.player) }] : [],
          start: num("starttime"), end: num("endtime"), fromHeight: num("startheight"), toHeight: num("endheight"), angle: num("angle"), progress: num("progress"),
        };
      }
      case "set_player_op": {
        const option = num("id");
        if (f.op === "null") this.playerOptions.delete(option); else this.playerOptions.set(option, { option, text: textOf(f.op), low: f.priority === "true" });
        return { type: "player_ops", options: [...this.playerOptions.values()] };
      }
      case "set_target": return { type: "target", who: f.npc ? [{ npc: true, index: indexOf(f.npc) }] : [] };
      default: return null;
    }
  }

  /** What an info entry says about one player or NPC besides where it goes. */
  private details(who: { npc: boolean; index: number }, children: Entry[]): ServerPacket[] {
    return children.flatMap(({ name, fields: f, children: parts }): ServerPacket[] => {
      const num = (key: string, otherwise = 0) => (f[key] === undefined ? otherwise : numberOf(f[key]));
      switch (name) {
        case "sequence": return [{ type: "animate", who, animation: num("id", -1), delay: num("delay") }];
        case "face_entity": return [{ type: "face", who, to: f.npc ? [{ npc: true, index: indexOf(f.npc) }] : f.player ? [{ npc: false, index: indexOf(f.player) }] : [] }];
        case "face_tile": { const t = tileOf(f.coord); return [{ type: "face_tile", who, x: t.x, y: t.y }]; }
        case "face_angle": return [{ type: "face_angle", who, angle: num("angle") & 16383 }];
        case "say": return [{ type: "say", who, text: textOf(f.text) }];
        case "spotanim": return [{ type: "graphic", who, slot: num("slot"), id: num("id", -1), delay: num("delay"), height: num("height"), rotation: num("rotation") }];
        case "hit_v2": return [{ type: "hit", who, mark: num("id"), amount: num("value"), delay: num("delay") }];
        case "headbar_v2": return [{ type: "bar", who, bar: num("id"), shown: f.removed !== "true", from: clamp(num("startfill", num("fill")), 255), to: clamp(num("endfill", num("fill")), 255), delay: num("delay") }];
        case "transformation": return [{ type: "npc_type", index: who.index, id: num("id", -1) }];
        case "appearance": { const look = lookOf(who.index, parts); if (look) return [look]; break; }
        case "npc_stats": return parts.filter((p) => numberOf(p.fields.stat) === LIFE_POINTS).map((p) => ({ type: "npc_life", index: who.index, now: numberOf(p.fields.current), most: numberOf(p.fields.base) }));
        case "disabled_ops": return [{ type: "npc_ops", index: who.index, disabled: num("opflags") }];
        case "name_change": return [{ type: "npc_name", index: who.index, name: textOf(f.name) }];
        case "bas_override": return [{ type: "stance", who, stance: num("bas", -1) }];
      }
      this.skipped.set(`${who.npc ? "npc" : "player"}: ${name}`, (this.skipped.get(`${who.npc ? "npc" : "player"}: ${name}`) ?? 0) + 1);
      return [];
    });
  }

  private npcs(info: Entry): ServerPacket[] {
    const go: Extract<ServerPacket, { type: "npcs" }> = { type: "npcs", removed: [], added: [], moved: [] }, more: ServerPacket[] = [];
    for (const { name, fields: f, children } of info.children) {
      const index = indexOf(f.npc), id = Number(/id=\S+ \((\d+)\)/.exec(f.npc)![1]), at = tileOf(/coord=(\([^)]*\))/.exec(f.npc)![1]);
      if (name === "del") go.removed.push(index);
      else if (name === "add") go.added.push({ index, id, ...at, angle: ANGLES[f.spawnangle] ?? 0 });
      else if (name === "teleport") { const to = tileOf(f.newcoord); go.removed.push(index); go.added.push({ index, id, ...to, angle: 0 }); }
      else if (name in PACES) { const steps = stepsOf(at, [tileOf(f.newcoord)]); if (steps) go.moved.push({ index, pace: PACES[name], steps }); }
      more.push(...this.details({ npc: true, index }, children));
    }
    return [...(go.removed.length + go.added.length + go.moved.length ? [go] : []), ...more];
  }

  private players(info: Entry): ServerPacket[] {
    return info.children.flatMap(({ name, fields: f, children }) => {
      const index = indexOf(f.player), out: ServerPacket[] = [];
      if (index !== this.me) return [];
      this.plane = tileOf(f.newcoord ?? /coord=(\([^)]*\))/.exec(f.player)![1]).plane;
      if (name === "teleport") out.push({ type: "place", ...tileOf(f.newcoord) });
      else if (name in PACES) {
        const way = children.find((c) => c.name === "steps")?.children.map((c) => tileOf(c.fields.coord)) ?? [], to = tileOf(f.newcoord), from = tileOf(/coord=(\([^)]*\))/.exec(f.player)![1]);
        const steps = stepsOf(from, way.length ? way : [to]);
        out.push(steps ? { type: "players", moved: [{ index, steps }] } : { type: "place", ...to });
      }
      return [...out, ...this.details({ npc: false, index }, children)];
    });
  }
}

/** The transcript cut into its server ticks. */
export function splitTicks(text: string): { tick: number; lines: string[] }[] {
  const ticks: { tick: number; lines: string[] }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\[(\d+)\]\s*$/.exec(line);
    if (m) ticks.push({ tick: +m[1], lines: [] });
    else ticks.at(-1)?.lines.push(line);
  }
  return ticks;
}
export const playerIndexOf = (text: string) => Number(/^local player index: (\d+)/m.exec(text)?.[1] ?? -1);

export function readCapture(text: string) {
  const me = playerIndexOf(text), reader = new CaptureReader(me), ticks: Tick[] = [];
  /** the game screen; before it opens, interface packets are for the lobby */
  let inGame = false;
  for (const { tick, lines } of splitTicks(text)) {
    const opens: number = inGame ? -1 : lines.findIndex((line) => /^ {4}\[if_opentop\] .*\(1477\)/.test(line));
    const lobby = inGame ? null : reader.read(tick, opens < 0 ? lines : lines.slice(0, opens)), rest = inGame || opens >= 0 ? reader.read(tick, lines.slice(opens + 1)) : null;
    inGame ||= opens >= 0;
    ticks.push({ tick, server: [...(lobby?.server.filter((p) => !/^(if_|script|sound)/.test(p.type)) ?? []), ...(rest?.server ?? [])], client: [...(lobby?.client ?? []), ...(rest?.client ?? [])], onGround: [...(lobby?.onGround ?? []), ...(rest?.onGround ?? [])] });
  }
  return { me, ticks, skipped: reader.skipped };
}
