import { IfEvent } from "../../../../rs3-protocol/src/index.ts";
import type { Tile } from "../../actor.ts";
import type { ComponentName } from "../../components.ts";
import { inside, type Area, type Content } from "../../content.ts";
import type { Player, Speaker } from "../../player.ts";
import { endFade, SILENCE, travel } from "../cutscene.ts";
import { START } from "../creation.ts";
import { inMine, inTutorial } from "../tutorial/progress.ts";
import { IN_MINE } from "../tutorial/quests.ts";
import { gravestones, handOver, hasGrave, watchGrave } from "./belongings.ts";
import { openReclaim, reclaimWindow } from "./window.ts";

/** Death's office, a map square of its own. CAPTURE_VERIFIED unless it says otherwise: D159 to D230. */
const OFFICE: Area = { from: { x: 384, y: 640 }, to: { x: 447, y: 703 }, plane: 0 };
const ARRIVAL: Tile = { x: 414, y: 651, plane: 0 }, BEFORE_DEATH = { x: 414, y: 674 };
/** Death is one NPC for who comes the first time and another for everybody else, who can ask for their things; both show "Death". His dog. */
const FIRST_DEATH = 27301, DEATH = 27299, MUNCHER = 7910;
const DESK = { x: 413, y: 679, plane: 0 }, BASKET = { x: 417, y: 681, plane: 0, angle: 6144 };
/** Varbit: the first talk is over. */
const MET = 1682;
const ARRIVES_AFTER = 2, NORTHWARD = { pitch: 832, yaw: 16320 };
/** The hourglass that leads out, whichever half of it, and those outside that lead in (cache). */
const WAY_OUT = [96782, 96783], WAY_IN = [96780, 96781], REACH_IN = 23603;
/** The window with up to ten answers, where it opens, the script that writes them, and the components to click on. */
const CHOICE = { window: 720, place: "1477:781", script: 10890 } as const, ANSWERS = ["720:1", "720:20", "720:23", "720:26", "720:29", "720:32", "720:35", "720:38", "720:41", "720:44"] as const;
/** Where the hourglass goes. UNRESOLVED: the recorded player had only this one; the wiki names Burthorpe, Falador, Camelot and more, for who has been there (wiki "Spawning" revision 37338449). */
const PLACES: { name: string; to: Tile }[] = [{ name: "Lumbridge", to: { x: 3221, y: 3219, plane: 0 } }];
const NOWHERE = "Nowhere.", FADE = { speed: 7, ticks: 2 };

const inOffice = (at: Tile) => inside(OFFICE, at);
const isNew = ({ vars }: Player) => vars.bit(MET) === 0;

/** What comes after a death (docs/mechanics/constitution.md): Death's office, what he keeps for the player, and the way back. */
export function death(game: Content) {
  game.safeDeath((player) => (inTutorial(player) ? inMine(player) ? IN_MINE : START : undefined)); // nothing else leads back to the island
  // DOCUMENTED: who lost nothing wakes at the last hub they saw (wiki "Death (mechanic)" revision 37293261), but the first time everybody sees Death
  game.onWake((player) => (handOver(player) || isNew(player) ? ARRIVAL : PLACES[0].to));
  game.onDeath((player) => {
    endFade(player); // they may have died in the black before a scene that never came
    if (inOffice(player)) settleIn(player);
  });
  reclaimWindow(game);
  gravestones(game);

  game.onStart((world) => {
    const { npcs } = world;
    // recordings have them too, but know neither who sees which one nor that nobody else belongs here
    for (const npc of npcs.all) if ([FIRST_DEATH, DEATH, MUNCHER].includes(npc.type) && inOffice(npc)) npcs.remove(npc);
    npcs.spawn({ id: FIRST_DEATH, ...DESK, when: isNew });
    npcs.spawn({ id: DEATH, ...DESK, when: (player) => !isNew(player) });
    npcs.spawn({ id: MUNCHER, ...BASKET });
    const watch = () => {
      world.after(1, watch); // first: what goes wrong with one player must not end it for all
      for (const player of world.online) player.alone = inOffice(player);
      for (const player of world.online) if (!player.alone && player.lifePoints > 0) try { watchGrave(player); } catch (e) { console.error("[server] gravestone:", e); }
    };
    watch();
  });
  game.onEnter((player) => { player.alone = inOffice(player); if (player.alone && player.lifePoints > 0) settleIn(player); });

  game.standAt([FIRST_DEATH, DEATH], BEFORE_DEATH); // his desk is between them
  game.onTalk(FIRST_DEATH, firstTalk);
  game.onTalk(DEATH, talk);
  game.onNpc(DEATH, "Reclaim items", openReclaim);
  game.onLoc(WAY_IN, "Enter", async (player) => {
    if (inTutorial(player)) return;
    await travel(player, ARRIVAL, FADE);
    settleIn(player);
  });
  game.onLoc(WAY_OUT, "Exit", leave);
}

