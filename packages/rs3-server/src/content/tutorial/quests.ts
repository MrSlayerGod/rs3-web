import { openJournal, QUEST_OPENED } from "../questBook.ts";
import { announce } from "../skills/announce.ts";
import { Person, Thing } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { bringUp, go, guide, guided, inTutorial, notYet, stepOf } from "./progress.ts";
import { travel } from "./scenery.ts";
import { QUEST_LIST_PANEL } from "./whatNext.ts";

/** The list as a panel, and beside the journal. */
const QUEST_LISTS = ["190:7", "1783:20"] as const;
/** Varbit: the tab with quests in the big window is locked. */
const QUESTS_LOCKED = 19020;
/** Where the cave entrance leads. */
export const IN_MINE = { x: 3672, y: 4327, plane: 0 }, BY_ENTRANCE = { x: 3792, y: 4272, plane: 0 };

/** Steps 40 to 48: the quest list and the journal, and down to the mine. */
export function quests({ game, texts, onRead, quest }: Tutorial) {
  game.onTalk(Person.quests, guided(async (player) => {
    const say = (conversation: string, ...pages: number[]) => texts.say(player, conversation, ...pages);
    if (stepOf(player) <= 42) await say("tut6_quest@40", 1);
    if (stepOf(player) === 40) {
      player.vars.setBit(QUESTS_LOCKED, 0);
      go(player, 42, 3922);
      bringUp(player, "quests");
    }
    if (stepOf(player) === 43) return say("tut6_quest@43", 1, 2);
    if (stepOf(player) === 44) {
      await say("tut6_quest@44", 1);
      go(player, 46, 3924);
    }
    if (stepOf(player) >= 46) await say("tut6_quest@44", 2);
  }));

  onRead(QUEST_LIST_PANEL, (player) => player.start(() => explainJournal(player)));
  const explainJournal = guided(async (player) => {
    go(player, 43, 4521);
    await texts.say(player, "tut6_quest@43", 1, 2);
  });

  // until then the list does nothing, and nothing else in it does before the island is left
  for (const list of QUEST_LISTS) game.onButton(list, { when: inTutorial, run: (player, { child }) => {
    if (child !== quest.config.key || stepOf(player) < 43) return;
    player.closeModals();
    player.sound(QUEST_OPENED, { volume: 100 });
    openJournal(player, quest.config);
    if (stepOf(player) !== 43) return;
    go(player, 44, 3923);
    bringUp(player, "achievements");
    guide(player);
  } });
  game.onButton("1500:19", { when: inTutorial, run: (player) => announce(player, texts.message(44), true) });

  game.onLoc(Thing.caveEntrance, "Climb down", guided(async (player) => {
    if (stepOf(player) < 46) { notYet(player); return; }
    if (stepOf(player) === 46) go(player, 48, 3925);
    await travel(player, IN_MINE, { speed: 3, ticks: 3 });
    bringUp(player, "achievements");
  }));
  game.onLoc(Thing.mineLadder, "Climb up", guided((player) => travel(player, BY_ENTRANCE, { speed: 3, ticks: 3 })));
}
