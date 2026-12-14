import type { CombatClass } from "../../rs3-formats/src/itemStats.ts";
import { DIRECTIONS } from "../../rs3-protocol/src/index.ts";
import { abilitiesOnBar } from "./autoBar.ts";
import { abilityOf, BASIC_ATTACK, Kind, type Ability } from "./combat/abilities.ts";
import { chanceAgainst, isReady, misfit, use } from "./combat/attack.ts";
import { attackerOf } from "./combat/aggression.ts";
import { disengage, FIGHT_TICKS, inFight } from "./combat/clock.ts";
import { Hits } from "./combat/hits.ts";
import { loadoutOf, type Loadout } from "./combat/loadout.ts";
import { attack, canHit, LEASH } from "./combat/monsters.ts";
import { recover } from "./combat/recovery.ts";
import { apart, type Tile } from "./actor.ts";
import type { Fighter } from "./content.ts";
import { atHand, beside, canSee, TOO_FAR } from "./errand.ts";
import { Npc, REGENERATION_TICKS, type Fighting } from "./npc.ts";
import type { Player } from "./player.ts";
import type { World } from "./world.ts";

/** Player varps: the NPC that is fought, and 1 for who does not fight back by themselves (client script 9877). */
const NPC_TARGET = 623, NO_RETALIATION = 462;
/** Varbits of the combat settings: how abilities are used, 0 by hand, others by the game; what it leaves to the player, 1 each: basic attacks, and the kinds of ability. DOCUMENTED: config structs 41505 to 41508, 15425 and 49438. */
const MODE = 21685, NO_BASIC_ATTACK = 55115, BY_HAND: Record<number, number> = { [Kind.basic]: 38666, [Kind.enhanced]: 52329, [Kind.threshold]: 38708, [Kind.ultimate]: 38709 };
/** The target's window, the script that fills it, and the client variables with its life points in percent and the chance to hit it in tenths of one. */
const TARGET_PLACE = "1488:4", TARGET_WINDOW = 1490, SHOW_TARGET = 82, TARGET_HEALTH = 2059, HIT_CHANCE = 7158;
/** What the script gets in place of the weakness at the first blow of a fight, when the window is opened again. CAPTURE_VERIFIED: D20. */
const FIGHTING = [-1, -1, -1, 1];
/** The picture of each weakness there: air, water, earth, fire, stab, slash, crush, arrows, bolts, thrown (numbered from 1). */
const WEAKNESS_PICTURES = [14364, 14365, 14366, 14367, 240, 234, 256, 14405, 14370, 251];

/** An NPC turns to a player so many ticks after their attack, also when an arrow or a spell is still on its way. MEASURED: T688, T728, F274. */
const TURNS_AFTER = 1;
/** It strikes back so many ticks after the blow. MEASURED for goblins that a guard hits (F145 to F147, and all others). UNRESOLVED: at a player; here as long after it has turned to them. */
const STRIKES_BACK = 2;

/** Fights of players and NPCs: who fights whom, and whose turn it is. What an attack does is in `combat/`. */
export class Combat {
  private readonly world: World;
  private readonly hits: Hits;

  constructor(world: World) {
    this.world = world;
    this.hits = new Hits(world, {
      hurt: (npc, by) => { this.tellFighters(npc); this.anger(npc, by); },
      over: (npc) => { for (const p of world.online) { if (p.enemy === npc) this.stop(p); if (p.target === npc) this.forget(p); } },
    });
  }

  /** Whether a player can hit an NPC from a tile. */
  inReach(player: Player, npc: Npc, x = player.x, y = player.y, { style, range } = loadoutOf(player)) {
    const { map } = this.world.ground, from = { x, y, plane: player.plane }, away = apart(from, npc);
    if (style === "melee" && atHand(map, from, npc)) return true;
    return away > 0 && away <= range && canSee(map, from, npc);
  }

