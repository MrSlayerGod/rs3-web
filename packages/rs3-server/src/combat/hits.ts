import { RS3_SKILLS, type CombatClass } from "../../../rs3-formats/src/itemStats.ts";
import { defended } from "../../../rs3-mechanics/src/combat.ts";
import { between } from "../../../rs3-mechanics/src/maths.ts";
import type { Actor } from "../actor.ts";
import { Npc, type Fighting } from "../npc.ts";
import { applying } from "../parts.ts";
import type { Player } from "../player.ts";
import type { World } from "../world.ts";
import { barOf, LIFE_BAR, markOf } from "./marks.ts";
import { painSound, playerDeath, playerPain } from "./noises.ts";
import { reward, type Damage } from "./rewards.ts";
import { GLOBAL_COOLDOWN } from "./stats.ts";
import { PROTECTION, shielded, stopPraying } from "../prayers.ts";
import { disengage } from "./clock.ts";
import { loot } from "./loot.ts";
import { monsterAnimation } from "./monsters.ts";

/** Ticks someone takes to fall, and an NPC until it is back when content doesn't say. */
const DEATH_TICKS = 3, RESPAWN_TICKS = 50;
/** UNRESOLVED: the mark of harm that has no style; the one of a melee hit here. */
const HARM = 133;
const ALL_OPTIONS = 0xff;
/**
 * How a player falls by what killed them, each 3.6 seconds long; how long they lie there; and the jingle. CAPTURE_VERIFIED
 * for magic, and the times: D154 to D159. DERIVED: the others, by their names in the cache, and that arrows kill as points do.
 */
const FALLS: Record<CombatClass, number> = { melee: 17991, ranged: 17984, magic: 17985, necromancy: 17985 }, LIES = 5, DEATH_JINGLE = 27656;
/** Slots of graphics that end with the player: what a fight left on them (D154). */
const FIGHT_GRAPHICS = [1, 3, 8];
/** What is seen on who is hit and on who is missed: anywhere between these heights, turned any way. MEASURED: 32 of them. */
const BLOOD = 3465, SPARK = 3466, LOWEST = 53, HIGHEST = 149, TURNS = 8;

/** Damage: on its way, landing, and what comes of it. */
export class Hits {
  private readonly world: World;
  private waiting: { at: number; who: Fighting; land(): void }[] = [];
  private readonly dealt = new Map<Npc, Damage>();
  /** told when an NPC is hit, or dead */
  private readonly told: { hurt(npc: Npc, by: Fighting): void; over(npc: Npc): void };

  constructor(world: World, told: Hits["told"]) { this.world = world; this.told = told; }

  /** Does something in a fight some ticks later, unless this one is no longer there. */
  later(ticks: number, who: Fighting, land: () => void) { this.waiting.push({ at: this.world.now + ticks, who, land }); }
  tick() {
    const { now, online } = this.world;
    for (const p of online) if (p.lifePoints <= 0 && now >= p.wakesAt) this.wake(p);
    const landing = this.waiting.filter((h) => h.at <= now);
    this.waiting = this.waiting.filter((h) => h.at > now);
    const isThere = (who: Fighting) => (who instanceof Npc ? !who.hidden : online.includes(who));
    for (const { who, land } of landing) if (isThere(who)) land();
    for (const [npc, by] of this.dealt) if (npc.hidden || npc.lifePoints === npc.stats.lifePoints) this.dealt.delete(npc); else for (const who of by.keys()) if (!(who instanceof Npc || online.includes(who))) by.delete(who);
  }

  /** A hit on an NPC lands. Damage beyond the life points an NPC has left does not count (CAPTURE_VERIFIED: 44 at T700, 24 at T738, 50 at T932). */
  hurt(by: Fighting, npc: Npc, o: { style: CombatClass; damage: number; critical: boolean }) {
    if (npc.hidden || npc.lifePoints <= 0) return;
    const damage = Math.min(o.damage, npc.lifePoints), share = damage / npc.lifePoints, { flinch, sounds } = this.world.content.fighters.get(npc.type) ?? {};
    const all: Damage = this.dealt.get(npc) ?? new Map(), styles = all.get(by) ?? new Map<CombatClass, number>();
    this.dealt.set(npc, all.set(by, styles.set(o.style, (styles.get(o.style) ?? 0) + damage)));
    npc.lifePoints -= damage;
    this.show(npc, by, markOf(o.style, o.critical, damage), damage, npc.stats.lifePoints!);
    if (npc.lifePoints === 0) { this.die(npc); return; }
    const flinches = monsterAnimation(npc.type, "flinch", flinch);
    if (flinches !== undefined) npc.animate(flinches);
    if (damage && sounds) painSound(npc, by, sounds, share, this.world.random);
    this.told.hurt(npc, by);
  }

