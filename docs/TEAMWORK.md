# Working side by side

Many people and their AI agents add quests, NPCs and other things to this project, each in a copy of their own. These rules keep them out of each other's way. At the end are two briefs to give to an agent. What every change needs is in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Claim

1. Look at the open pull requests and at the row in [QUESTS.md](QUESTS.md). Somebody there already? Take another one.
2. Make a branch, write your GitHub name and the date in the row, and open a **draft pull request** with only that. The oldest draft has the claim. Something without a row, such as an NPC or a skill, is claimed by the title of the draft.
3. Work in that branch. Bring it up to date with the main one from time to time.
4. When you stop without finishing, say in the pull request what is missing, and close it. A draft that is silent for two weeks is free again.

**For an agent:** branches, pushes and pull requests carry the name of the person you work for. Do them only if that person asked you to; otherwise prepare the change and say what to push.

## Who writes where

| | |
|---|---|
| **Yours alone** | one file in `content/quests/` or `content/npcs/`, its folder if it has one, its test |
| **Yours, if nobody has it** | an NPC's file that your quest needs, and a new file for a craft that anyone can do (`content/skills/milking.ts`): that one also needs two lines in `content/index.ts`. Look with `tools/npc.ts` and in [QUESTS.md](QUESTS.md) first |
| **Shared: add, don't rebuild** | `content/index.ts`, `data/rs3/wiki/item-spawns.json` and other hand-made data, your row in `docs/QUESTS.md`. Change only your lines, and don't reformat the rest |
| **A pull request of its own** | the engine: `quests.ts`, `parts.ts`, `content.ts`, `dialogue.ts`, `content/questBook.ts`, `world.ts`, `player.ts`, the client, and an NPC's file that someone else wrote. Open an issue first: what your quest needs, why, and how you would do it. Finish what you can without it |
| **Never by hand** | what a tool makes: `data/rs3/spawns/`, `tutorial-spawns.json`, `cs2-opcodes-952.json`, and in `data/rs3/wiki/` the `spawns-*` and `npc-*` files |

Every file in `quests/` and `npcs/` is loaded as soon as it is there, and one that is broken stops the server and the tests. So run your test after each step.

## When something of someone else is broken

Errors at the start name the file. If it is not yours:

1. Bring your branch up to date: it may be mended already.
2. Still broken: open an issue with the message. Don't mend it in the pull request of your quest.
3. "Both have ..." names your file too? Then it is yours to solve: another `ask`, another place, or use what is there already.

## An agent never

- opens or changes `.local/players`, `.local/accounts` or `.local/backups`, or uses port 8201: the characters of the person it works for
- stops a program it did not start. It stops its own by the process number, never all of `node`
- puts account names, chat or lines of a recording into a file, a picture or a pull request

## Your own server

`npm start` uses port 8201 and the characters in `.local/players`: those of the person you work for. An agent takes others.

**Port:** for a quest 8500 + its config number, for anything else one from 9100 to 9199.
**Folder:** `.local/scratch/<port>/`, which is not tracked. Everything that is not for keeps goes there.

```sh
PORT=8527; MINE=".local/scratch/$PORT"; mkdir -p "$MINE"
export RS3_PORT=$PORT RS3_CLIENT_DIR="$MINE/client" RS3_PLAYERS_DIR="$MINE/players" RS3_SPAWN=3245,3206,0
node scripts/build-client.mjs                                      # once, and again when the client changed
node packages/rs3-server/src/main.ts > "$MINE/server.log" 2>&1 &
echo $! > "$MINE/pid"
```

`RS3_SPAWN=x,y,plane` is where new characters begin; they also skip the making of one and the tutorial. Open `http://localhost:8527/?name=Test%20One`: another name is another new character. The server reads the code when it starts, so start it again after a change. Stop it with `kill $(cat "$MINE/pid")`. In another shell the first two lines have to come again.

| You see | It is |
|---|---|
| "This site can't be reached" | the server did not start: `server.log` says why, mostly a file with a mistake in it |
| "The game was updated. Please reload the page." | what client and server say to each other has changed: build the client again and start the server again |

**To begin in the middle of a quest:** let a character enter once and leave, stop the server, change its file in your `players` folder, e.g. `player-test%20one.json`, and start again. `x`, `y` and `plane` are where it stands; `varps` has the variables, e.g. `"2324": 3` ("Progress" in the answer of `tools/quest.ts`); `skills.xp` is in tenths. Only in your own folder.

