import type { PlacedLoc } from "../../../../../rs3-collision/src/walkMap.ts";
import type { Tile } from "../../../actor.ts";
import type { Content } from "../../../content.ts";
import type { Npc } from "../../../npc.ts";
import type { Player, Speaker } from "../../../player.ts";
import type { Quest } from "../../../quests.ts";
import { endFade, fade, SILENCE, travel } from "../../cutscene.ts";
import { arm, Caitlin, cultists, CULTISTS, Kayle, killed, NURN, NURN_RISES, PRISONER_STANDS, Reese, REESE_WAITS, rouse, SKELETON, WEAPONS, type Cultist } from "./cultists.ts";
import { begin, behindBlack, ENTRANCE, ILONA_OUTSIDE, leave, Music, playBelow, PRISONER, put, putFoe, refuse, runOf, Stage, XENIA, XENIA_HURT, XENIA_OUTSIDE, type Run } from "./run.ts";
import { OUT_OF_SIGHT, reeseWaits, theyPassBy, Tomb, tombBreaks } from "./scenes.ts";
import { WORDS } from "./words.ts";
import { advise, armBy, armed, reply, tendTo } from "./xenia.ts";

const ARRIVAL = { x: 3877, y: 5526, plane: 1 }, BEYOND_STAIRS = { x: 3877, y: 5528, plane: 1 };
const ENTRANCE_STAIRS = 48797, WAY_OUT = 48798, STAIRS_DOWN = 48678, STAIRS_UP = 48677, WINCH = 48791, INSCRIPTION = 48681;
/** What the map has not, because it is as after the quest: where it goes, and what stands there instead [C]. */
const DOOR = { id: 88240, x: 3872, y: 5543, plane: 1, rotation: 1 }, GATE = 48792, GATES = [3862, 3870].map((x) => ({ id: GATE, x, y: 5531, plane: 1, rotation: 2 })), TOMB = { x: 3865, y: 5524, plane: 0 };
const Opens = { door: 12886, gate: 12888, winch: 12905 }, AtWinch = { reaches: 22558, turns: 22557, leaves: 22559 };
/** Kayle's arrow flies as soon as somebody comes this far north [C]. */
const IN_SIGHT = 5532;
const XENIA_WAITS = { x: 3876, y: 5529, plane: 1, angle: 8192 };
/** Where she comes up to after a fight, and from where [C]. */
const XENIA_COMES = new Map<Cultist, { from: Tile; to: Tile }>([[Kayle, { from: { x: 3877, y: 5538, plane: 1 }, to: { x: 3877, y: 5541, plane: 1 } }], [Caitlin, { from: { x: 3862, y: 5533, plane: 1 }, to: { x: 3863, y: 5537, plane: 1 } }]]);
/** Varbit: how many fights she has talked about. */
const TALKED = 10841;
/** The lower catacombs are beyond the tomb, and there is a second way to them beside the entrance. The ends are from the map; where one lands is [I]. */
const BELOW = { stairs: 48683, arrival: { x: 3972, y: 5565, plane: 0 } }, SHORTCUT = { down: 48680, up: 48679, top: { x: 3875, y: 5527, plane: 1 }, bottom: { x: 3869, y: 5524, plane: 0 } }, BESIDE_TOMB = { x: 3868, y: 5524, plane: 0 };
/** Those the recording had there were its own player's, and stand in the spawn files with the rest. */
const SQUARE = { x: 60, y: 86 };