  /** A blow that has landed, as everyone sees it. */
  private show(on: Actor, by: Actor, mark: ReturnType<typeof markOf>, damage: number, most: number) {
    const { random } = this.world;
    on.hitBy(by, mark, damage);
    on.bar(LIFE_BAR, barOf(on.lifePoints, most));
    if (on.lifePoints > 0 || !(on instanceof Npc)) on.graphic(damage ? BLOOD : SPARK, { height: between(LOWEST, HIGHEST, random), rotation: between(0, TURNS - 1, random) });
  }

  private die(npc: Npc) {
    const { content, groundItems, npcs } = this.world, fighter = content.fighters.get(npc.type);
    npc.bar(LIFE_BAR, null);
    npc.graphic(-1);
    npc.disable(ALL_OPTIONS);
    const death = monsterAnimation(npc.type, "death", fighter?.death);
    if (death !== undefined) npc.animate(death);
    fighter?.falling?.(npc);
    npc.face(null);
    npc.enemy = npc.goal = null;
    const dealt: Damage = this.dealt.get(npc) ?? new Map(), fought = this.world.online.filter((p) => dealt.has(p) || p.enemy === npc);
    this.told.over(npc);
    this.dealt.delete(npc);
    const { yields } = fighter ?? {}, won = yields === undefined ? reward(npc, dealt) : undefined;
    this.world.after(fighter?.falls ?? DEATH_TICKS, () => {
      const winner = yields === undefined ? won : reward(npc, dealt); // MEASURED: who gives up pays only then
      if (winner) {
        if (fighter?.drops !== undefined || content.drops.has(npc.type)) {
          for (const { item, amount = 1, chance = 1 } of applying([...fighter?.drops ?? [], ...content.drops.get(npc.type) ?? []], winner)) if (this.world.random() < chance) groundItems.drop({ id: item, amount }, npc, winner);
        } else for (const item of loot(npc.type, winner, this.world.random)) groundItems.drop(item, npc, winner);
      }
      if (yields !== undefined) { npc.become(yields); npc.lifePoints = npc.stats.lifePoints ?? 1; npc.disable(0); } else if (npc.owner) npcs.remove(npc); else npcs.hide(npc, fighter?.respawn ?? RESPAWN_TICKS); // a script put it there for one player, once
      for (const p of this.world.online) if (fought.includes(p)) content.emit("npcDeath", p, npc, p === winner);
    });
  }

  /** An NPC's hit lands. `block` is the animation of who does not strike in that very tick (F286: it plays one tick after a cast). */
  hurtPlayer(player: Player, npc: Npc, o: { style: CombatClass; damage: number; block: number | undefined }) {
    if (player.lifePoints <= 0) return;
    const { world: { now, random } } = this, before = player.lifePoints;
    const weakened = Math.floor(defended(o.damage, player.skills.level("defence")) * (shielded(player, o.style) ? 1 - PROTECTION : 1));
    const damage = Math.min(before, Math.max(Math.min(1, o.damage), weakened)); // or a blow of 1 would look like a miss
    player.setLifePoints(player.lifePoints - damage);
    this.show(player, npc, markOf(o.style, false, damage), damage, player.maxLifePoints);
    playerPain(player, npc, damage / before, random);
    if (player.lifePoints === 0) this.fall(player, npc, o.style);
    else if (o.block !== undefined && now !== player.attacksAt - GLOBAL_COOLDOWN) player.animate(o.block);
  }

  /** Harm from anything that is no fight, e.g. who catches a thief. Nothing protects from it. */
  harm(player: Player, amount: number) {
    if (player.lifePoints <= 0) return;
    const damage = Math.min(player.lifePoints, amount);
    player.setLifePoints(player.lifePoints - damage);
    player.hit(HARM, damage);
    player.bar(LIFE_BAR, barOf(player.lifePoints, player.maxLifePoints));
    if (player.lifePoints === 0) this.fall(player, player, "melee");
  }

  /** No script, which something else could end: whatever comes, they wake; who leaves meanwhile does so at once. */
  private fall(player: Player, by: Actor, style: CombatClass) {
    player.interrupt();
    playerDeath(player, by, this.world.random);
    player.jingle(DEATH_JINGLE);
    for (const slot of FIGHT_GRAPHICS) player.graphic(-1, { slot });
    player.animate(FALLS[style]);
    player.locked = "everything";
    player.wakesAt = this.world.now + LIES;
  }

  /**
   * The dead stand up again, as content says where and with what (`game.safeDeath`, `game.onWake`): all in one tick, as
   * recorded (D159). Also for who leaves before that, and for who enters and was saved while they lay there, as when the server stopped.
   */
  wake(player: Player) {
    const { world } = this;
    player.interrupt();
    player.locked = false;
    player.wakesAt = 0;
    player.message("Oh dear, you are dead!");
    const to = world.content.placeOfWaking(player) ?? world.spawn;
    disengage(player, true);
    player.setLifePoints(player.maxLifePoints);
    stopPraying(player);
    player.restorePrayer();
    for (const skill of RS3_SKILLS) player.skills.restore(skill, Infinity);
    world.teleport(player, to);
    player.animate(-1);
    player.bar(LIFE_BAR, null);
    world.content.emit("death", player);
  }
}