  /** The steps that bring a player in reach. MEASURED: who runs takes whole steps, though one tile would do (T726, F277, F279); not where that would lose the target behind a corner again. */
  wayTo(player: Player, npc: Npc, loadout = loadoutOf(player)) {
    const { world } = this, { map } = world.ground, way = world.route(player, npc.x, npc.y, (x, y) => this.inReach(player, npc, x, y, loadout));
    if (!player.run || way.length % 2 === 0) return way;
    const after = (from: Tile, steps: number[]) => steps.reduce((at, d) => ({ ...at, x: at.x + DIRECTIONS[d][0], y: at.y + DIRECTIONS[d][1] }), from);
    const end = after({ x: player.x, y: player.y, plane: player.plane }, way), on = world.route(end, npc.x, npc.y, (x, y) => beside(map, x, y, npc)).slice(0, 1), last = after(end, on);
    return this.inReach(player, npc, last.x, last.y, loadout) ? [...way, ...on] : way;
  }

  /** The player starts fighting; the first attack comes a tick later (T686, T726, F272), or when the weapon is ready. */
  start(player: Player, npc: Npc) {
    const fighter = this.world.content.fighters.get(npc.type);
    if (npc.stats.lifePoints === undefined) { player.message("Nothing interesting happens."); return; } // nobody knows how much it can take
    if (fighter?.mayAttack && !fighter.mayAttack(player, npc)) return;
    player.enemy = player.target = npc;
    player.attacksAt = Math.max(player.attacksAt, this.world.now + 1);
    player.face(npc);
    player.vars.set(NPC_TARGET, npc.who.index);
    player.send({ type: "target", who: [npc.who] });
    this.tellLife(player, npc);
    this.showTarget(player, npc, [WEAKNESS_PICTURES[npc.stats.weakness - 1] ?? 0, 30, 30, 0]);
  }
  private showTarget(player: Player, npc: Npc, more: number[]) {
    const { screen } = player;
    screen.open(TARGET_PLACE, TARGET_WINDOW);
    screen.script(SHOW_TARGET, npc.name || (this.world.shownNpc(player, npc)?.config.name ?? ""), npc.stats.level, ...more);
  }

  private tellFighters(npc: Npc) { for (const p of this.world.online) if (p.target === npc) this.tellLife(p, npc); }
  private tellLife(player: Player, npc: Npc) {
    const most = npc.stats.lifePoints!;
    player.vars.setClient(TARGET_HEALTH, Math.floor((100 * npc.lifePoints) / most));
    player.send({ type: "npc_life", index: npc.who.index, now: npc.lifePoints, most });
  }

  /** The player leaves it: what is in the air still lands. They see who it was until the fight is over (combat/clock.ts). */
  stop(player: Player) {
    player.enemy = player.focus.queued = player.focus.channel = null;
    player.face(null);
    if (!inFight(player, this.world.now)) this.forget(player);
  }
  private forget(player: Player) {
    player.target = null;
    player.vars.set(NPC_TARGET, -1);
    player.send({ type: "target", who: [] });
    player.screen.close(TARGET_PLACE);
  }

  /** The player picks an ability, on the action bar or in a book: it is used as soon as it can be. */
  pick(player: Player, struct: number) {
    if (!player.enemy) { player.message("You don't have a target."); return; }
    const ability = abilityOf(this.world.data, struct);
    if (!ability) { player.message("That ability can't be used here yet."); return; }
    if (ability.kind === Kind.attack && this.byItself(player)) return; // it goes on anyway
    const why = misfit(player, loadoutOf(player), ability);
    if (why) player.message(why); else player.focus.queued = ability;
  }

  /** Before anyone moves: NPCs see whether their fight goes on, those that hunt or attack players look around, and blows land. MEASURED: F143, F145, F162, D120. */
  begin() {
    const { world } = this, { content, npcs, now, online } = world;
    for (const npc of npcs.awake) {
      if (npc.hidden || npc.dying) continue;
      const { hunts, keepsWounds } = content.fighters.get(npc.type) ?? {};
      if (npc.enemy && this.isOver(npc, npc.enemy, !!hunts)) this.calm(npc, hunts?.every);
      if (now - npc.fought >= FIGHT_TICKS && npc.fought > -Infinity && !npc.enemy) this.rest(npc, !!keepsWounds);
      if (hunts && !npc.enemy && now >= npc.huntsAt) this.hunt(npc, hunts);
    }
    for (const player of online) {
      const npc = attackerOf(player);
      if (npc) this.assault(npc, player);
    }
    this.hits.tick();
  }