/** `finale` is what Xenia says when the prisoner is safe. */
export function dungeon(game: Content, quest: Quest, finale: (player: Player, xenia: Speaker) => Promise<void>) {
  cultists(game);
  game.onStart(({ npcs, ground }) => {
    const theirs = [XENIA, XENIA_HURT, PRISONER, REESE_WAITS.id, NURN_RISES, SKELETON, 9637, 9638, 9639, 9640, ...CULTISTS.flatMap(({ foe, down }) => [foe, down])];
    for (const npc of npcs.all) if (npc.x >> 6 === SQUARE.x && npc.y >> 6 === SQUARE.y && theirs.includes(npc.type)) npcs.remove(npc);
    void ground.loadConfigs?.([DOOR.id, GATE, Tomb.whole, Tomb.breaking]);
  });

  // --- in and out

  /** Into a copy of the catacombs that is as the stage says. */
  async function descend(player: Player) {
    const { world } = player, first = quest.at(player, Stage.begun);
    let run: Run | undefined;
    await player.uninterrupted(() => player.tidyAfter(async () => {
      fade(player, -3);
      await player.delay(3);
      const place = world.instances.enter(player, first ? OUT_OF_SIGHT : ARRIVAL, ENTRANCE);
      if (!place) return;
      run = begin(player, place);
      await player.until(() => world.ground.ready(player.x, player.y));
      if (first) return;
      arrange(player, run);
      playBelow(player, Music.pact);
      fade(player, 3);
      await player.delay(1);
    }, () => { if (!run || !first) endFade(player); }));
    if (!run) { await player.messageBox("It is crowded down there: there is no room for another adventure right now. Try again in a while."); return; }
    const now = run;
    if (first) {
      await theyPassBy(player, now, () => {
        quest.advance(player, Stage.inside);
        arrange(player, now);
        playBelow(player, Music.pact);
        world.teleport(player, now.place.at(BEYOND_STAIRS));
      });
      if (now.xenia) await player.talkTo(now.xenia).say("There is a guard behind that door. Stay with me, and we'll take him together.", "sly");
    } else if (quest.at(player, Stage.shot)) await staysBehind(player, now);
  }

  /** Puts down who and what is there at this stage. */
  function arrange(player: Player, run: Run) {
    const { locs } = player.world, { place } = run, stage = quest.stage(player);
    const tomb = locs.find(Tomb.broken, place.at(TOMB));
    if (stage < Stage.nurnGone && tomb) locs.replace(tomb, Tomb.whole);
    if (stage < Stage.caitlin) locs.add(place.at(DOOR));
    if (stage < Stage.gates) for (const gate of GATES) locs.add(place.at(gate));

    const cultist = (who: Cultist, down: boolean) => { const npc = putFoe(player, run, { id: down ? who.down : who.foe, ...who.at }); if (down) npc.takeStance(who.stance.down); };
    for (const who of [Kayle, Caitlin]) if (stage < who.gone) cultist(who, stage >= who.beaten);
    if (stage === Stage.reese || stage === Stage.reeseDown) cultist(Reese, stage === Stage.reeseDown);
    if (stage >= Stage.reese && stage < Stage.outside) run.prisoner = put(player, run, { id: PRISONER, ...PRISONER_STANDS });

    const last = [Caitlin, Kayle].find((who) => stage >= who.gone);
    run.xenia = put(player, run, { id: stage < Stage.shot ? XENIA : XENIA_HURT, angle: 8192, ...(stage < Stage.shot ? ARRIVAL : last ? XENIA_COMES.get(last)!.to : XENIA_WAITS) });
    if (stage < Stage.shot) run.xenia.follows = player;
  }

  game.onLoc(ENTRANCE_STAIRS, "Enter", async (player) => {
    if (quest.isNew(player)) { const xenia = player.world.npcs.nearest(XENIA_OUTSIDE, player); await player.talkTo(xenia ?? XENIA).say("Hold on! Not so fast. I would like a word with you first."); return; }
    if (quest.isGoing(player) && quest.stage(player) < Stage.outside) { await descend(player); return; }
    await travel(player, ARRIVAL, { there: () => playBelow(player, Music.pact) });
  });
  game.onLoc(WAY_OUT, "Exit", (player) => travel(player, ENTRANCE, { there: () => player.music(Music.graveyard) }));
  const inside = (player: Player) => !!runOf(player);

  // --- above: Xenia, Kayle, the doors and Caitlin

  game.onWalk((player) => {
    const run = runOf(player);
    if (!run || player.locked) return;
    if (quest.at(player, Stage.inside) && player.plane === 1 && player.y >= IN_SIGHT) { player.interrupt(); player.start(() => xeniaIsHit(player, run)); } else rouse(player, run);
  });
  game.onTalk([XENIA, XENIA_HURT], { ask: quest, first: true, when: inside, run: (player, xenia) => (quest.at(player, Stage.shot) ? staysBehind(player, runOf(player)!) : advise(player, xenia, quest)) });

  async function xeniaIsHit(player: Player, run: Run) {
    const { xenia, place } = run, kayle = [...run.foes].find((npc) => npc.type === Kayle.foe), { world } = player;
    if (!xenia || !kayle) return;
    xenia.follows = null;
    await player.uninterrupted(() => player.tidyAfter(async () => {
      player.animate(20643);
      kayle.takeStance(Kayle.stance.fights);
      kayle.animate(37462);
      world.projectile(kayle, xenia, { id: 10, start: 41, end: 106, angle: 15, progress: 11, fromHeight: 163, toHeight: 146 });
      await player.delay(3);
      xenia.hit(153, 1);
      xenia.animate(22561);
      xenia.noise({ id: 2361, range: 15 });
      fade(player, -3);
      await player.delay(4);
      quest.advance(player, Stage.shot);
      world.teleport(player, place.at({ x: 3877, y: 5529, plane: 1 }));
      world.npcs.remove(xenia);
      run.xenia = put(player, run, { id: XENIA_HURT, x: 3877, y: 5530, plane: 1, angle: 0 });
      fade(player, 3);
      await player.delay(1);
    }, () => endFade(player)));
    await staysBehind(player, run);
  }
  async function staysBehind(player: Player, run: Run) {
    const { xenia, place } = run;
    if (!xenia) return;
    const speaker = player.talkTo(xenia);
    await speaker.say("Argh! That was meant for you... So much for one last adventure. I am too old, and you will have to do this on your own.", "sad");
    quest.advance(player, Stage.alone);
    xenia.moveTo(place.at(XENIA_WAITS));
    await speaker.say("I won't be far, but I'll keep out of the fighting. Come to me when you are hurt: I have brought something to eat.", "neutral");
    await armBy(player, speaker);
  }

  game.onLoc(DOOR.id, "Open", async (player, door) => {
    if (quest.stage(player) < Stage.kayleGone) { await refuse(player, "You can't just leave the archer behind you. Settle things with him first."); return; }
    player.world.locs.animate(door, Opens.door);
    await player.delay(2);
    if (player.world.locs.has(door)) player.world.locs.replace(door, null);
  });

  game.onLoc(WINCH, "Operate", (player) => player.message("The gates are down already."));
  game.onLoc(WINCH, "Operate", { ask: quest, when: (player) => inside(player) && quest.stage(player) < Stage.gates, async run(player, winch) {
    const { locs } = player.world, { place } = runOf(player)!;
    if (quest.stage(player) < Stage.caitlin) { await refuse(player, "Not while somebody is trying to burn you!"); return; }
    quest.advance(player, Stage.gates);
    await player.uninterrupted(async () => {
      const gates = GATES.flatMap((gate): PlacedLoc[] => { const loc = locs.find(gate.id, place.at(gate)); return loc ? [loc] : []; });
      player.animate(AtWinch.reaches);
      await player.delay(1);
      locs.animate(winch, Opens.winch);
      player.animate(AtWinch.turns);
      for (const gate of gates) locs.animate(gate, Opens.gate);
      await player.delay(9);
      for (const gate of gates) locs.replace(gate, null);
      player.animate(AtWinch.leaves);
    });
  } });

  // --- who is beaten

  game.onNpcDeath((player, npc) => {
    const run = runOf(player);
    if (!run?.foes.has(npc)) return;
    const who = CULTISTS.find(({ down }) => down === npc.type);
    if (who) { npc.takeStance(who.stance.down); quest.advance(player, who.beaten); }
    else if (npc.type === NURN) { run.foes.delete(npc); quest.advance(player, Stage.nurnGone); }
    if (player.lifePoints <= 0) return;
    player.start(async () => {
      if (who === Caitlin) { await player.talkTo(XENIA_HURT).say("Nicely done! Those gates are in your way now. Look for a winch, it can't be far."); return; } // she calls that from afar
      if (who === Kayle) { const { x, y } = run.place.at({ x: 3877, y: 5542 }); await player.walkTo(x, y); }
      if (who) { await judge(player, player.talkTo(npc), npc, who); return; }
      await player.delay(4);
      if (run.prisoner) await player.talkTo(run.prisoner).say("Is it gone? Then help me! Untie these ropes, I want to get out of here!", "scared");
    });
  });
  for (const who of CULTISTS) game.onTalk(who.down, { ask: quest, first: true, when: inside, run: (player, speaker) => judge(player, speaker, speaker.npc as Npc, who) });

  /** The player decides what becomes of somebody. */
  async function judge(player: Player, speaker: Speaker, npc: Npc, who: Cultist) {
    const { opens, questions, spare, kill } = WORDS.get(who)!;
    for (const [text, mood] of opens) await speaker.say(text, mood);
    for (;;) {
      const answers = ["First I want answers.", kill, spare], answer = await player.choice(answers);
      await player.say(answers[answer], "neutral");
      if (answer > 0) { await (who === Reese ? reeseEnds : endsWith)(player, speaker, npc, who, answer === 1); return; }
      await speaker.say(questions.opens, questions.mood);
      for (const all = questions.all(player); ;) {
        const asked = await player.choice([...all.map(({ ask }) => ask), "Enough questions."]);
        if (asked >= all.length) break;
        const { then } = all[asked];
        await reply(player, speaker, { mood: questions.mood, ...all[asked] });
        if (then && await player.choice([then.ask, "Let's talk about something else."]) === 0) await reply(player, speaker, { mood: questions.mood, ...then });
      }
      await speaker.say(questions.closes, questions.mood);
    }
  }

  /** Kayle and Caitlin: they go, or die, and Xenia comes up to the player. The stage goes on before anything else, so nobody is judged twice. */
  async function endsWith(player: Player, _: Speaker, npc: Npc, who: Cultist, kill: boolean) {
    const run = runOf(player), { npcs } = player.world;
    if (!run || !quest.advance(player, who.gone)) return;
    if (kill) player.vars.setBit(who.killed, 1);
    npc.takeStance(-1);
    npc.animate(kill ? who.dies : who.stands);
    const { from, to } = XENIA_COMES.get(who)!, { xenia, place } = run;
    await behindBlack(player, () => {
      run.foes.delete(npc);
      npcs.remove(npc);
      leave(player, run, who.loot);
      xenia?.moveTo(place.at(from));
    });
    if (!xenia) return;
    xenia.goal = place.at(to);
    const speaker = player.talkTo(XENIA_HURT); // by number, or she would stand still to talk
    await tendTo(player, speaker);
    if (who === Kayle) await speaker.say(kill ? "So he is dead. I wish that it had not come to that, but I was not the one he was shooting at last." : "He ran past me as if you were still behind him. I'm glad that you let him go.", kill ? "sad" : "neutral");
    else await speaker.say(kill ? "Her, too... I won't tell you how to fight your battles. But it is a pity." : "She went by without a word, and she did not look back. It is good that you let her live.", kill ? "sad" : "neutral");
    await speaker.say(who === Kayle ? "One down. There is another one behind that tomb door, and I think that she knows some magic." : "That leaves their leader, down those stairs. He fights with swords, so bring some magic.", "neutral");
    player.vars.setBit(TALKED, who === Kayle ? 1 : 2);
  }

  // --- below: Reese, the tomb and Ilona

  const upstairs = ({ y }: { y: number }) => (y < 5538 ? 5533 : 5543);
  game.onLoc(STAIRS_DOWN, "Climb down", { ask: quest, when: inside, async run(player, stairs) {
    const run = runOf(player)!, stage = quest.stage(player), hall = run.place.at({ x: 3861, y: upstairs(stairs), plane: 0 });
    if (stage < Stage.caitlinGone) { await refuse(player, "The wizard would be at your back down there. Settle things with her first."); return; }
    if (stage === Stage.caitlinGone && !armed(player, "magic")) {
      await player.talkTo(XENIA_HURT).say("Wait! That man wears armour, and you have no magic with you. Come back to me, and we'll see what we can do.", "neutral");
      if (await player.choice(["Go downstairs anyway.", "Stay where you are."]) === 1) return;
    }
    const waits = stage === Stage.caitlinGone && ![...run.foes].some(({ type }) => type === REESE_WAITS.id), breaks = stage === Stage.reeseGone && ![...run.foes].some(({ type }) => type === NURN || type === NURN_RISES);
    if (!waits && !breaks) { player.world.teleport(player, hall); rouse(player, run); return; }
    await blacken(player);
    if (!waits) { await nurnComes(player, run); return; }
    player.world.teleport(player, run.place.at({ x: 3861, y: 5543, plane: 0 }));
    await confront(player, await reeseWaits(player, run));
  } });
  game.onLoc(STAIRS_UP, "Climb up", { ask: quest, when: inside, run: (player, stairs) => player.world.teleport(player, runOf(player)!.place.at({ x: 3857, y: upstairs(stairs), plane: 1 })) });
  /** Only until the next scene, which takes the black away again. */
  const blacken = (player: Player) => player.uninterrupted(async () => { fade(player, -7); await player.delay(2); });

  async function confront(player: Player, reese: Npc) {
    const speaker = player.talkTo(reese), ilona = runOf(player)?.prisoner;
    reese.animate(20066);
    await speaker.say("You are not Kayle! Who let you in here?", "shocked");
    const dead = killed(player, Kayle, Caitlin);
    const answers = [`I'm ${player.name}, an adventurer.`, `I'm ${player.name}, and I've come to rescue Ilona.`, dead === 0 ? "I let your friends go. Nobody has to get hurt." : dead === 1 ? "I beat both of your friends. Are you any better?" : "I killed both of your friends. Are you any better?", "I'm the last thing you will ever see, Zamorakian!"];
    const answer = await player.choice(answers);
    await player.say(answers[answer], "neutral");
    if (answer === 1) { if (ilona) await player.talkTo(ilona).say("Thank Saradomin! Be careful, he has lost his mind!", "scared"); await speaker.say("How noble. We need somebody for the altar, and you will do as well as she does!", "angry"); }
    else await speaker.say(answer === 2 ? "Zamorak has no use for weaklings like them. Your blood will please him far more!" : "Then they can carve that on your gravestone. Nothing stops the pact!", "angry");
    if (!quest.advance(player, Stage.reese)) return;
    arm(reese, Reese.foe);
    reese.leaveAlone(player);
    rouse(player);
  }
  game.onTalk(REESE_WAITS.id, { ask: quest, first: true, when: inside, run: (player, speaker) => confront(player, speaker.npc as Npc) });

  /** It is all the same to the ritual whether he is killed or takes the poison himself. */
  async function reeseEnds(player: Player, speaker: Speaker, npc: Npc, who: Cultist, kill: boolean) {
    const run = runOf(player);
    if (!run) return;
    if (!kill) await speaker.say("No! Somebody has to die here, or it was all for nothing! If it is not you, then...", "angry");
    if (!quest.at(player, who.beaten)) return;
    if (kill) player.vars.setBit(who.killed, 1);
    await player.uninterrupted(async () => {
      npc.takeStance(-1);
      npc.animate(kill ? who.dies : who.stands);
      await player.delay(2);
      if (!kill) { npc.animate(12857); npc.graphic(4789); }
      await player.delay(3);
      player.graphicAt(2345, npc);
      player.sound(58859, { at: { x: npc.x, y: npc.y, plane: npc.plane, range: 15 } });
      await player.delay(5);
      quest.advance(player, who.gone);
      run.foes.delete(npc);
      player.world.npcs.remove(npc);
      leave(player, run, who.loot);
      fade(player, -7);
      await player.delay(2);
    });
    await nurnComes(player, run);
  }

  /** The tomb breaks, and Dragith Nurn fights. Who leaves before he is beaten sees it all again when they come back. */
  async function nurnComes(player: Player, run: Run) {
    const { world } = player, nurn = await tombBreaks(player, run);
    // not in the script: whoever clicks now ends that, and would have him stand there harmless
    const then = (ticks: number, act: () => void) => world.after(ticks, () => { if (runOf(player) === run) act(); });
    then(1, () => {
      arm(nurn, NURN);
      nurn.shout("Another... to keep me company...");
      rouse(player, run);
    });
    then(2, () => { if (nurn.dying) return; nurn.animate(35502); nurn.graphic(8063, { slot: 1 }); });
    then(3, () => {
      if (nurn.dying) return;
      const skeleton = put(player, run, { id: SKELETON, x: 3866, y: 5533, plane: 0, angle: 8192 });
      skeleton.graphic(8064, { slot: 128 }); skeleton.graphic(7815);
      world.combat.provoke(skeleton, player);
    });
  }

  game.onNpc(PRISONER, "Untie", { ask: quest, when: inside, async run(player, ilona) {
    const stage = quest.stage(player), run = runOf(player)!;
    if (stage < Stage.reeseGone) { await refuse(player, "Reese won't stand by and watch. Deal with him first."); return; }
    if (stage < Stage.nurnGone) { await refuse(player, "Not with that thing behind you!"); return; }
    if (await player.choice(["Cut her loose.", "Not yet."], "Once Ilona is free, you both go back up.") === 1) return;
    await player.uninterrupted(() => player.tidyAfter(async () => {
      player.sound(59380, { volume: 200, delay: 15 }); player.sound(59379, { volume: 150, delay: 45 });
      player.animate(23321, 15);
      await player.delay(5);
      player.music(SILENCE);
      ilona.animate(24887);
      fade(player, -3);
      await player.delay(3);
      const { groundItems } = player.world;
      for (const item of groundItems.all) if (run.place.has(item) && WEAPONS.includes(item.id)) groundItems.remove(item); // Xenia brings them, so they are not to lie in the graveyard as well
      quest.advance(player, Stage.outside);
      player.world.teleport(player, ENTRANCE);
      player.camera({ pitch: 1024, yaw: 14336 });
      fade(player, 3);
      await player.delay(1);
    }, () => endFade(player)));
    await thanks(player);
  } });

  /** Ilona in the graveyard, where she stands until the quest is over. */
  async function thanks(player: Player) {
    const ilona = player.talkTo(player.world.npcs.nearest(ILONA_OUTSIDE, player) ?? PRISONER);
    await ilona.say("Air! Fresh air! I was sure that I would never see the sky again.", "worried");
    await ilona.say("I don't even know you, and you came all that way down for me. Thank you. I mean it.", "calm");
    const xenia = player.world.npcs.nearest(XENIA_OUTSIDE, player);
    if (xenia) await finale(player, player.talkTo(xenia));
  }
  game.onTalk(ILONA_OUTSIDE, { ask: quest, first: true, when: (player) => quest.at(player, Stage.outside), run: thanks });

  // --- the rest of the place, also long after the quest

  game.onLoc(INSCRIPTION, "Read", (player) => player.messageBox("Here rest the people of Lumbridge. The stone was given by Dragith Nurn, wizard and friend of the town."));
  game.onLoc(Tomb.broken, "Climb down", (player) => player.world.teleport(player, BELOW.arrival));
  game.onLoc(Tomb.broken, "Climb down", { ask: quest, when: inside, run: (player) => refuse(player, "First bring the prisoner up to Xenia. What is down there can wait.") });
  game.onLoc(SHORTCUT.down, "Climb down", (player) => player.world.teleport(player, SHORTCUT.bottom));
  game.onLoc(SHORTCUT.up, "Climb up", (player) => player.world.teleport(player, runOf(player)?.place.at(SHORTCUT.top) ?? SHORTCUT.top));
  game.onLoc(BELOW.stairs, "Climb up", (player) => player.world.teleport(player, BESIDE_TOMB));
  game.onLoc(BELOW.stairs, "Exit", (player) => travel(player, ENTRANCE, { there: () => player.music(Music.graveyard) }));
}
