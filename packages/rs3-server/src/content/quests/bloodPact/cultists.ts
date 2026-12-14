import { canHit } from "../../../combat/monsters.ts";
import { apart, type Tile } from "../../../actor.ts";
import type { Blow, Content } from "../../../content.ts";
import type { Npc } from "../../../npc.ts";
import type { Player } from "../../../player.ts";
import type { Quest } from "../../../quests.ts";
import { runOf, Stage, type Loot, type Run } from "./run.ts";

/** One of the three who made the pact. CAPTURE_VERIFIED but for `dies` (names in the cache) and what Kayle does. */
export interface Cultist {
  /** as one fights them, and as one talks to them afterwards */
  foe: number; down: number;
  at: Tile & { angle: number };
  stance: { fights: number; down: number };
  stands: number; dies: number;
  /** the stages when they are beaten and when they are gone, and the varbit that says they were killed */
  beaten: number; gone: number; killed: number;
  loot: readonly Loot[];
}
export const BOW = 15597, STAFF = 15598, SWORD = 15596, SECOND_SWORD = 30053, ARROW = 882, AIR_RUNE = 556;
export const WEAPONS = [BOW, STAFF, SWORD, SECOND_SWORD];
export const Kayle: Cultist = {
  foe: 9628, down: 9629, at: { x: 3877, y: 5543, plane: 1, angle: 0 }, stance: { fights: 2691, down: 1707 }, stands: 12856, dies: 12880,
  beaten: Stage.kayle, gone: Stage.kayleGone, killed: 10827, loot: [[BOW, 1, { x: 3877, y: 5543, plane: 1 }], [ARROW, 100, { x: 3877, y: 5542, plane: 1 }]],
};
export const Caitlin: Cultist = {
  foe: 9626, down: 9627, at: { x: 3863, y: 5539, plane: 1, angle: 12288 }, stance: { fights: 2689, down: 1708 }, stands: 12854, dies: 12882,
  beaten: Stage.caitlin, gone: Stage.caitlinGone, killed: 10828, loot: [[STAFF, 1, { x: 3863, y: 5539, plane: 1 }], [AIR_RUNE, 100, { x: 3863, y: 5540, plane: 1 }]],
};
const REESE_FALLS = { x: 3865, y: 5538, plane: 0 };
export const Reese: Cultist = {
  foe: 9624, down: 9625, at: { ...REESE_FALLS, angle: 4096 }, stance: { fights: 2687, down: 1709 }, stands: 12852, dies: 12878,
  beaten: Stage.reeseDown, gone: Stage.reeseGone, killed: 10829, loot: [[SWORD, 1, REESE_FALLS], [SECOND_SWORD, 1, REESE_FALLS]],
};
export const CULTISTS = [Kayle, Caitlin, Reese];
/** Reese as he waits for the others, beside the prisoner. */
export const REESE_WAITS = { id: 9623, x: 3869, y: 5536, plane: 0, angle: 4096 }, PRISONER_STANDS = { x: 3869, y: 5535, plane: 0, angle: 4096 };
export const NURN_RISES = 33030, NURN = 33031, SKELETON = 33032;

// --- their blows, in the order of the recording. The damage is what was seen, and a little around it

const FAR = 15;
/** UNRESOLVED: his damage and the arrow's time. He shot at Xenia only, as the recorded player stood out of his reach; and the wiki names a stronger shot that nobody recorded. */
const SHOT: Blow = { animation: 37462, flies: [{ id: 10, start: 41, end: 60, fromHeight: 163, toHeight: 146, angle: 15, progress: 11 }], hits: [{ after: 2, damage: [20, 30] }] };
const FIRE: Blow = { animation: 37280, flies: [{ id: 8946, start: 40, end: 60, fromHeight: 148, toHeight: 128, progress: 0 }], lands: [{ graphic: 8947, slot: 128, height: 128 }], hits: [{ after: 2, damage: [30, 35] }] };
const WAVE: Blow = { animation: 36641, graphic: { id: 9008 }, flies: [{ id: 9010, start: 30, end: 60, fromHeight: 148, toHeight: 128, progress: 90 }], lands: [{ graphic: 9009, slot: 128, height: 128 }], hits: [{ after: 2, damage: [56, 64] }] };
const WILD = { id: 8966, start: 30, end: 60, fromHeight: 148, toHeight: 128, progress: 90 };
const WILD_MAGIC: Blow = { animation: 37365, flies: [WILD, WILD], lands: [{ graphic: 8967, slot: 128, height: 128 }, { graphic: 8967, slot: 129, height: 128 }], hits: [{ after: 2, damage: [50, 60] }, { after: 2, damage: [50, 60] }] };
const slash = (animation: number): Blow => ({ animation, hits: [{ after: 1, damage: [25, 33] }] });
const SLASHES = [slash(37384), slash(37385)];
const DECIMATE: Blow = { animation: 37388, hits: [{ after: 1, damage: [14, 18] }, { after: 1, damage: [14, 18] }] };
const ASSAULT: Blow = { animation: 18577, graphic: { id: 3477 }, hits: [1, 3, 5, 7].map((after) => ({ after, damage: [40, 45] })), ticks: 10 };
const bolt = (animation: number, flies: number, lands: number, damage: readonly [number, number] = [22, 27]): Blow => ({ animation, graphic: { id: flies, slot: 1 }, lands: [{ graphic: lands, slot: 128, height: 128 }], hits: [{ after: 2, damage }] });
const BOLTS = [bolt(35449, 7853, 7854), bolt(35454, 8404, 8405)], FINGER_OF_DEATH = bolt(35458, 7861, 7862, [38, 42]);
const CLAW: Blow = { animation: 35204, hits: [{ after: 2, damage: [15, 35] }] };
const oneOf = (blows: readonly Blow[], random: () => number) => blows[Math.floor(random() * blows.length)];
/** Each fourth and each eighth blow is a stronger one. */
const inEights = (usual: (random: () => number) => Blow, fourth: Blow, eighth: Blow) => (before: number, random: () => number) => (before % 8 === 3 ? fourth : before % 8 === 7 ? eighth : usual(random));

