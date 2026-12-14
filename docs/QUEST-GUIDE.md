# Adding a quest

For someone who has never seen this project and is asked to bring a quest to life, from its name to the reward. Read [NPC-GUIDE.md](NPC-GUIDE.md) first: most of a quest is talk. All rules and calls are in [CONTENT.md](CONTENT.md#quests-and-npcs), which quests are free to take in [QUESTS.md](QUESTS.md), how not to get in each other's way in [TEAMWORK.md](TEAMWORK.md).

There are three worked examples: **Cook's Assistant**, an errand with one stage; **The Restless Ghost**, with stages, a quest item, a fight and a cutscene; and, for what they don't have, **The Blood Pact**, a dungeon of one's own with four fights and three films, made from a recording. Have these open while you read:

| File in `packages/rs3-server/` | What it shows |
|---|---|
| `src/content/quests/cooksAssistant.ts` | the whole errand |
| `src/content/quests/restlessGhost.ts`, `restlessGhost/farewell.ts` | stages, things that look different at each, an NPC and a coffin that come and go, the enemy, the film at the end |
| `src/content/quests/bloodPact.ts`, `bloodPact/` | a quest in a folder: the visit to a private place (`run.ts`), who gives up instead of dying (`cultists.ts`), films (`scenes.ts`) |
| `src/content/quests/necromancy.ts`, `necromancy/` | a long story in scenes and lessons: all that is said as data (`words.ts`), the camera by page (`shots.ts`), steps that end by what is there and not by what was clicked (`ritual.ts`), a tour with panels (`tour.ts`). Its test leaves the game at every step |
| `src/content/npcs/cook.ts`, `fatherAereck.ts`, `fatherUrhney.ts`, ... | the people in them, as they are for everyone |
| `src/content/skills/milking.ts`, `mill.ts` | what works without the quest too, so it is not in the quest |
| `test/cooksAssistant.test.ts`, `restlessGhost.test.ts` | the quests played by packets, also by people who walk off |

Run everything from the repository's root, in Git Bash. **[C]** means read from the cache, **[O]** seen in a recording, **[I]** our guess, **[U]** unknown.

## 1. What you do not have to write

The cache has the name, what the quest asks for, its points, items and plain experience, the overview, and the variable that says how far a player is. The engine (`quests.ts`, `parts.ts`, `content/questBook.ts`) has the quest list, the journal window, the offer with Accept, the window at the end, its music and the achievement.

You write **who says what and when, what the world does, what the journal says, and the rewards that the cache has only in words**. One file.

## 2. Gather the facts

### From the cache

```sh
node tools/quest.ts "The Restless Ghost"    # or its config number, 27. Takes about 10 seconds
node tools/quest.ts list free easy          # those without a fight or requirements
```

Read the answer from top to bottom:

| Part | Use |
|---|---|
| first lines | The **config number** is what `game.quest` takes. The number in the list is another one. "NOT POSSIBLE YET" says why: take another quest |
| Needs, Items to bring, Fights | The engine checks "Needs". The rest is for you and the journal |
| Rewards | "Only words, so the file has to see to it" lists what `finish` does **not** give. Every entry is a line in your `reward` function, or a rule somewhere else ("Access to ..."). The wiki's main page can name more, such as a shop that opens. The server only insists on those about experience; check the others yourself |
| Progress | From which value it has begun, and from which it is done |
| Its other variables | Their names tell what the live game remembers besides the stage, e.g. `restless_ghost_coffin_var`. They are found by name, so some may be another quest's. One that says what is worn or what is done is kept right with `game.keepBit` (part 4); which you did not set goes into your report |
| NPCs and locs that change with these variables | **These fix your stages**: see part 3 |
| NPCs and locs that the cache links to it | Who takes part. "Stands nowhere in our data": you put it down |
| Items with a name like the quest's | Quest items and lamps |

Then, for each thing in it:

```sh
node tools/npc.ts 458            # options, where it stands, its animations, who has written about it
node tools/loc.ts 89480          # the same for an object, and what belongs to it, such as the open one of a closed coffin
node tools/tile.ts 3248 3193     # can one stand there? what is around? also: x y plane, and how many tiles
node tools/inspect-ui.ts find "ghostspeak" item
```

The first use of the first two may have to fetch the maps of the whole world, some 55 MB, as the game itself gets only those that somebody walks through. They say so, and it takes some minutes: run it once without a time limit. It is done once.

### From the wiki

```sh
node tools/wiki-page.ts "The Restless Ghost" "The Restless Ghost/Quick guide" "Father Urhney"
```

It saves the pages in `.local/wiki/`, which is not tracked, and prints the revisions to cite. It sends nothing about you or the project; if you fetch something in another way, see that this stays so.

- The **quick guide** has the order of the choices ("1 Talk about ...", "Accept"). Where it has a choice of its own for a topic, that is the part's `ask`.
- The **main page** has places, amounts, and what happens if you lose something. Read the newest entries of its update history first: the game changed some quests a lot, The Restless Ghost as late as December 2026. A pin on its map can be on a blocked tile. When the two pages disagree, the newer revision counts; write down which.

### From recordings

**Recordings are not in the repository.** This part is for who has one of their own; everybody else uses the wiki and marks what it does not say `UNRESOLVED`.

`node tools/inspect-ui.ts opened 1500` shows what the live game sent around a window, from the recording. Recorded so far, by the project's owner, are the tutorial and The Blood Pact. Recordings have other people's names and chat in them: they stay on the computer they were made on, and nothing of them goes into a file or a report.

With a recording of your quest, read its transcript (`sh tools/rsprox/transcribe.sh` makes it, [captures.md](formats/captures.md) says how to read it) before the wiki. One block is one tick, so count them. It has:

| Look for | Gives |
|---|---|
| the quest's varbit | the stages, and at which moment each comes |
| `sequence`, `spotanim`, `map_projanim`, `bas_override` | movements, effects, what flies, stances |
| `vorbis_sound`, `sound_area_v2` | sounds **with volume, delay and pitch**: `player.sound(id, { volume, delay, rate })`. Cries of pain and of effort are separate lists in `game.fighter`. Nothing is heard in a test, so list them all and compare with what your server sends |
| `cam_moveto`, `cam_lookat`, `fade2_speed`, `teleport`, `face_angle` | a film: its shots, when it is black, and **where the player is put meanwhile** |
| `hit_v2` and the ticks between | damage, and the order of the blows |

It shows one way through. What the other choices do is in the cache and the wiki, or `UNRESOLVED`.

### What may be copied

| | Into our files? |
|---|---|
| numbers, places, amounts, names of things and people, the order of steps | yes, with the source: `wiki "Egg" revision 37240437`, or `[C]` |
| the words of menus, and short choices as the quick guide has them | yes |
| what people say, what the journal says | **no**, not from the game, the wiki or a recording. The same step in our own words |
| the cache's description of the quest | no need: the overview shows it from the cache |

A comment at the top of the file names page and revision. What you could not find out gets the word `UNRESOLVED` and what you did instead.

## 3. Plan the stages

A stage is a value of the quest's own variable: from begun, rising, below done. Make a table before you write code; it goes into your report.

1. Write down every value at which an NPC or loc changes; the tool lists them. **They are fixed [C].** The Blood Pact: Xenia stands outside at 0, 10, 11, 55, 60 and 61 only. A stage 20 while the player still talks to her makes her vanish.
2. Give a stage to each moment after which the world or the talk is different **for good**: the quest item was given, the door is open, the enemy is dead. Leave gaps where the numbers allow it.
3. Not a stage is what can be seen from the backpack (Cook's Assistant has one stage; the list of what is missing is read from the backpack), and what can be done in any order. That gets variables of its own: the cache's, or `player.counters` under a name that begins with the quest's.
4. Nothing between begun and done? Then everything goes into those other variables.

For The Restless Ghost, varp 2324, all of them recorded [O]. The skull in the backpack is no stage, by rule 3:

| Stage | Means | Next line of the journal |
|---|---|---|
| 1 | Aereck asked | Find Father Urhney in the swamp |
| 2 | Urhney gave the amulet | Talk to the ghost with the amulet on |
| 3 | the ghost told its story | Find the skull; with it: put it in the coffin |
| 4 | the skull is in the coffin | The film goes by itself. Only who left it reads: look into the coffin again |
| 5 | done | |

## 4. Write the file

`packages/rs3-server/src/content/quests/<name>.ts`, switched on by being there. This is The Restless Ghost cut down to its shape, without the ghost, the rocks and the warlock; the finished file is in the game. Yours needs its own number: two files with one quest stop the server.

```ts
// content/quests/restlessGhost.ts
import type { Content } from "../../content.ts";
import { award, owns } from "../../quests.ts";
import { AERECK } from "../npcs/fatherAereck.ts";
import { AMULET, URHNEY } from "../npcs/fatherUrhney.ts";

const SKULL = 553, BONES = 15410, LAMP = 41379;
/** The closed coffin of the map, and the open one, which is another loc [C]. */
const COFFIN = 89480, OPEN_COFFIN = 89483, OPEN_TICKS = 100;
/** Varbits: the rocks have the skull, are empty, or can't be searched; the coffin has the skull in it [C]. */
const ROCKS_STATE = 10791, SKULL_INSIDE = 10790;
/** Values of varp 2324, each with what has just happened [O]. */
const Stage = { begun: 1, amulet: 2, told: 3, skull: 4 } as const;

/** The Restless Ghost (wiki "The Restless Ghost" revision 37326798, "/Quick guide" revision 37319149). Our words. */
export default function restlessGhost(game: Content) {
  const quest = game.quest(27, {
    picture: SKULL,
    reward(player) { award(player, LAMP); award(player, BONES, 5); },
    journal(player) {
      const past = (stage: number) => quest.stage(player) > stage;
      return [
        { text: "*Father Aereck* has a ghost in his graveyard, and I said I would look into it.", done: true }, " ",
        { text: "*Father Urhney* in the swamp knows about ghosts. I should ask him.", done: past(Stage.begun) },
        ...(past(Stage.begun) ? [{ text: "With his *amulet* on I can talk to the *ghost* by its *coffin*.", done: past(Stage.amulet) }] : []),
        ...(quest.at(player, Stage.told) && owns(player, SKULL) ? ["I have its *skull*. It belongs in the *coffin*."] : []),
      ];
    },
  });

  // what each player sees, worked out anew every tick, so nothing has to set it
  game.keepBit(SKULL_INSIDE, (player) => quest.isDone(player));
  game.keepBit(ROCKS_STATE, (player) => (quest.isDone(player) ? 2 : quest.at(player, Stage.skull) || owns(player, SKULL) ? 1 : 0));

  // before: asks, offers, begins
  game.onTalk(AERECK, { ask: quest, when: (player) => quest.isNew(player), async run(player, aereck) {
    await aereck.say("There is something in my graveyard, and it moans.", "scared");
    if (!(await quest.offer(player))) return;
    await quest.accepted(player, () => aereck.say("You are not afraid of ghosts? Good, because I am. Go and ask Father Urhney in the swamp; he studied them.", "scared"));
  } });
  // during
  game.onTalk(AERECK, { ask: quest, when: (player) => quest.isGoing(player), run: (_, aereck) => aereck.say("Is it gone? I still hear it at night.", "scared") });

  // gives a quest item: once, and again to who lost it. The quick guide has a choice of its own for this one
  game.onTalk(URHNEY, { ask: "I am here for Father Aereck.", when: (player) => quest.at(player, Stage.begun), async run(player, urhney) {
    await player.say("There is a ghost in Father Aereck's graveyard.");
    await urhney.say("Again? Take this amulet. With it you understand what ghosts say, if they say anything worth it.");
    if (quest.advance(player, Stage.amulet)) award(player, AMULET);
  } });
  game.onTalk(URHNEY, { ask: quest, when: (player) => quest.at(player, Stage.amulet, Stage.told, Stage.skull) && !owns(player, AMULET), async run(player, urhney) {
    await urhney.say("You lost it? I have another one. I made plenty.", "laughing");
    if (!owns(player, AMULET)) award(player, AMULET);
  } });

  // STILL TO WRITE: the ghost, `game.npcSpawn({ id: 457, ..., when })`, whose talk goes on to `told`, and the rocks, which give the skull

  game.onLoc(COFFIN, "Open", (player, coffin) => { player.world.locs.replace(coffin, OPEN_COFFIN, OPEN_TICKS); }); // for everyone, so only for a while
  game.onItemOnLoc(SKULL, OPEN_COFFIN, { ask: quest, when: (player) => quest.at(player, Stage.told), async run(player, _, coffin) {
    player.world.locs.stay(coffin, OPEN_TICKS); // it does not close while somebody is busy at it
    await player.objectBox(SKULL, "You put the skull where it belongs.");
    if (player.backpack.remove(SKULL)) quest.finish(player); // the real one goes on to `skull`, plays its film and then ends
  } });
}
```

- **Several parts of one file may have the same `ask`:** the first that applies goes.
- **Name the stages with `quest.at`** where a part is not for all of them. `isGoing` with an item is not enough: somebody can get an amulet from another player before Urhney was ever asked.
- **The ordinary talk begins with a line of its own.** What `onGreet` says is only heard while a quest has something.

Big quest? A folder `content/quests/<name>/` beside the file takes the rest; what is in there is not switched on by itself.

### Where it begins

`await quest.offer(player)` shows the game's own window and gives true once the quest has begun. To who can't begin it says what is missing. Follow the order of the quick guide: the topic, some talk, Accept, some talk. Give nothing before it. The talk after Accept goes into `await quest.accepted(player, async () => { ... })`: once it is over, or the player walks off, the quest is the one that stands out in the lists, as in the live game. When scenes follow at once, as in Necromancy!, call `setActive` where the recording has it.

### Conditions, for every kind of option

Everything the player can click takes a plain function for everyone, or a **part** for some: `{ ask, when, run }`. `when` is asked at the moment of the click. With `quest` as `ask`, the player picks it by the game's own "Talk about '...'".

```ts
// content/quests/conditions.ts
import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";
import { questMissing, questState } from "../../quests.ts";

// the numbers only make it compile; this is a list of what there is, not a quest
const ANY_QUEST = 341, NPC = 1, GATE = 45476, KEY = 553, NOTE = 1915, RAT = 20500, HERE = { x: 3230, y: 3230, plane: 0 };

export default function conditions(game: Content) {
  const quest = game.quest(ANY_QUEST, { picture: KEY, journal: () => [], reward() {} });
  const before = (p: Player) => quest.isNew(p), during = (p: Player) => quest.isGoing(p), after = (p: Player) => quest.isDone(p);

  // an NPC: talk, another option, an item used on it
  game.onTalk(NPC, { ask: quest, when: before, run: async (player) => { await quest.offer(player); } });
  game.onNpc(NPC, "Pickpocket", { ask: quest, when: during, run: (player) => player.messageBox("Not now: you need their help.") });
  game.onItemOnNpc(KEY, NPC, { ask: quest, when: during, run: (player, _, npc) => player.talkTo(npc).say("Keep it, you will need it.") });
  // an object. While no part applies, an ordinary door or ladder does what it does
  game.onLoc(GATE, "Open", { ask: quest, when: (player) => !after(player), run: (player) => player.message("It is locked.") });
  game.onItemOnLoc(KEY, GATE, { ask: quest, when: (player) => quest.at(player, 20), run: (player) => { quest.advance(player, 30); } });
  // an item: in the backpack, used on another, on the ground
  game.onItem(NOTE, "Read", { ask: quest, when: during, run: (player) => player.messageBox("It says: behind the mill.") });
  game.onItemOnItem(KEY, NOTE, { ask: quest, when: during, run: (player) => player.message("They don't fit.") });
  game.onGroundItem(KEY, "Take", { ask: quest, when: before, run: (player) => player.message("That is none of your business yet.") });
  // a button of a window. No `ask`: there is no menu to pick from, so only one file's may apply at a time
  game.onButton("1500:13", { when: during, run: (player) => player.message("...") });

  // what is there, what is left behind, what "Examine" says
  game.npcSpawn({ id: NPC, ...HERE, when: during });
  game.itemSpawn({ item: KEY, ...HERE, every: 100, when: during });
  game.drop(RAT, { item: KEY, chance: 0.25, when: (player) => during(player) && !player.backpack.has(KEY) });
  game.examine("loc", GATE, (player) => (after(player) ? "You know what is behind it." : undefined));
  // a place: called once, when they come in
  game.onArrive({ from: HERE, to: { x: 3235, y: 3235 }, plane: 0 }, (player) => { if (during(player)) player.message("You hear steps."); });
  // any other quest, from any file: how far, or what to tell who has not done it
  game.onLoc(GATE, "Climb over", (player) => { player.message(questMissing(player, "Cook's Assistant") ?? (questState(player, "The Blood Pact") === "new" ? "Why would you?" : "You climb over.")); });
}
```

**What goes by itself:** equipment, recipes and Slayer tasks that the cache ties to a quest, and every NPC and loc that shows something else at another value. Set the variable and look.

**Variables besides the stage** that say how something looks (empty rocks, a lid, an amulet that is worn) are worked out, not set: `game.keepBit(varbit, (player) => ...)`, once for each. It is asked every tick, so it is right from the first login, after a step, and when an item is dropped or taken off; `onEquip` only hears of what is put on. Set a varbit by hand only for what can't be worked out, such as "has searched the third crate".

**What is open for a while:** `world.locs.replace(loc, id, ticks)` brings the old one back by itself, and `world.locs.stay(loc, ticks)` gives it more time, e.g. at the beginning of a talk that needs it. An NPC that is only there meanwhile asks in its `when` whether the open one is there: `!!world.locs.find(OPEN, at)`.

**What can't be done:** an object that looks different for one player without a variable in the cache. `world.locs.replace` changes it **for everyone**; give it ticks, so that it comes back. The way out for a closed place, such as a dungeon: a copy of it that the player has to themselves, `world.instances` in [CONTENT.md](CONTENT.md#what-is-only-there-during-a-quest), as The Blood Pact has.

### The journal

`journal(player)` gives the lines once the quest has begun. The window, the colours and the line breaks are the engine's.

- Say what was done, then what is next. Show the next step, not the whole plan.
- `done: true` is grey, as recorded, and not struck out; names to look for stand between `*asterisks*`; `" "` is an empty line.
- Somebody reads it months later. "He needs an egg. There are hens on the farms north of the castle." beats "Get the egg."
- Who lost a quest item reads where to get it again, or that it is in the bank.
- It reads variables and the backpack, and changes nothing.

### Fights, cutscenes, lamps

In [CONTENT.md](CONTENT.md#a-fight-in-a-quest), each with an example: an enemy of one player that strikes first and goes when they die or leave; `cutscene` and `travel`; lamps, for which `award(player, lamp)` is enough if the cache has what they give. Check that, and rub yours in the test. The lamp of The Blood Pact (30358) has no experience in the cache, so that quest has an `onItem(30358, "Rub", ...)` of its own [C].

### The end

`quest.finish(player)` comes last, and nothing waits after it. It sets the variable, gives points, items and experience, calls your `reward`, and opens the window. What somebody says at the end goes before it. Before a film either the item stays with the player until it is over, or, if the live game has a stage for that moment, that stage comes first and whoever left the film can see it again (`farewell` in `restlessGhost.ts`). When the window has to come later than what is given: `quest.finish(player, { celebrates: false })`, and `celebrate(player, quest)` of `content/questBook.ts` after it.

**A stage that means something else than before** needs a look at old saves: `game.onEnter`, before `keepBit` sets anything, with a sign by which old and new can be told apart (`restlessGhost.ts` has one for its stage 4, with a test).

Then look at what is different for good: the talk of everyone in the quest, what is open now, NPCs that go or come, what others say about it (`questState`). The quests that ask for this one are at the end of the tool's answer.

## 5. Nothing lost, nothing twice

A script can end at every `await`. The rules with their reasons are in [CONTENT.md](CONTENT.md#nothing-twice-nothing-lost). In short:

1. Last page, then look again, then take and go on, without an `await` between.
2. Giving: `if (quest.advance(player, X)) award(player, ITEM)`.
3. Who lost a quest item can have it again: dropped, destroyed, or left somewhere.
4. `award`, not `backpack.add`: a full backpack loses nothing.
5. Who leaves in the middle of a fight, a cutscene or a closed room can go on when they come back. `onArrive` is not called for who enters the game inside the area: use `onReady` for them. Its third argument, a function too, is called for who goes out of it.
6. `when` and `journal` change nothing.
7. The player can click again as soon as a film or `uninterrupted` is over, and that ends the script. What **must** still happen then, such as the enemy who begins to fight, goes into the part before, or into `world.after(ticks, ...)`, which no click ends; it asks first whether the player is still there (`nurnComes` in `bloodPact/dungeon.ts`).
8. A stage that begins with talk is also there for who walked off from that talk: whoever says it says it again when asked, and only then goes on (`staysBehind`, the same place).

## 6. Test it

**By packets.** Copy `test/cooksAssistant.test.ts` or, for a quest with stages, `test/restlessGhost.test.ts`. The clicks are in [NPC-GUIDE.md](NPC-GUIDE.md#7-test-it); `load` are the places the player gets to, because the map comes in pieces. At least:

- the whole quest, with `quest.stage` checked after each step
- the offer declined, and begun later
- walking off and leaving at every page where something changes hands, then **talking again**: the quest goes on
- a step in the first ticks after every film, 0, 1 and 2 ticks late
- each quest item lost and had again, and given to a full backpack
- the same door, NPC and item before, during and after

```ts
// test/stages.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const AERECK = 456, URHNEY = 458, AMULET = 552, CHURCH = { x: 3245, y: 3206, plane: 0 }, HUT = { x: 3206, y: 3150, plane: 0 };
const TOPIC = "Talk about 'The Restless Ghost'.", ACCEPT = "1500:410", SENT = "I am here for Father Aereck.", LOST = "Do you have another amulet for me?"; // 1500:407 declines

test("the amulet is given once, and again when it is lost", options, async () => {
  const { world, enter } = await playWorld({ start: CHURCH, load: [HUT] }), me = await enter("Ann"), { player } = me, quest = world.content.quests.get(27)!;
  await me.npc(AERECK); await me.talk(TOPIC, ACCEPT);
  assert.equal(quest.stage(player), 1);
  await me.go(HUT);
  await me.npc(URHNEY); await me.talk(SENT, "Something dead walks among his graves.");
  assert.deepEqual([quest.stage(player), me.count(AMULET)], [2, 1]);
  player.backpack.remove(AMULET);
  await me.npc(URHNEY); await me.talk(LOST);
  assert.equal(me.count(AMULET), 1);
});
```

To begin in the middle: `quest.start(player); quest.advance(player, 3);`, the items, and one `tick()` for what `keepBit` works out. After a scene, `tick()` until `player.scripts.running` is false, and once more.

```sh
node --test packages/rs3-server/test/<name>.test.ts      # 20 times: what walks about or is decided by chance fails now and then
node --test packages/rs3-server/test/quests.test.ts     # the rules of the engine
npx tsc --noEmit -p .
```

**By hand.** Play it once with a real mouse, from the first word to the window at the end, on [a server of your own](TEAMWORK.md#your-own-server). Look at the journal at every stage, at the pages, and at what the NPCs do. A new character hits for next to nothing: if the wiki lets one run away from a fight, run, and leave the victory to the test.

## 7. Done when

Give the evidence for each in your report: the name of the test, or the picture.

- [ ] it can be played from start to end with the mouse, with nothing put in by hand
- [ ] the table of stages is in the report, and nobody vanishes at a wrong one
- [ ] before, during and after are right for everyone and everything in it
- [ ] the journal is right at every stage
- [ ] each line of the tool's "Rewards", and of those on the wiki's main page, is given, once (except Treasure Hunter keys: the live game has no Treasure Hunter any more, so we leave them out)
- [ ] part 5 is tested
- [ ] all words are ours; pages and revisions are in the file
- [ ] `UNRESOLVED` marks every guess, and the report lists them
- [ ] `tsc` is clean; your tests, `quests.test.ts` and `cooksAssistant.test.ts` pass
- [ ] your row in [QUESTS.md](QUESTS.md) is up to date

## 8. Mistakes made before

| What happened | So |
|---|---|
| A quest was looked up by name, and an old double of it was found: config 6 is also called "Cook's Assistant" | take the number from `tools/quest.ts`, which knows only the list |
| The number of the list was used for the config's | `game.quest`, NPCs and requirements take the config's; items, recipes and windows have the list's |
| An NPC that shows each player another one vanished in the middle of the talk | look at what changes with the variable before choosing stages |
| Rewards that the cache has only in words were forgotten: weapons, a right to enter | tick off the tool's "Rewards" one by one |
| The player turned round to who spoke in a cutscene, and the other way round | there, `talkTo` the NPC's number, not the NPC |
| NPCs of a quest stood in the world for everyone: the recording they came from was made during that quest | look for your NPCs' numbers in `data/rs3/spawns/` |
| An open trap door stayed open for everyone, for ever | `replace(loc, id, ticks)`, or a variable |
| A test failed now and then: its own click ended the script it was waiting for, or the NPC had walked off | wait for the state you need, not for a number of ticks |
| The coffin closed, and the ghost vanished, in the middle of its story | `world.locs.stay` at the start of the talk |
| A player who had the amulet from somebody else was told of a skull that nobody had mentioned | `quest.at(player, ...)` with the stages it is for, not `isGoing` |
| Who clicked right after the film was left with an enemy that nobody could attack, and the stairs brought a second one | part 5, rule 7; and ask for **every** number an NPC goes through before putting it down again |
| Xenia was hit, the player walked off, and she went on about the plan for two | choose words by the stages they are for, not by `stage < X` |
| The player stood large in front of the camera | in a film, put them aside first, while it is black |
| The fights were silent | `sounds` in `game.fighter`; compare with the recording |
| The tests passed, but the pot on the table could not be clicked: it was drawn inside the table | play it with the mouse too |
| A button of a window did nothing | lists that scripts make need `screen.events`: [UI-GUIDE.md](UI-GUIDE.md), part 3 |
