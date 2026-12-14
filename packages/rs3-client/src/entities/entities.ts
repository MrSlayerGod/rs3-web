import { CYCLE_MS } from "../../../rs3-formats/src/units.ts";
import type { CacheClient } from "../../../rs3-formats/src/client.ts";
import type { GameVars } from "../../../rs3-formats/src/morph.ts";
import { WalkTargetKind, type ServerPacket, type WalkTarget } from "../../../rs3-protocol/src/index.ts";
import type { ActorState } from "../../../rs3-render/src/world/actorLayer.ts";
import type { Rs3ThreeWorldRenderer } from "../../../rs3-render/src/world/Rs3ThreeWorldRenderer.ts";
import { Being, keyOf, type Who } from "./being.ts";
import { Configs } from "./configs.ts";
import { Destination, type Aimed } from "./destination.ts";
import { Effect, Projectile } from "./effects.ts";
import { GroundItems } from "./groundItems.ts";
import { MovingLocs } from "./movingLocs.ts";
import { Hints, type Hint } from "./hints.ts";
import { Npc } from "./npc.ts";
import { Player } from "./player.ts";

/** Packets give angles in 1/16384 turns; here 2048 is a full turn. */
const ANGLE_UNIT = 8;
const CRAWL = 0;

/** NPCs, players, things on the ground and what happens to them, kept up to date from the server's packets. */
export class Entities {
  /** the player at this screen, once the server has said where they are */
  me: Player | null = null;
  readonly configs: Configs;
  readonly groundItems: GroundItems;
  readonly movingLocs: MovingLocs;
  /** where the player walks to, for the minimap too */
  readonly destination: Destination;
  /** arrows that point somewhere, for the minimap too */
  hints: Hint[] = [];
  /** what can be done with other players */
  playerOptions: Extract<ServerPacket, { type: "player_ops" }>["options"] = [];
  private readonly world: Rs3ThreeWorldRenderer;
  private readonly vars: GameVars;
  private readonly beings = new Map<string, Being>();
  private readonly arrows = new Hints();
  private readonly tileEffects = new Map<string, { effect: Effect; x: number; y: number; plane: number }>();
  private readonly projectiles = new Map<string, Projectile>();
  private made = 0;
  private tickMs = 600;
  private myIndex = -1;
  /** ms since the page opened */
  private clock = 0;

  constructor(world: Rs3ThreeWorldRenderer, cache: CacheClient, vars: GameVars) {
    this.world = world; this.vars = vars;
    this.configs = new Configs(cache);
    this.groundItems = new GroundItems(this.configs);
    this.movingLocs = new MovingLocs(this.configs);
    this.destination = new Destination({ placeOf: (target) => this.placeOf(target), sizeOf: (model) => world.actors.info(model), ground: (...at) => world.groundHeight(...at) });
  }

  get all(): Iterable<Being> { return this.beings.values(); }
  get(key: string) { return this.beings.get(key); }
  find = (who: Who) => this.beings.get(keyOf(who));
  /** in cycles of 20 ms */
  get now() { return this.clock / CYCLE_MS; }