const Gone = { shout: "Not... again...", stance: 4703, graphic: 9516, animation: 17991 }, BONES_FALL = { animation: 35205, graphic: 7811, ticks: 3 }, ALL_OPTIONS = 0xff;

/** What is heard of them [C]: the three cry out when they are hurt, the skeleton as it strikes, and more often than not that is this silence. */
const SILENT = 2901, RATTLES = [4373, 4377, 4385, 4388, ...Array<number>(6).fill(SILENT)]; // 10 of its 17 blows were silent
const Hurt = {
  kayle: [2143, 2148, 2149, 2153, 2156, 2163, 2165, 2173, 2179, 2180, 2181, 2183, 2186, 2188, 2191, 2193, 2200],
  caitlin: [2366, 2371, 2372, 2377, 2382, 2387, 2392, 2397, 2398, 2401],
  reese: [2142, 2144, 2145, 2147, 2156, 2160, 2171, 2176, 2184, 2191, 2195],
};

export function cultists(game: Content) {
  const cry = (id: number) => (npc: Npc) => npc.noise({ id, range: FAR });
  game.fighter(Kayle.foe, { flinch: 18295, rooted: true, lifePoints: 700, blow: () => SHOT, death: 12855, falls: 5, falling: cry(2161), sounds: { hurt: Hurt.kayle }, yields: Kayle.down }); // 750 in the wiki, 700 seen
  game.fighter(Caitlin.foe, { rooted: true, lifePoints: 750, blow: inEights(() => FIRE, WAVE, WILD_MAGIC), death: 12853, falls: 3, falling: cry(2362), sounds: { hurt: Hurt.caitlin }, yields: Caitlin.down });
  game.fighter(Reese.foe, { flinch: 18294, lifePoints: 750, blow: inEights((random) => oneOf(SLASHES, random), DECIMATE, ASSAULT), death: 12851, falls: 4, falling: cry(2169), sounds: { hurt: Hurt.reese }, yields: Reese.down });
  game.fighter(NURN, {
    rooted: true, lifePoints: 750, death: Gone.animation, falls: 2,
    blow: (before, random) => (before && before % 6 === 0 ? FINGER_OF_DEATH : oneOf(BOLTS, random)),
    falling(npc) {
      npc.takeStance(Gone.stance);
      npc.graphic(Gone.graphic);
      npc.shout(Gone.shout);
      if (npc.owner) for (const skeleton of npc.owner.world.npcs.all) if (skeleton.type === SKELETON && skeleton.owner === npc.owner) crumble(skeleton, npc.owner);
    },
  });
  game.fighter(SKELETON, { lifePoints: 250, flinch: 35224, blow: () => CLAW, sounds: { attack: RATTLES, hurt: [SILENT] }, death: BONES_FALL.animation, falls: BONES_FALL.ticks });
}

/** It goes with who called it. In the recording it fell apart at once and still struck for six ticks, which looks like a slip. */
function crumble(skeleton: Npc, { world }: Player) {
  if (skeleton.dying) return;
  skeleton.enemy = null;
  skeleton.disable(ALL_OPTIONS);
  skeleton.face(null);
  skeleton.animate(BONES_FALL.animation);
  skeleton.graphic(BONES_FALL.graphic);
  world.after(BONES_FALL.ticks, () => world.npcs.remove(skeleton));
}

/** Someone who only stood there fights from now on. */
export function arm(npc: Npc, foe: number) { npc.become(foe); npc.lifePoints = npc.stats.lifePoints ?? 1; }

const THREAT: Partial<Record<number, string>> = { [Caitlin.foe]: "Another meddler! You will burn for this!" };
/** Those who still fight go for the player as soon as they can: who never leaves their place when they can hit, the others when they are near. */
export function rouse(player: Player, run: Run | undefined = runOf(player)) {
  const { world } = player;
  if (!run || player.locked || player.lifePoints <= 0) return;
  for (const foe of run.foes) {
    const fighter = world.content.fighters.get(foe.type);
    if (!fighter || foe.enemy || foe.dying || foe.disabled || !(fighter.rooted ? canHit(world.ground.map, foe, player) : apart(foe, player) <= SEES)) continue;
    const stance = CULTISTS.find((c) => c.foe === foe.type)?.stance.fights, threat = THREAT[foe.type];
    if (stance !== undefined) foe.takeStance(stance);
    if (threat && !foe.blows) foe.shout(threat);
    world.combat.provoke(foe, player);
  }
}
const SEES = 8;

/** Whom of the three the player killed. */
export const killed = (player: Player, ...who: Cultist[]) => who.filter((c) => player.vars.bit(c.killed)).length;
export const isBeaten = (quest: Quest, player: Player, who: Cultist) => quest.stage(player) === who.beaten || (who === Caitlin && quest.stage(player) === Stage.gates);
