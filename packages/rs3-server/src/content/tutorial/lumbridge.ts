import { IfEvent } from "../../../../rs3-protocol/src/index.ts";
import { fitBar } from "../../autoBar.ts";
import type { Player } from "../../player.ts";
import { WINDOW_NUMBER } from "../../screen.ts";
import { appear, depart, HOME_BUTTON, NETWORK, openNetwork } from "../lodestones.ts";
import { announce } from "../skills/announce.ts";
import { pointAt, pointedAt, stopPointing } from "./arrow.ts";
import { closePanel, isShown, showPanel, type GuidePanel } from "../guidePanel.ts";
import { Item, Person } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { openFromMenu } from "../bigWindows.ts";
import { endFade, fade, hideLayer, showLayer, SILENCE } from "../cutscene.ts";
import { celebrate, QUEST_DONE } from "../questBook.ts";
import { ROUND_MAP } from "../settings.ts";
import { AFTER_TUTORIAL, arrangeWindows, guided, inTutorial, LEFT, stepOf, stopObjectives } from "./progress.ts";
import { COVER } from "./scenery.ts";
import { HOME_TELEPORT_PANEL } from "./whatNext.ts";

const LUMBRIDGE = "1092:17";
/** Varbit: the player has used the home teleport. */
const KNOWS_TELEPORT = 18530;
/** Ticks from the start of the teleport until the music stops. */
const SILENT_AFTER = 16;
const LUMBRIDGE_MUSIC = { id: 36067, volume: 130 };
const LODESTONE = { x: 3233, y: 3222, plane: 0 }, BESIDE = { x: 3233, y: 3221, plane: 0 };
/** Script that lays out the cover while Lumbridge loads. */
const COVER_SHOWN = 13880;
/** The tutorial's ribbon follows the steps, or no longer. */
const RIBBON = 9774, END_RIBBON = 15784;

/** What the game remembers of someone who is done with the tutorial, as the live game sets it on arrival. */
const DONE_VARBITS = { 20945: 1, 60098: 1, 27943: 1, 49669: 1, 50243: 1, 49346: 1, 49444: 1, 20898: 1, 20939: 1, 987: 0, 41: 10, 29138: 7 };
/** The counters of the path for new players, whose tasks the tutorial stands for: five varps with nothing else in them. */
const PATH_DONE = { 8732: 8585396, 8733: 2045441504, 8734: 1865043829, 8735: 1073733619, 8736: 495 };
/** No path is followed; the action bar uses abilities by itself; the player is in the first area of the leagues. */
const DONE_VARPS = { 8729: 0, ...PATH_DONE, 13846: 1, 12351: 1 };


/** Varbit: how far the introduction of the adventure guide is, up to 6. */
const INTRODUCTION = 14906, READ = 6;
/** The ribbon's button for the options menu, and the menu's button for the adventure guide. With a round minimap there is one beside it, which the live game points at. */
const OPTIONS_BUTTON = { on: "1431:0", child: 5 } as const, ADVENTURE_BUTTON = { on: "1433:6", child: 0 } as const, MAP_BUTTON = "1319:46";
const GUIDE_AT = { x: 3238, y: 3223, plane: 0 }, ARROW_SLOT = 1;
const BOOK = { window: 3, group: 870, journey: { place: "870:31", group: 1245 }, open: 21394, goOn: 21384, paths: "870:37", buttons: "870:25" } as const;
/** Varbits for the chapter and the page that are open; varp with the path the player follows. */
const CHAPTER = 14889, NO_CHAPTER = 255, BOOK_PAGE = 14891, FOLLOWED_PATH = 13774, BLOOD_PACT = 13340;
/** The children of the list of paths for the one that is explained. */
const FIRST_PATH = { from: 4103, to: 4106 }, FOLLOW = 2;
const BLOOD_PACT_AT = { x: 3244, y: 3198, plane: 0 };
const OPEN_BOOK: GuidePanel = { row: 21488, pages: [{ row: 21490, at: OPTIONS_BUTTON.on, child: OPTIONS_BUTTON.child, tellPlace: true }] };
const OPEN_BOOK_AT_MAP: GuidePanel = { row: 21488, pages: [{ row: 21489, at: MAP_BUTTON, tellPlace: true }] };
const ABOUT_BOOK: GuidePanel = { row: 21493, pages: [{ row: 21494, ok: true, at: "870:16", tellPlace: true }] };
const ABOUT_PATHS: GuidePanel = { row: 21495, pages: [{ row: 21496, ok: true, at: "870:16", tellPlace: true, spotlight: true }] };
const CHOOSE_PATH: GuidePanel = { row: 21497, pages: [{ row: 21498, at: BOOK.paths, child: FIRST_PATH.from, tellPlace: true, spotlight: true }] };
const FOLLOW_PATH: GuidePanel = { row: 21499, pages: [{ row: 21500, at: BOOK.buttons, child: FOLLOW, tellPlace: true, spotlight: true }] };