/** One looks at Death's desk. The office has a song of its own (data/rs3/mechanics/songs.json). */
function settleIn(player: Player) {
  player.world.after(ARRIVES_AFTER, () => {
    if (!player.world.online.includes(player) || !inOffice(player)) return;
    player.camera(NORTHWARD);
  });
}

async function leave(player: Player) {
  const { screen } = player, names = [...PLACES.map((place) => place.name), NOWHERE];
  player.animate(REACH_IN);
  screen.script(CHOICE.script, names.length, 0, "Choose a respawn point", ...ANSWERS.flatMap((_, i) => [names[i] ?? "", ""]));
  screen.openModal(CHOICE.window, CHOICE.place);
  for (const answer of ANSWERS) screen.events(answer, IfEvent.Resume);
  const { component } = await player.click(...ANSWERS), place = PLACES[ANSWERS.indexOf(component as typeof ANSWERS[number])];
  screen.close(CHOICE.place as ComponentName);
  if (!place) return;
  player.music(SILENCE);
  await travel(player, place.to, FADE);
}

// --- what Death says: our words

async function firstTalk(player: Player, death: Speaker) {
  await death.say("There you are. Come closer, I seldom bite.");
  const first = await player.choice(["Good day, sir.", "Is this what comes after?", "Let me out!"]);
  if (first === 0) { await player.say("Good day, sir."); await death.say("Manners! Most people who stand there only scream.", "happy"); }
  else if (first === 1) { await player.say("Is this what comes after?", "asking"); await death.say("Very nearly. You take it well, which is a pleasant change.", "happy"); }
  else { await player.say("Let me out!", "scared"); await death.say("They all say that. Breathe in. See? You still can."); }
  await death.say("I looked you up, and your sand has not run out. This was not your day.");
  const second = await player.choice(["Which way is home?", "Then I live?"]);
  if (second === 0) await player.say("Which way is home?", "asking"); else await player.say("Then I live?", "asking");
  await death.say("The world has plans for you, so back you go. What you lose on the way I keep here, and I ask a small fee for my trouble.");
  await death.say("Be quick, and a stone will mark the spot where you fell. What lies under it costs you nothing.");
  await player.say("Th-thank you, I think.", "scared");
  player.vars.setBit(MET, 1);
  await death.say("The big hourglass behind you shows you the way out.");
  if (await player.choice(["I'll be going.", "I would like to ask something."]) === 0) { await player.say("I'll be going."); await death.say("Until next time. There always is one."); } else await explain(player, death);
}
async function explain(player: Player, death: Speaker) {
  await player.say("I would like to ask something.", "asking");
  await death.say("Everybody does. You keep the three most valuable things you carry, and those that are bound to you. I take care of the rest.");
  await death.say("Die again before you fetch it, and it goes to my back room. Storage is dear: there it costs you ten times as much.");
}
async function talk(player: Player, death: Speaker) {
  const { held, overflow } = player, waits = held.items.length + overflow.items.length > 0;
  await death.say(waits ? "Back again. I have something here that has your name on it." : "Back again. Nothing of yours is here, for once.");
  const answer = await player.choice(["I'd like my things back.", "What happens when I die?", "Goodbye."]);
  if (answer === 0) openReclaim(player);
  else if (answer === 1) await explain(player, death);
  else { await player.say("Goodbye."); await death.say(hasGrave(player) ? "Mind your stone. It will not stand for long." : "Until next time."); }
}
