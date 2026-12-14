import type { Content } from "../../content.ts";
import type { PanelName } from "../../panels.ts";
import type { Player } from "../../player.ts";
import type { Quest } from "../../quests.ts";
import { isNew } from "../creation.ts";
import { followArrows } from "./arrow.ts";
import { chef } from "./chef.ts";
import { combat } from "./combat.ts";
import { showPanel, type OnRead } from "../guidePanel.ts";
import { Item, Person } from "./ids.ts";
import { lumbridge } from "./lumbridge.ts";
import { magic } from "./magic.ts";
import { mining } from "./mining.ts";
import { arrangeWindows, bringUp, guide, inTutorial, lockWindows, onIsland, setObjective, stepOf, unlockWindows } from "./progress.ts";
import { quests } from "./quests.ts";
import { showBorder, showControls } from "./scenery.ts";
import { smithing } from "./smithing.ts";
import { MINIMAP_PANEL, survival } from "./survival.ts";
import { temple } from "./temple.ts";
import { readTexts, type Texts } from "./texts.ts";

/** What every part of the tutorial works with. */
export interface Tutorial { game: Content; texts: Texts; onRead: OnRead; quest: Quest }

/** The quest that the island is: its stages are the steps. The live game's own journal of it was recorded. */
const LEARNING_THE_ROPES = 535, JOURNAL = 1500;
/** Varps of someone who is new to the island: no step yet, tutorial number 6, an empty tool belt, the path that guides them. */
const NEW_HERE = { 7825: 0, 9775: 6 << 7, 1264: 0, 1102: 0, 13771: 0, 7122: 0, 7123: 1, 7124: 0, 6901: 0, 8276: 0, 6899: 0, 6900: 0, 8729: 1, 1295: 1000, 1297: 1 };
/** Varps that make the ribbon follow the steps and tell the objectives window what to show; not kept between visits. */
const FOLLOW_STEPS = { 9773: -1, 9774: 1, 7125: 1, 7126: 2, 8731: 3 }, SHOW_RIBBON = 15782;
/** So long after the windows opened they can be brought up. */
const LAID_OUT_TICKS = 2;
const MUSIC = { id: 33928, volume: 140 };
/** Where the camera looks at first. */
const FIRST_VIEW = { pitch: 1600, yaw: 8000 };
const WAVE = 21985, WAVE_TICKS = 8;

/**
 * The tutorial island, from the moment a character is made until the player knows their way in Lumbridge. How it goes
 * is in docs/formats/tutorial.md, whose step numbers are used here. Each file has the steps of one or two tutors; who
 * talks to a tutor again, or comes back later, goes on from the step they were at.
 */
export function tutorial(game: Content, onRead: OnRead, texts = readTexts()) {
  const quest = game.quest(LEARNING_THE_ROPES, { journal: () => texts.interface(JOURNAL).map(([, line]) => line), picture: Item.shrimp });
  const parts: Tutorial = { game, texts, onRead, quest };
  for (const part of [survival, chef, quests, mining, smithing, combat, temple, magic, lumbridge]) part(parts);
  followArrows(game);
  // in a box, as the island has no chat window
  game.onPlayer("Trade with", { when: inTutorial, ask: "The tutorial", first: true, run: (player) => player.messageBox("You can trade once you have left the tutorial.") });

  const begin = (player: Player) => { player.vars.setAll(NEW_HERE); lockWindows(player); };
  // already while the character is made, or windows that are locked would take a place
  game.onNewPlayer((player) => { if (onIsland(player)) begin(player); });
  game.onCharacterMade((player) => {
    if (!onIsland(player)) return;
    begin(player);
    setObjective(player, 3898);
    player.camera(FIRST_VIEW);
    if (!player.screen.isReady) return;
    followSteps(player);
    resume(player);
    player.world.after(LAID_OUT_TICKS, () => showWindows(player));
  });
  game.onEnter((player) => {
    if (!inTutorial(player)) return;
    followSteps(player);
    if (isNew(player)) arrangeWindows(player); else resume(player);
  });
  // the game's scripts can't bring up a window before the client has placed them all
  game.onReady((player) => { if (inTutorial(player) && !isNew(player)) showWindows(player); });
}

function followSteps({ screen, vars }: Player) {
  vars.setAll(FOLLOW_STEPS);
  screen.script(SHOW_RIBBON);
}

/** Everything as it is at the player's step: windows, what was not kept, and what to do next. */
function resume(player: Player) {
  if (stepOf(player) >= 98) unlockWindows(player); else lockWindows(player);
  arrangeWindows(player);
  if (stepOf(player) < 32) showControls(player);
  showBorder(player);
  player.music(MUSIC.id, MUSIC.volume);
  guide(player);
  if (stepOf(player) === 32) showPanel(player, MINIMAP_PANEL); // it was there when they left, most likely
  if (stepOf(player) === 0) wave(player);
}

const showWindows = (player: Player) => { for (const name of shownAt(stepOf(player))) bringUp(player, name); };

/** The windows that stand open at a step, as they do for who played up to it without a break. */
function shownAt(step: number): PanelName[] {
  if (step < 11) return ["achievements"];
  if (step === 42 || step === 43) return ["backpack", "quests"];
  if (step >= 80 && step <= 88) return ["backpack", "prayer"];
  if (step === 95 || step === 96) return ["backpack", "abilities"];
  return ["backpack", "achievements"];
}

/** The guide waves until the player comes. */
function wave(player: Player) {
  const { world } = player, npc = world.npcs.nearest(Person.guide, player);
  if (!npc || stepOf(player) !== 0 || !world.online.includes(player)) return;
  if (!npc.busy) player.send({ type: "animate", who: npc.who, animation: WAVE, delay: 0 });
  world.after(WAVE_TICKS, () => wave(player));
}