/** Step 98: the home teleport to Lumbridge, the end of the quest, and the adventure guide's introduction. */
export function lumbridge({ game, texts, quest }: Tutorial) {
  game.onButton(HOME_BUTTON, { when: inTutorial, run: (player) => {
    if (stepOf(player) !== 98 || player.locked || player.screen.isOpen(NETWORK)) return;
    player.interrupt();
    player.start(() => chooseLodestone(player));
  } });
  const chooseLodestone = guided(async (player) => {
    const { screen, vars } = player;
    vars.setBit(KNOWS_TELEPORT, 1);
    openNetwork(player);
    showPanel(player, HOME_TELEPORT_PANEL, 2);
    try { await player.click(LUMBRIDGE); } finally { closePanel(player); }
    screen.closeModals();
    await player.uninterrupted(() => teleportHome(player));
    await questComplete(player);
  });

  async function teleportHome(player: Player) {
    const { screen, world } = player;
    depart(player);
    await player.delay(SILENT_AFTER);
    player.music(SILENCE);
    fade(player, -3);
    await player.delay(3);

    world.teleport(player, LODESTONE);
    leaveTutorial(player);
    player.music(LUMBRIDGE_MUSIC.id, LUMBRIDGE_MUSIC.volume);
    showLayer(player, COVER);
    screen.script(COVER_SHOWN);
    player.camera();
    arrangeWindows(player);
    await player.delay(2);

    hideLayer(player, COVER);
    player.camera({ pitch: 472, yaw: 1232 });
    fade(player, 3);
    await appear(player);
    await player.delay(1);
    endFade(player);
  }

  /** The player is an ordinary one from here on. */
  function leaveTutorial(player: Player) {
    const { backpack, vars } = player;
    stopPointing(player);
    stopObjectives(player);
    for (const [id, value] of Object.entries(DONE_VARBITS)) vars.setBit(Number(id), value);
    vars.setAll({ ...DONE_VARPS, [RIBBON]: -1 });
    fitBar(player);
    vars.setBit(AFTER_TUTORIAL, LEFT);
    player.screen.script(END_RIBBON);
    // the island's own things become ordinary ones, and the dagger stays behind
    const changed: Record<number, number | null> = { [Item.emptyBucket]: Item.bucket, [Item.emptyPot]: Item.pot, [Item.dagger]: null };
    backpack.slots.forEach((item, slot) => {
      if (!item || !(item.id in changed)) return;
      const id = changed[item.id];
      backpack.set(slot, id === null ? null : { id, amount: item.amount });
    });
  }

  async function questComplete(player: Player) {
    player.world.teleport(player, BESIDE);
    player.animate(-1); // the last animation holds its end until then
    celebrate(player, quest);
    await player.delay(1);
    try { await player.until(() => !player.screen.isOpen(QUEST_DONE)); } finally { meetGuide(player); }
    await texts.say(player, "gielinor_guide@98", 1);
  }

  // --- the adventure guide

  const introduction = (player: Player) => player.vars.bit(INTRODUCTION);
  const beingIntroduced = (player: Player) => stepOf(player) === 98 && !inTutorial(player) && introduction(player) < READ;
  const setIntroduction = (player: Player, at: number) => player.vars.setBit(INTRODUCTION, at);
  const meetGuide = (player: Player) => pointAt(player, ARROW_SLOT, GUIDE_AT, "Adventure Guide: Gielinor Guide");

  game.onEnter((player) => {
    if (!beingIntroduced(player)) return;
    if (introduction(player) === 0) meetGuide(player); else offerBook(player);
  });

  const welcome = async (player: Player) => {
    const npc = player.world.npcs.nearest(Person.adventureGuide, player);
    if (npc) player.talkTo(npc);
    if (!beingIntroduced(player)) { await texts.say(player, "gielinor_guide@98.2", 1); return; }
    stopPointing(player);
    let done = false;
    try {
      await texts.say(player, "gielinor_guide@98.2", 1, 2, 3);
      done = true;
    } finally { if (done) offerBook(player); else if (introduction(player) === 0) meetGuide(player); }
  };
  game.onTalk(Person.adventureGuide, welcome);
  game.onArrive({ from: { x: GUIDE_AT.x - 1, y: GUIDE_AT.y - 1 }, to: { x: GUIDE_AT.x + 1, y: GUIDE_AT.y + 1 }, plane: 0 }, (player) => {
    const coming = player.using !== null || player.scripts.running; // to talk, most likely, or something else that goes first
    if (!coming && beingIntroduced(player) && introduction(player) === 0) player.start(() => welcome(player));
  });

  game.onArrive({ from: { x: BLOOD_PACT_AT.x - 2, y: BLOOD_PACT_AT.y - 2 }, to: { x: BLOOD_PACT_AT.x + 2, y: BLOOD_PACT_AT.y + 2 }, plane: 0 }, (player) => {
    if (pointedAt(player) === BLOOD_PACT_AT) stopPointing(player);
  });

  /** Tells where the book is. */
  function offerBook(player: Player) {
    if (!beingIntroduced(player)) return;
    setIntroduction(player, 1);
    stopPointing(player);
    showPanel(player, player.vars.bit(ROUND_MAP.varbit) === 1 ? OPEN_BOOK_AT_MAP : OPEN_BOOK);
  }
  game.onButton(ADVENTURE_BUTTON.on, (player, { child }) => {
    if (inTutorial(player)) return;
    if (child === ADVENTURE_BUTTON.child) adventureGuide(player); else openFromMenu(player, child ?? -1);
  });
  game.onButton(MAP_BUTTON, (player) => { if (!inTutorial(player)) adventureGuide(player); });
  function adventureGuide(player: Player) {
    const introduce = beingIntroduced(player) && introduction(player) > 0;
    player.interrupt();
    if (introduce) player.start(() => readBook(player)); else openBook(player);
  }

  async function readBook(player: Player) {
    const read = async (panel: GuidePanel) => { showPanel(player, panel); await player.until(() => !isShown(player, panel)); };
    try {
      closePanel(player);
      openBook(player);
      await player.delay(1);
      await read(ABOUT_BOOK);
      setIntroduction(player, 2);
      player.screen.script(BOOK.goOn);
      await player.delay(3);
      setIntroduction(player, 3);
      await read(ABOUT_PATHS);
      setIntroduction(player, 4);
      showPanel(player, CHOOSE_PATH);
      while (true) {
        const { child } = await player.click(BOOK.paths);
        if (child !== null && child >= FIRST_PATH.from && child <= FIRST_PATH.to) break;
      }
      player.vars.setBit(CHAPTER, 1);
      setIntroduction(player, 5);
      showPanel(player, FOLLOW_PATH);
      while ((await player.click(BOOK.buttons)).child !== FOLLOW);
      setIntroduction(player, READ);
      followPath(player);
    } finally {
      closePanel(player);
      offerBook(player);
    }
    player.closeModals();
  }

  function openBook({ screen, vars }: Player) {
    vars.setBit(CHAPTER, NO_CHAPTER);
    vars.setBit(BOOK_PAGE, 1);
    vars.setBit(WINDOW_NUMBER, BOOK.window);
    screen.openWindow(BOOK.window, BOOK.group);
    const click = IfEvent.op(1);
    // each list has sections whose children are numbered from 4096 in steps of 256
    for (const first of [0, ...Array.from({ length: 16 }, (_, i) => 4096 + i * 256)]) {
      screen.events("870:8", click, first + 1, first + 2);
      screen.events("870:37", click, first, first + 19);
      screen.events("870:2", click, first, first + 14);
    }
    screen.events("870:25", click, 0, 4);
    screen.events("870:22", click, 0, 11);
    screen.events("870:27", click, 4096);
    screen.open(BOOK.journey.place, BOOK.journey.group);
    screen.script(BOOK.open);
  }

  function followPath(player: Player) {
    player.vars.set(FOLLOWED_PATH, BLOOD_PACT);
    player.sound(31030, { volume: 130 });
    announce(player, texts.message(98, 4));
    pointAt(player, ARROW_SLOT, BLOOD_PACT_AT, "Adventure Guide: The Blood Pact");
  }
}