  /**
   * An NPC fights until the other one falls or is gone, until nothing has come of it for a while, or until who left it alone
   * is too far off (D49 to D54). One that stays in its place does until they step away.
   */
  private isOver(npc: Npc, enemy: Fighting, stays: boolean) {
    const { online, now, ground: { map } } = this.world;
    if (enemy.lifePoints <= 0 || enemy.plane !== npc.plane || (enemy instanceof Npc ? enemy.hidden : !online.includes(enemy))) return true;
    if (stays) return !canHit(map, npc, enemy);
    return now - npc.fought >= FIGHT_TICKS || (!npc.flight && enemy.enemy !== npc && apart(npc, enemy) > LEASH);
  }
  /**
   * It looks away, but still walks to where it last saw them (D54 to D56). [I]: it does not go for a player again whom it could
   * not get at all that time, e.g. across water, or it would do so for ever and keep the others from them.
   */
  private calm(npc: Npc, rest = 0) {
    if (npc.enemy && !(npc.enemy instanceof Npc) && this.world.now - npc.fought >= FIGHT_TICKS) npc.baulked = npc.enemy.settled;
    npc.enemy = npc.flight = null;
    npc.face(null);
    npc.huntsAt = this.world.now + rest;
  }
  /** The fight is long over: it is as it was before. CAPTURE_VERIFIED: all its life in one tick, and it walks about again (D63). */
  private rest(npc: Npc, keepsWounds: boolean) {
    npc.fought = -Infinity;
    npc.cursed = null;
    npc.blows = 0;
    npc.goal = npc.wanders ? null : npc.spawn;
    if (keepsWounds || npc.lifePoints >= (npc.stats.lifePoints ?? 0)) return; // none: it gave up, and is something else now
    npc.lifePoints = npc.stats.lifePoints!;
    this.tellFighters(npc);
  }
  /** An NPC goes for a player by itself: it looks and strikes in one tick (D120), or walks up to them. */
  private assault(npc: Npc, player: Player) {
    const { world } = this;
    npc.enemy = player;
    npc.fought = world.now;
    npc.face(player);
    if (attack(npc, player, world, this.hits)) this.fightBack(player, npc);
  }
  /** MEASURED: it strikes in the tick in which it sees its prey, which may be walking on already (12 of 12). */
  private hunt(npc: Npc, { prey, every }: NonNullable<Fighter["hunts"]>) {
    const { world } = this, found = [...world.npcs.around(npc, LEASH)].find((n) => prey.includes(n.type) && !n.hidden && !n.dying && canHit(world.ground.map, npc, n));
    npc.huntsAt = world.now + every;
    if (!found) return;
    npc.enemy = found;
    npc.face(found);
    attack(npc, found, world, this.hits);
  }

  tick() {
    const { world, hits } = this, { online, now, npcs } = world;
    for (const player of online) {
      if (player.enemy) this.fight(player, player.enemy);
      disengage(player);
      if (player.target && !player.enemy && !inFight(player, now)) this.forget(player);
      recover(player, now);
    }
    for (const npc of npcs.awake) {
      if (npc.hidden || npc.dying) continue;
      const { enemy } = npc;
      if (enemy && attack(npc, enemy, world, hits) && !(enemy instanceof Npc)) this.fightBack(enemy, npc);
      if (now % REGENERATION_TICKS === 0 && npc.lifePoints < (npc.stats.lifePoints ?? 0)) { npc.lifePoints++; this.tellFighters(npc); }
    }
  }

  /** The player goes after who they fight, before this tick's attack: they run and strike in one tick (F279). */
  approach(player: Player, npc: Npc) {
    const loadout = loadoutOf(player), { focus } = player;
    player.route = [];
    if (npc.hidden || npc.dying || this.inReach(player, npc, player.x, player.y, loadout)) return;
    if (!focus.channel?.moves) focus.channel = null;
    player.route = this.wayTo(player, npc, loadout);
    if (!player.route.length) { player.message(TOO_FAR); this.stop(player); }
  }