  receive(p: ServerPacket) {
    switch (p.type) {
      case "welcome":
        this.tickMs = p.tickMs; this.myIndex = p.index;
        break;
      case "place":
        this.me ??= this.add(this.player(this.myIndex, p.x, p.y, p.plane));
        this.me.put(p.x, p.y, p.plane);
        break;
      case "players": for (const { index, steps } of p.moved) this.find({ npc: false, index })?.movement.add(steps); break;
      case "npcs":
        for (const index of p.removed) this.beings.delete(keyOf({ npc: true, index }));
        for (const { index, id, x, y, plane, angle } of p.added) (this.find({ npc: true, index }) ?? this.add(new Npc(index, id, x, y, plane, this.tickMs, this.configs, this.vars))).put(x, y, plane, angle / ANGLE_UNIT);
        for (const { index, pace, steps } of p.moved) this.find({ npc: true, index })?.movement.add(steps, pace === CRAWL ? 2 : 1); // a crawling NPC takes two ticks for a tile
        break;
      case "players_near":
        for (const index of p.removed) this.beings.delete(keyOf({ npc: false, index }));
        for (const { index, x, y, plane, angle } of p.added) if (index !== this.myIndex) (this.find({ npc: false, index }) ?? this.add(this.player(index, x, y, plane))).put(x, y, plane, angle / ANGLE_UNIT);
        break;
      case "look": { const player = this.find({ npc: false, index: p.index }); if (player instanceof Player) player.dress(p); break; }
      case "npc_type": { const npc = this.find({ npc: true, index: p.index }); if (npc instanceof Npc) npc.becomes = p.id; break; }
      case "stance": { const being = this.find(p.who); if (being) being.stance = p.stance; break; }
      case "npc_ops": { const npc = this.find({ npc: true, index: p.index }); if (npc instanceof Npc) npc.disabled = p.disabled; break; }
      case "npc_name": { const npc = this.find({ npc: true, index: p.index }); if (npc instanceof Npc) npc.calledName = p.name; break; }
      case "player_ops": this.playerOptions = p.options; break;
      case "animate": this.find(p.who)?.act(p.animation, p.delay * CYCLE_MS); break;
      case "face": { const being = this.find(p.who); if (being) being.watched = p.to[0] ?? null; break; }
      case "face_tile": this.find(p.who)?.faceTile(p.x, p.y); break;
      case "face_angle": this.find(p.who)?.faceAngle(p.angle / ANGLE_UNIT); break;
      case "say": this.find(p.who)?.overhead.say(p.text, this.now); break;
      case "chat": this.find({ npc: false, index: p.index })?.overhead.say(p.text.replace(/[<>]/g, (ch) => (ch === "<" ? "<lt>" : "<gt>")), this.now); break;
      case "graphic": { const being = this.find(p.who); if (p.id < 0) being?.effects.delete(p.slot); else being?.effects.set(p.slot, new Effect(this.configs, p)); break; }
      case "hit": this.find(p.who)?.overhead.hit(p.mark, p.amount, this.now + p.delay, this.now); break;
      case "bar": { const overhead = this.find(p.who)?.overhead; if (p.shown) overhead?.bar(p.bar, p.to, this.now + p.delay); else overhead?.removeBar(p.bar); break; }
      case "map_graphic": {
        const key = `graphic ${p.x},${p.y},${p.plane}`;
        if (p.id < 0) this.tileEffects.delete(key); else this.tileEffects.set(key, { effect: new Effect(this.configs, p, true), x: p.x + 0.5, y: p.y + 0.5, plane: p.plane });
        break;
      }
      case "projectile": { const key = `projectile ${this.made++}`; this.projectiles.set(key, new Projectile(this.configs, p, key)); break; }
      case "ground_items": this.groundItems.receive(p); break;
      case "animate_loc": case "locs": this.movingLocs.receive(p); break;
      case "hint": case "trail": this.arrows.receive(p); break;
      case "map_flag": this.destination.receive(p); break;
    }
  }

  /** Moves everyone on; before the camera is set, which follows the player. */
  move(passedMs: number) {
    this.clock += passedMs;
    for (const being of this.beings.values()) being.move(passedMs, this.find);
  }

  /** Draws everything, after the camera is set, and returns what it drew. */
  draw(passedMs: number): ActorState[] {
    const drawn: ActorState[] = [];
    for (const being of this.beings.values()) {
      drawn.push(...being.draw(passedMs, (model, sequence) => this.world.actors.isLoaded(this.world.actors.modelOf(being.key) ?? model, sequence)));
      if (being.model !== undefined) being.height = this.world.actors.info(being.model)?.height ?? being.height;
    }
    for (const [key, { effect, ...at }] of this.tileEffects) {
      const playing = effect.update(passedMs);
      if (playing === "over") this.tileEffects.delete(key); else if (playing) drawn.push({ key, ...playing, ...at, height: effect.height });
    }
    for (const [key, projectile] of this.projectiles) {
      const flying = projectile.update(passedMs, this.find, this.world);
      if (flying === "over") this.projectiles.delete(key); else if (flying) drawn.push(flying);
    }
    drawn.push(...this.groundItems.draw((x, y, plane) => this.world.itemHeight(x, y, plane)), ...this.movingLocs.draw(this.world.movingLocs(), passedMs, (model, sequence) => this.world.actors.isLoaded(model, sequence)));
    this.hints = this.arrows.places(this.find);
    if (this.me) drawn.push(...this.arrows.draw(this.me, this.hints, (x, y, plane) => this.world.groundHeight(x, y, plane)));
    drawn.push(...this.destination.draw(passedMs));
    this.world.setActors(drawn);
    return drawn;
  }

  private placeOf({ kind, id, x, y }: WalkTarget): Aimed | null {
    const plane = this.me?.plane ?? 0, tile = { x: x + 0.5, y: y + 0.5, plane };
    if (kind === WalkTargetKind.Tile) return tile;
    if (kind === WalkTargetKind.Loc) { const loc = this.world.locAt({ id, x, y }); return loc && { ...loc, plane }; }
    if (kind === WalkTargetKind.Item) { const item = this.groundItems.pile(`${x},${y},${plane}`).find((i) => i.id === id); return { ...tile, model: item && this.groundItems.modelOf(item) }; }
    return this.find({ npc: kind === WalkTargetKind.Npc, index: id }) ?? null;
  }
  private player(index: number, x: number, y: number, plane: number) { return new Player(index, x, y, plane, this.tickMs, this.configs, (model) => this.world.actors.info(model)); }
  private add<B extends Being>(being: B): B { this.beings.set(being.key, being); return being; }
}