**In a headless browser, with a real mouse:** `tools/play/quester.ts` has the clicks. It needs Chrome or Edge (`RS3_BROWSER` is the path of another one like them). Put this in `.local/scratch/<port>/play.ts`:

```ts
// scratch/play.ts
import { quester, sleep } from "../../../tools/play/quester.ts";

const me = await quester("http://localhost:8527/?name=Test%20One", "q27"); // the second begins the names of the pictures: they all go into `.local/pictures`
try {
  await me.ready();
  await me.meet(456);                           // talks to them, and follows those who walk about with the mouse until they answer
  await me.read("aereck");                      // clicks on to the next choice or the end; a picture of the first page: .local/pictures/q27-aereck.png
  await me.pick(0, "topics");                   // the first answer
  await me.read();
  await me.until("the offer", "L.seen().includes(1500)");
  await sleep(1500); await me.pic("offer");
  await me.press("1500:410");                   // Accept; 1500:407 is Not Right Now
  await me.read();
  await me.journal("journal-1", "The Restless Ghost"); // a picture of it, opened from the quest list
  await me.walk(3208, 3154);                    // on this floor, through doors too; no further than about 60 tiles in one go
  await me.bag();                               // opens the backpack, which is closed for a new character
  await me.item(552, "Wear");
} catch (e) { me.say("FAILED", String(e)); await me.pic("FAILED"); } finally { await me.close(); }
process.exit();
```

```sh
node .local/scratch/8527/play.ts > .local/scratch/8527/play.log 2>&1 &    # without a time limit
```

- **Only one browser runs at a time on this computer.** Another waits for its turn. So run it in the background, play many steps in one go, and let your script begin at any step, for when it fails in the middle.
- `me.npc(id, "Attack")`, `me.loc(id, x, y, "Open")`, `me.item(id, "Read")`, `me.take(x, y)` click on other things. `me.until(what, expression)` waits: 1184 is an NPC that speaks, 1191 the player, 1188 a choice, 1189 an item, 1186 a message, 1244 the end of a quest. `me.run("L.items()")` is what the backpack has, `me.run("L.bit(10791)")` a varbit.
- `me.read()` clicks on the player's own pages too. After it, wait for what comes next, not for a page it has passed.
- Another character in the same browser: `await me.p.go(url); await me.ready();`.
- Look at the pictures: "no error" is not "right".

## The pull request

It is read by someone who was not there. Exact and short:

1. **What can be done now**, in one or two sentences.
2. **Files**: anything shared or of the engine that you changed, and why.
3. **Stages** (a quest) and **sources**: pages with revisions.
4. **Verified how**: each point of the guide's "Done when" with the test or picture. Say plainly what you did not check, and what failed.
5. **UNRESOLVED**: each guess and what you did instead.
6. **Wishes** for the engine, and what you saw broken elsewhere.
7. The row in QUESTS.md brought up to date.

## Briefs to copy

### A quest

```
Add the quest "<NAME>" to this project, so that it can be played from start to end.
Read CONTRIBUTING.md, docs/TEAMWORK.md, docs/NPC-GUIDE.md and docs/QUEST-GUIDE.md first, then packages/rs3-server/src/content/quests/cooksAssistant.ts.
Start with: node tools/quest.ts "<NAME>"
Check that its row in docs/QUESTS.md is free, and write <YOUR GITHUB NAME> and the date there.
Write all dialogue in your own words. Cite wiki pages with their revision. Mark what you can't find out as UNRESOLVED.
Done is the checklist in QUEST-GUIDE.md part 7, with evidence for each point. At the end write the text of the pull request as in TEAMWORK.md. Don't push anything before I have read it.
```

### An NPC

```
Bring the NPC "<NAME>" in <PLACE> to life in this project: its talk, its other menu options.
Read CONTRIBUTING.md, docs/TEAMWORK.md and docs/NPC-GUIDE.md first, then packages/rs3-server/src/content/npcs/gillieGroats.ts.
Start with: node tools/npc.ts "<NAME>"
Write all dialogue in your own words. Its talk must fit before, during and after the quests that are written already. No new quest.
Done is the checklist in NPC-GUIDE.md part 8, with evidence for each point. At the end write the text of the pull request as in TEAMWORK.md. Don't push anything before I have read it.
```