  private fight(player: Player, npc: Npc) {
    if (npc.hidden || npc.dying) { this.stop(player); return; }
    const loadout = loadoutOf(player);
    if (this.world.now < player.attacksAt || !this.inReach(player, npc, player.x, player.y, loadout)) return;
    const ability = this.next(player, loadout);
    if (!ability) return;
    player.vars.setClient(HIT_CHANCE, Math.round(chanceAgainst(npc, loadout) * 10));
    const first = !inFight(player, this.world.now);
    const refused = use(player, npc, ability, loadout, this.hits);
    if (refused) { player.message(refused); this.stop(player); return; }
    if (first) this.showTarget(player, npc, FIGHTING);
    this.hits.later(TURNS_AFTER, npc, () => this.anger(npc, player));
  }

  private byItself({ vars }: Player) { return vars.bit(NO_BASIC_ATTACK) === 0 || vars.bit(MODE) > 0; }

  /**
   * What the player does now: what they picked, if it has rested and there is adrenaline for it; else the first ability
   * of the bar that can be used, if the game picks for them (Revolution, wiki revision 37335337); else a basic attack.
   * Nobody but the player ends a channelled ability.
   */
  private next(player: Player, loadout: Loadout): Ability | undefined {
    const { focus, vars } = player, { data, now } = this.world, { queued } = focus;
    if (queued && misfit(player, loadout, queued)) focus.queued = null;
    else if (queued && isReady(player, queued)) { focus.queued = null; return queued; }
    if (focus.channel && now < focus.channel.until) return undefined;
    if (vars.bit(MODE) > 0) {
      const fits = (a: Ability | undefined): a is Ability => !!a && a.kind !== Kind.attack && !a.byHand && !vars.bit(BY_HAND[a.kind]) && !misfit(player, loadout, a) && isReady(player, a);
      const first = abilitiesOnBar(player).map((struct) => (struct ? abilityOf(data, struct) : undefined)).find(fits);
      if (first) return first;
    }
    return this.byItself(player) ? this.basic(loadout.style) : undefined;
  }
  private basic(style: CombatClass) {
    const ability = abilityOf(this.world.data, BASIC_ATTACK[style]);
    if (!ability) throw new Error(`no basic attack for ${style}`);
    return ability;
  }

  /** Harm from anything that is no fight, e.g. who catches a thief. */
  harm(player: Player, amount: number) { this.hits.harm(player, amount); }
  /** Ends a death at once, for who leaves or enters. */
  wake(player: Player) { this.hits.wake(player); }

  /** Sends an NPC at someone, e.g. one that attacks as soon as it is there. It fights as long as any other does. */
  provoke(npc: Npc, enemy: Fighting) {
    npc.enemy = enemy;
    npc.fought = this.world.now;
    npc.attacksAt = Math.max(npc.attacksAt, this.world.now + STRIKES_BACK);
    npc.face(enemy);
  }
  /** An NPC that fights nobody goes for who hits it; one that hunts picks its fights itself. */
  private anger(npc: Npc, by: Fighting) {
    if (npc.enemy || npc.busy || this.world.content.fighters.get(npc.type)?.hunts) return;
    this.provoke(npc, by);
    const { x, y, plane } = npc;
    if (apart(npc.home, by) > LEASH) npc.flight = { from: { x: by.x, y: by.y, plane }, over: { x, y, plane } };
  }
  /** A player who is hit and does nothing fights back, unless they chose not to. [I]: who works lets go of it for that, but nobody leaves a conversation or a scene. */
  private fightBack(player: Player, npc: Npc) {
    if (player.enemy || player.trade || player.locked || player.scripts.running && !player.working || player.route.length || player.lifePoints <= 0 || player.vars.get(NO_RETALIATION) === 1) return;
    if (player.working) player.interrupt();
    this.start(player, npc);
  }
}
