# Writing content

This page has the rules and calls. **To add an NPC, follow [NPC-GUIDE.md](NPC-GUIDE.md); to add a quest, [QUEST-GUIDE.md](QUEST-GUIDE.md).** [QUESTS.md](QUESTS.md) says which quests there are and which are free to take, [TEAMWORK.md](TEAMWORK.md) how several agents work side by side.

Content is everything that happens when a player does something: who says what, what a tree gives, how a quest goes. It lives in `packages/rs3-server/src/content/`, one module per subject. A module is a function that says what it handles; `content/index.ts` switches it on.

```ts
import { HIGH_RESOLUTION } from "../../../rs3-mechanics/src/chance.ts";
import { gather } from "../gathering.ts";
import type { Content } from "../content.ts";

const FISHERMAN = 25274, SPOT = 25285, NET = 303, SHRIMP = 42298;
const PROGRESS = 39917; // a varbit of the game's cache

export function fishing(game: Content) {
  game.onTalk(FISHERMAN, async (player, fisherman) => {
    if (player.vars.bit(PROGRESS) === 0) {
      await fisherman.say("Do you want to learn to fish?", "happy");
      const answer = await player.choice(["Yes, please.", "Not now."]);
      if (answer === 1) return;
      player.give(NET);
      await player.objectBox(NET, "You get a net.");
      player.vars.setBit(PROGRESS, 1);
    }
    await fisherman.say("The fish are over there.");
    player.hint(0, player.world.npcs.nearest(SPOT, player) ?? null);
  });

  game.onNpc(SPOT, "Net", (player) => gather(player, {
    skill: "fishing", tool: { kind: { items: [NET] }, missing: "You need a net to catch these." }, animation: 24930, every: 4,
    rewards: [{ item: SHRIMP, xp: 10, chance: { profile: HIGH_RESOLUTION, endpoints: { low: 48, high: 256 } }, message: "You catch some shrimp." }],
  }));
}
```

## Scripts

Handlers of things in the world and of items run as a **script** of the player: an async function that goes on with the game's ticks (0.6 seconds). A player has one script at a time. It ends at its next `await` when the player walks off, uses something else, presses Esc or leaves; the next script begins once the `finally` blocks of the one before have run. So:

- `await` everything that waits. Give things and set variables right after the step that earns them.
- A script that takes the place of another begins only when that one has ended, which can be after everybody's turn in the tick. `World.use` looks up the item then: a handler gets what is in the slot or on the ground by that time, and does not run when it is gone. After an `await` of your own, look again yourself.
- Use `player.tidyAfter(async () => { ... }, () => undo)` to clean up what the player's next script may use too: a window, an animation, being in a list. It undoes at once when something else begins; a `finally` runs after the first steps of the next script, and would close the window that one just opened. Never catch everything.
- `player.uninterrupted(async () => { ... })` keeps the player from walking, using things or clicking buttons meanwhile, e.g. in a cutscene; only a button the script itself waits for works. Esc does not end it: the client takes the page away by itself, and `Dialogue.again` puts it back. `player.locked = "world"` closes the world but leaves the interface alone.

Handlers of buttons and events are called at once. Use `player.start(async () => { ... })` there when something has to wait. `world.after(ticks, ...)` is for things that go on without the player.

| To wait for | |
|---|---|
| a dialogue | `npc.say(text, mood)`, `player.say(text, mood)`, `player.messageBox(text)`, `player.objectBox(item or [a, b], text)`. Text wraps by itself. |
| an answer | `player.choice([...])` gives the index; `player.askNumber(question)`, `player.askText(question)` |
| time, a place, a state | `player.delay(ticks)`, `player.walkTo(x, y)`, `player.until(() => ...)` |
| a click on the interface | `player.click("1477:774", ...)` |

`player.talkTo(npc)` gives a speaker outside `onTalk`; with an id instead of an NPC, someone who is not there. `speaker.held(text, mood, ticks)` is a page that can't be clicked away at first: it has no button for that many ticks, and then waits for the click like any other. With `{ goesOn: true }` it never gets one: the script goes on after the ticks, and the page stays through `delay` and `until` until the next page comes or the script is over [C].

## What to handle

`onTalk`, `onNpc`, `onLoc`, `onItem`, `onGroundItem` take an id, a list of ids or `"any"`, and the menu option as the game shows it. `onItemOnItem` (whichever was clicked first: the handler gets them in your order), `onItemOnLoc` and `onItemOnNpc` take two ids, `onItemOnPlayer` the item's. `onPlayer` takes the option on another player (the server sends which options there are). `onButton` and `onDrag` take a component. `onStart` (the world is there; locs that content puts down and the map does not have are made known here with `ground.loadConfigs`, or they block nothing), `onNewPlayer`, `onEnter`, `onReady` (the client has loaded and built the screen, which may be long after `onEnter`; once for each time a player enters), `onCharacterMade` (a new player finished the creation screen and begins the game), `onNpcDeath`, `onDeath` (a player fell, and stands where the dead wake up), `onLeave` (a player goes, before they are saved), `onLevelUp`, `onFightXp` (a fight gave XP in its style: which, and how much before any bonus), `onEquip` (put on; nothing tells what is taken off, for that there is `keepBit`), `onToolbelt`, `onSpell` (one set to be cast by itself), `onWalk` and `onArrive(area, ...)` (on foot or by a teleport, a door or stairs; not who enters the game there) are events. A `player.start` in `onArrive` ends the script that brought the player there. Content for an id goes before content for `"any"`, and before the ordinary doors and stairs. Two functions for the same thing are an error; see "Several files, one NPC" for how files share one. "Examine" needs no handler: without a text it says the name, and `game.examine` gives it one.

`useFrom(loc, tiles)` is for a loc that is used from a distance, such as the Well of Souls from 4 tiles. `talkFrom(npc, tiles)` is the same for an NPC: nobody walks up to them while they are that near.

The player has already walked there, and the server has checked that the thing is there, in reach and theirs. Check only what your content needs.

## Quests and NPCs

Every `.ts` file in `content/quests/` and `content/npcs/` is switched on by being there. It has a default export that takes `game`. `content/quests/cooksAssistant.ts` is the worked example, `content/npcs/cook.ts` the ordinary talk of the same NPC. What helps a big quest goes in a folder of its own, e.g. `content/quests/bloodPact/`: folders in there are not switched on.

Tags: **[C]** the cache 20261212, **[I]** inferred, **[U]** not known, "wiki ..." a page of the RuneScape Wiki with its revision. `CAPTURE_VERIFIED` means seen in a recording. Write dialogue in our own words; never paste the game's or the wiki's.

### A quest in one file

```ts
export default function cooksAssistant(game: Content) {
  const quest = game.quest(257, {
    picture: CAKE,                                         // the item in the completion window [U: not in the cache]
    journal: (player) => [                                 // once it has begun; *names* stand out
      { text: "I promised the *Cook* three things.", done: true },
      { text: "He needs an *egg*.", done: quest.isDone(player) || player.backpack.has(EGG) },
    ],
    // reward(player) { ... }                              // only what the cache has in words: lamps, choices, unlocks
  });
  game.onTalk(COOK, { ask: quest, when: (p) => quest.isNew(p), async run(player, cook) { ...; if (await quest.offer(player)) await quest.accepted(player, async () => { ... }); } });
  game.onTalk(COOK, { ask: quest, when: (p) => quest.isGoing(p), run: handOver });
}
```

- **Never type what the cache has:** name, variable, begun and done values, requirements, points, items, plain experience, the overview. `quest.config` has it. `node tools/quest.ts "<name>"` prints all of it, with the number to give (the config's; the one in the list, `key`, is another).
- **The server refuses to start, and says why,** when the quest is not in the list, has no one saved variable, has the same value for begun and done (Lair of Tarn Razorlor, Wandering Ga'al [C]), shares values of its variable with another quest that is written, or gives experience that only a `reward` function can give.
- **Stages are values of the quest's own variable**, from `started` to below `done`. The list, the journal, and the NPCs and locs that change with it follow by themselves, and it is saved. How to choose them: [QUEST-GUIDE.md](QUEST-GUIDE.md#3-plan-the-stages).

| | |
|---|---|
| `isNew`, `isGoing`, `isDone`, `stage`, `at(player, 10, 20)` | where the player is |
| `canStart`, `start` | `start` checks the requirements and gives false when something is missing |
| `await offer(player)` | the game's overview with Accept and Not Right Now; names what is missing; begins it. Gives whether it has begun |
| `advance(player, stage)` | only forwards: false when they are there already or further. The last stage is `finish`, not this |
| `finish(player)` | once; gives everything, then the window, the music (`jingle` of the plan, one or several at once), the achievement and the summary. With `{ celebrates: false }` only what is given: the rest is `celebrate(player, quest)` in `content/questBook.ts`, e.g. after a film |
| `accepted(player, talk)` | runs the talk that follows "Accept"; once it is over, or the player walks off, the quest is the active one, unless that talk ended it. Every quest that begins with talk uses it |
| `setActive(player, quest.config)`, `setActive(player, null)` | `content/questBook.ts`: the quest that stands out in the lists. The live game sets it after the talk that follows "Accept" (`accepted` does that), or after the first scene [C], where a quest calls it itself; `finish` ends it. The objective window follows it from then on, and the arrow to where it begins goes [C] |
| `achieve(player, number)` | `content/questBook.ts`: an achievement besides the quest's own, e.g. in `reward`. Only for telling: whether it is done the game sees from its variables. Several are told of one after the other; the words, the picture and whether it is a "step" come from the cache |
| `questState(player, "Cook's Assistant")` | "new", "going" or "done", of any quest and from any file (`quests.ts`) |
| `questMissing(player, "Cook's Assistant")` | undefined when done, or what to tell. For everything else that asks for a quest. Both take the name in the quest list and throw when there is none. Recipes, Slayer tasks with `quest`, and equipment (params 743, 744 [C]; only for quests that are written here, since nobody could do the others) use it already |
| `owns(player, item)`, `award(player, item, amount)` | has it in the backpack, worn or in the bank; gives it, and what has no room goes to the bank, with a message |

Quests that share a variable [C]: Recipe for Disaster (30), Another Cook's Quest (298) and Defeating the Culinaromancer (307) have varbit 12708 from 1; Dimension of Disaster (371) and Coin of the Realm (372) varbit 27209 from 5. Beginning one begins the other, so only one of each group can be a `game.quest`; its file has to do the whole series, and nobody has written how. Buyers and Cellars (336) and its miniquests (413 to 415) share varbit 9022 one after the other and work as they are: each needs the one before.

**Lamps and tomes** work by themselves (`content/lamps.ts`): `reward` only has to `award(player, 41379)`. Their experience, level and skills are in the cache [C]: params 58 (experience in tenths), 124 (level) and 4242 (skill); without 58, as the one of The Blood Pact (30358), the quest's file has to say what "Rub" does. One for a single skill asks first, in the game's own window [C]: `if (await confirm(player, title, text, { yes, no, picture }))` in `content/confirm.ts`, for everything that is gone for good.

### Nothing twice, nothing lost

A script can end at any `await`: the player walks off, presses Esc, or leaves. What stands between two `await`s happens whole. So:

- **Taking:** say the last line first, then look again, then take and go on without an `await` between: `if (!hasAll(player)) return; for (...) backpack.remove(...); quest.advance(player, 20);`. `remove` gives false when there are too few.
- **Giving a quest item:** `advance` first, then `award`. `advance` gives false the second time, so `if (quest.advance(player, 20)) award(player, KEY)` can't give two.
- **Lost items:** someone drops the key. Let who gave it give it again: `when: (p) => quest.at(p, 20) && !owns(p, KEY)`.
- **`finish` last.** It sets the variable first and waits for nothing; `reward` must not wait either. A reward with a choice: give the item, or open the choice from what the player does later.

### Several files, one NPC

`onTalk`, `onNpc`, `onLoc`, `onItem`, `onGroundItem`, `onItemOnItem`, `onItemOnLoc`, `onItemOnNpc` take either a **function**, what happens ordinarily, of which there is one; or a **part**, of which any file can have more:

```ts
game.onLoc(RANGE, "Cook at", { ask: quest, when: (p) => !quest.isDone(p), run: keepOff });
```

- `when(player)`: any function of the player, asked at the moment of the click. Keep it cheap and let it change nothing.
- `ask`: what the player picks it by, when another file's applies too; otherwise nobody is asked. A quest gives the live game's "Talk about 'Cook's Assistant'." (wiki "Cook's Assistant/Quick guide").
- `first`: goes before the others, without a greeting.

What happens, in this order:

1. The thing as the player sees it, then as it is placed, then `"any"`. The first of these that has something for this player decides.
2. No part applies: the ordinary function. No such function: the next of 1, then stairs and doors.
3. Parts that are `first` leave the others out. One left: it runs. Several: the player picks.
4. Talking to an NPC otherwise: what `onGreet` says, then the parts to pick from, and last "Talk about something else." for the ordinary talk, or "Goodbye.". [U: but for the quests' own lines these are our words; the live menu was not recorded.]
5. The order is fixed: files of `quests/` by name, then `npcs/`, and within a file as written. More than five go on another page.

An error at the start, naming both files: two ordinary functions for the same thing; parts of two files for the same thing with the same `ask`; one quest or `fighter` twice; an NPC or item that two files put in the same place (unless both have a `when`), or that the spawn files have by now. Parts of one file with the same `ask`: the first that applies goes.

**Buttons** have no menu to pick from. `onButton` takes a function, or `{ when, run }` for some players only, which goes before the function. When two files' apply at one click, neither runs and the server's log names both. A quest that opens a window of its own waits for its buttons with `player.click(...)` instead.

### What is only there during a quest

| | |
|---|---|
| an item on the ground | `game.itemSpawn({ item, x, y, plane, every, when })`; back after `every` ticks. What always lies there: `data/rs3/wiki/item-spawns.json`. On a table it lies on top by itself (loc opcode 75 [C]) |
| an NPC | `game.npcSpawn({ id, x, y, plane, when })`: everyone for whom `when` holds sees the same one. A player who talks to it keeps seeing it until the talk is over. `world.npcs.spawn({ id, x, y, plane }, player)` in a script makes one of their own, which goes when they leave or it dies. One that stays where nobody can step next to it, such as a banker, is dealt with from 2 tiles off, across the counter |
| a cutscene | `await cutscene(player, async () => { look(player, shot); ... })` in `content/cutscene.ts`: nothing but the world on the screen, between two fades, put back however it ends. A fourth argument has the pace of the fades, whether it begins or ends in black (`begins: "dark"`: until `play` clears it itself), `ends: "open"`: over as it begins to clear, so that the next page comes with the light, `back`, what goes on at the end with the windows there and the screen still black, and `after`, what to do while the screen is black at the end (`Staging`). After it the player can click again, which ends the script: what must follow goes into `after` or `world.after`. Who talks in it: `player.talkTo(NUMBER).say(...)`, so that nobody turns to the player, who is out of sight; `npc.goal = tile` walks them. Point the camera before the first wait; `look(player, from, to, { place: 26, target: 197 })` lets it go there slowly. With the numbers of a recorded `cam_moveto`, add `accel` ([captures.md](formats/captures.md)), and write the points as `tile(x, y, ground, height)`, inside `leaning`. A shot can have its `view` (`PLAYER_VIEW`, `VIEWS`), and `shotIn(copy, shot)` is the same one in an instance. `await black(player, () => { ... })` is a break in the middle: everyone moves while the screen is black, and the next shot belongs right after it, without a wait. `fade(player, -7, { force: true })` is black at once. `tutorial/cutscene.ts` and `quests/restlessGhost/farewell.ts` are examples. Heights are above the sea, 512 to a tile; that of the ground at a place is `rs3.world.groundHeight(x, y, 0) * 512` in the browser's console, and a camera 1,500 above it looks over people's heads. `travel(player, tile)` goes somewhere behind a black screen. In a cutscene that goes to another place, send the camera there (`look`) before you wait for `player.loading`: the client loads what the camera looks at, and else never says that it arrived. |
| a film of pictures | `await film(player, 2)` in `content/film.ts` plays one of the nine that the cache has ([formats/films.md](formats/films.md)) and goes on when it is over, also inside `cutscene`. Nobody can walk or click meanwhile. What comes next belongs into the same tick, behind `fade(player, -3, { force: true })`. Music and sounds are muted by it; a song for afterwards is asked for before. `{ skip: true }` shows the game's button to skip it: off until the owner decides. |
| a place of one's own | `const place = world.instances.enter(player, to, exit)` brings them into a copy of the map where nobody else comes, undefined when all 3 are taken: say so. Wait for `player.until(() => world.ground.ready(player.x, player.y))` before touching its locs. `place.at(tile)` is a tile of the map in it. Put down NPCs (`npcs.spawn(place.at({ id, ... }), player)`) and change locs as you like: all ends when the player is brought anywhere else, dies or leaves the game; what they left lying is at `exit` then, and so is their gravestone. Keep no progress in it: arrange the next visit by the quest's stage. Locs that the map does not have: `world.ground.loadConfigs?.([ids])` in `onStart`. `content/quests/bloodPact/` is an example |
| an NPC that comes along | `npc.follows = player`; `null` ends it |
| something a monster leaves | `game.drop(ids, { item, chance, when })`, from any file |
| what "Examine" says | `game.examine("npc", id, text or (player) => text)`; undefined leaves what it says otherwise |
| a loc or NPC that looks different | its morph in the cache: set the variable, nothing else ([places.md](places.md): what finished quests change, and Fort Forinthry). One that can be worked out from the stage, the items or what is worn is never set: `game.keepBit(varbit, (player) => ...)`, once for each varbit, asked every tick |
| something that is open for a while | `const open = world.locs.replace(loc, id, ticks)`; `world.locs.stay(open, ticks)` lets it stay at least so long from now, e.g. while somebody is busy there. `world.locs.find(id, tile)` says whether it is there |

### A fight in a quest

```ts
const CRYPT = { from: { x: 3, y: 4 }, to: { x: 9, y: 9 }, plane: 0 }, bosses = new WeakMap<Player, Npc>();
function meetBoss(player: Player) {
  if (!quest.at(player, 30) || bosses.has(player)) return;
  const boss = player.world.npcs.spawn({ id: BOSS, x: 6, y: 8, plane: 0 }, player); // theirs alone
  bosses.set(player, boss);
  player.world.combat.provoke(boss, player); // it strikes first; without this it waits to be hit
}
const flee = (player: Player) => { const boss = bosses.get(player); if (boss) player.world.npcs.remove(boss); bosses.delete(player); };
game.fighter(BOSS, { attack: 1, death: 2 }); // animations; life points come from data/rs3/wiki/npc-life-points.json or `lifePoints`
game.onArrive(CRYPT, meetBoss);
game.onNpcDeath((player, npc) => { if (bosses.get(player) === npc) { bosses.delete(player); quest.advance(player, 40); } });
game.onDeath(flee); // they stand in Death's office or Lumbridge by now: what is to begin again begins when they come back
game.onLeave(flee);
```

| Of `game.fighter` | |
|---|---|
| `attack`, `flinch`, `death` | animations: as it strikes, is hit, dies. `node tools/npc.ts <number>` lists those of its kind |
| `sounds: { attack, miss, hurt }` | lists, one of each is heard at a time; each can be left out. Also with `blow` |
| `lifePoints`, `aggressive` | where the wiki's data has nothing, or something wrong |
| `falls`, `respawn` | ticks from its death until it is gone, and from then until it is back |
| `spell` | instead of `attack`, for who casts: its movement, what flies, what lands, the sounds. `{ ...STRIKE, cast: { animation: 35221 } }` borrows the blast of a dark wizard (`content/monsters.ts`) as long as nobody knows the right one |
| `curse` | a spell that it casts once, first, and that takes levels |
| `lands` | ticks from its blow until that lands |
| `drops`, `mayAttack` | what it leaves (other files: `game.drop`); asked before every attack, to refuse with a message |
| `hunts`, `keepsWounds`, `rooted` | goes for other NPCs; does not heal after a fight; never leaves its place |
| `yields`, `falling`, `blow` | below |

How often and how hard it strikes, and whether by hand, bow or spell, is in the cache. One that is to go by itself after a while: `world.after(200, look)`, where `look` does nothing if it is gone, asks again later while `npc.dying` or `world.now - npc.fought < 20`, and else calls `npcs.remove` (`rise` in `restlessGhost.ts`).

An NPC of one player is gone for good when it dies; others come back after `respawn` ticks. A player who gets far away from it leaves it standing, and can go on fighting it. One who gives up instead of dying becomes another NPC: `yields: ID` in `game.fighter`; `onNpcDeath` hears of it as that one, which stays. An enemy with blows in turn, with projectiles and several hits: `blow: (before, random) => Blow`; one that never leaves its place: `rooted: true`; what else happens as it falls: `falling(npc)`. `content/quests/bloodPact/cultists.ts` has all of them. A player who dies can lose what they carry ([a death](mechanics/constitution.md#a-death)); where a quest is kinder, `game.safeDeath((player) => here(player) ? TILE : undefined)` says where they wake with everything, and `onDeath` hears of it after that.

### Test it

`test/cooksAssistant.test.ts` plays a whole quest by packets, walks off and leaves at every page, and comes back; copy it, or `test/restlessGhost.test.ts` for one with stages and an enemy. [NPC-GUIDE.md](NPC-GUIDE.md#7-test-it) lists the clicks. The world and the clicks are in `test/playWorld.ts`: give it where to start and which other places to load. `test/scenes.test.ts` has a boss, a cutscene and lamps, `test/quests.test.ts` the rules of the engine.

Not there yet: the special requirements of 34 quests (script 7087; their quests can't be started) [C], lamps whose worth depends on the level ("Small XP lamp", "Huge XP lamp") and five with rules of their own (`OWN_RULES` in `lamps.ts`) [C], the jingles of quests that nobody recorded (one that is known: `jingle` in `game.quest`), the history arrows of the window.

## What to do with it

| | |
|---|---|
| Items | `player.backpack`, `worn`, `bank`: `add`, `remove` (false when there are too few), `has`, `count`, `space(item)` (how many more fit), `free` (empty slots). `player.give` drops what does not fit. `hasTool` looks on the tool belt too. `openBank(player)`. |
| Points | `player.setLifePoints(amount)`, `player.restorePrayer()` |
| Skills | `earn(player, "cooking", 50)`; `player.skills.level("cooking")` with boosts, `base` without; `gather`, `produce`, `repeat`, `chooseTool`. See [mechanics/README.md](mechanics/README.md): formulas, recipes, definitions with their source. |
| Chance | `world.random()` in place of `Math.random()`, so that tests can choose |
| Variables | `player.vars.get/set` (varps), `bit/setBit` (varbits), `setClient` (varcs). The ones the cache marks as kept are saved, also the varcs that the interface's own scripts change: the client tells those with `keep_varcs`. |
| Interface | `player.screen`: `openPanel("backpack")`, `closePanel`, `openModal(group)`, `openWindow(number, ...groups)` (the big window; set the varbit `WINDOW_NUMBER` first), `text`, `hide`, `show`, `events`, `script`, `highlight("1473:5", ...)`. All panels are in `panels.ts`; they open when a player enters, so content that keeps some back closes them in `onEnter`. A panel opens as the cache has it, also after a cutscene: what the server writes into one belongs into `screen.fills`. An open panel is seen once the player clicks its button in the ribbon. |
| Seen by all around | on players and NPCs: `animate`, `takeStance`, `shout`, `graphic`, `face`, `turnTo`, `hit`, `bar`, `noise` (a sound from where they are); on NPCs `become(type)`, `rename(name)` ("" = no name), `disable(options)` (bits of the options that do not work; 255 = all) |
| Seen by one player | `message` (with a `MessageKind` and a name for one from another player), `sound`, `music` (until the next place with songs of its own; `musicHere(id, here)` for a scene: it ends when `here()` is no longer true, by whichever way the player left, and the place's songs go on; the songs of places are in `data/rs3/mechanics/songs.json`), `jingle`, `hint`, `trail`, `camera` (turns the player's own; `turnView(player, yaw)` in `content/cutscene.ts` takes the numbers of client script 179 as a transcript has them; for a film see "a cutscene" above), `minimap`, `graphicAt` |
| NPCs | `world.npcs.spawn({ id, x, y, plane }, player)` makes one only that player sees; `remove`, `hide(npc, ticks)`, `nearest(id, player)` among those that this player can see. `player.hideNpcs(id)` hides a kind from one player. Ordinary NPCs are in `data/rs3/spawns/` and `data/rs3/wiki/spawns-*.json`. |
| Objects | `world.locs`: `replace(loc, id, ticks)`, `add`, `animate`; `walkThrough(player, door, openIds, { sounds, opened })` in `passage.ts`. A loc or NPC that the cache lets a variable pick looks, is named and has the options of what that player sees: set the variable, nothing else. A handler can name the id the player sees, or else the one that is placed there. |
| Places | `world.teleport(player, tile)`, `world.instances`, `world.groundItems.drop(item, tile, player)`, `world.projectile(from, to, ...)`, from an NPC or player to another or to a tile |
| Fights | `game.fighter(id, { attack, flinch, death, sounds, spell, curse, aggressive, keepsWounds, falls, falling, yields, rooted, blow, lifePoints, respawn, drops, hunts, mayAttack })`; `world.combat.start(player, npc)`, `provoke(npc, player)` the other way round; see "A fight in a quest" |

## Trading

`content/trade.ts`, as in two recordings of one trade [C]. What to know when you write something that takes or gives items:

- An offered item is not in the backpack any more. It waits in `player.offer`, a container that is saved like the others, so it is always in one place. `giveBack` returns it when the trade ends in any other way than by both accepting twice: a cross, Esc, walking, a teleport, death, leaving. If the server stopped in between, it comes back on entering. With a full backpack it goes to the bank.
- `swap` works out both new backpacks first and gives nothing unless both fit. Then both players are saved in one call: `World.save(a, b)` writes a journal first, so that no crash leaves the item with both or with neither (`saves.ts`).
- While `player.trade` is set, the backpack and the worn things can't be used, and no big window opens. Whatever opens in the middle ends the trade.
- An item can be traded unless the cache says it can't (`untradeable`).
- The windows fit beside each other from 925 pixels wide. In a narrower one the backpack at the side, which the game's own script 10398 places, covers the right of the other one's offer; the window that asks for certain still lists everything. UNRESOLVED whether the live game does the same. So 925 is the least width we support for trading.

UNRESOLVED, as the recordings have one item, one refusal and one exchange. The choices are ours and marked in the code:

| Open | Choice |
|---|---|
| How long a request can be answered | 100 ticks, up to 15 tiles away |
| How long the other one can't accept after a change, and whether every change clears both acceptances | 3 ticks; always |
| What the server sends for the marks on a removal | scripts 143 and 146 |
| The words when someone is busy, has no room, offers something that can't be traded, asks for a value or a loan | our own |
| When it looks for room | at each first acceptance, and again at the exchange |
| What things are worth | the cache's value (bones 26); the live game said 166, from a price table that we don't have |
| The money pouch and loans | none: the button for the pouch is hidden, "Lend" says so. Coins from a sale are in the pouch: "Withdraw Money Pouch" under the backpack brings them where they can be offered |
| An item that becomes another one when traded (param 3758, one item) | refused |
| Being attacked meanwhile | the window stays, and the player does not hit back |

## Shops

How to give an NPC a shop is in [NPC-GUIDE.md](NPC-GUIDE.md#shops). The window is 1265, as in one recording at Bob's: opening, a free sample, a purchase, a sale, closing [C].

| | |
|---|---|
| `data/rs3/wiki/shops.json` | who keeps which container, and what the cache can't say. No items, amounts or prices |
| `rs3-mechanics/src/shops.ts` | the prices, by the rules of client scripts 2720 and 6077 [C], and how stock comes back. `test/shopPrices.test.ts` compares them with the scripts themselves |
| `src/shops.ts` | `Visit`, one player at one shop: what is there (`slots`), `price`, whether it `wants` an item, and `deal`, **the only function that moves things**. It works everything out and then changes everything, with no `await` between |
| `content/shop.ts` | the window, its buttons, "Trade" of every NPC, `openShop(player, container)` |

- **Each player has a stock of their own** (wiki "Shop" revision 37329109), so two never compete for the last one. It is in `player.counters` (`shop 1:1357`, and `shop 1 at` for the minute), only as long as it differs from normal, and so it is saved together with the coins and the backpack.
- A click names only a slot. So no slot of the list moves while the window is open, `deal` looks at the slot again, and a click on the Sell tab counts only when the slot still has what the player saw there.
- What a window's scripts read has to be there before they run: `container.tell()` sends the changes at once and not after the tick.
- Coins are paid from the money pouch first, then from the backpack, and a sale pays into the pouch.
- The shop closes when the player leaves the tile, however that comes about.
- `onDeal` hears of every deal; `test/hostile.test.ts` counts all items and all money with it, after every tick of random clicks.

Shops with more than one container in the cache. The list has the plain one, and nobody has written yet who gets which: `game.shop(container, { stock })`. What differs is [C]; on what it depends is for the wiki's page to say [U].

| Shop | Plain | The others |
|---|---|---|
| Candle Shop | 48 | 547 also black candles |
| Hickton's Archery Emporium, Aaron's Archery Appendages | 49, 81 | 466, 457 also the skill's cape; 467, 458 the trimmed one; both have more of the rest |
| Daga's Scimitar Smithy | 224 | 251 also dragon scimitars |
| Slayer Equipment | 231, 632 | 538, 633 also broad arrowheads and unfinished broad bolts |
| Magic Guild Store (robes), Ignatius's Hot Deals | 232, 558 | 461, 559 also the cape; 462, 560 the trimmed one |
| Runecrafting skillcape, Invention skillcape | 459, 791 | 460, 792 the trimmed one; 848, 849 also the master capes |
| Ali's Discount Wares | 252 | 309, 310 blackjacks; 311, 312 clothes; 313, 314 runes |
| Battle Runes | 276 | 277 ten times as many of most |
| Baba Yaga's Magic Shop | 418 | 419 also astral runes |
| Iffie's Random Costume Shop | 683 | 684 the princess's clothes in place of the prince's |
| The Max Cape Marketplace | 732 | 928 the capes with an inverted hood |
| Construction Supplies (Prifddinas) | 739 | 740 twice as many |
| Zaff's Superior Spellcasting (New Varrock) | 760 | 765 also spider silk |
| Warriors' Guild Armoury | 843 | 844 axes and the like, 845 maces, 846 armour |
| Survival Shop | 868 | 869, 870 the same goods |

UNRESOLVED; the choices are ours and marked in the code:

| Open | Choice |
|---|---|
| How fast stock comes back, and whether it does while one is away | 1% of the normal stock a minute, at least 1; by the clock, also while away |
| How fast free samples come back | all at midnight (UTC), `SAMPLES_RESTOCK` in `src/shops.ts`: by the minute one could take them and sell them in the same general store without end |
| Too little money for what was asked, or for "All" | nothing is bought |
| When the window asks "Are you sure?" | above 100,000 coins to pay and 30,000 to get, the limits in the varps 4879 and 4878; 0 is never |
| What no shop buys, besides what can't be traded | enum 924 (partyhats and the like), items with param 3759, and every kind of money |
| How many are sold at once | 500, click again for more |
| What is chosen after a sale | nothing, also when there is more of it |
| What traders say whose shop is not in the list | that they have nothing to sell at the moment |
| The Help button, dragging, the kind of the chat lines | a message; nothing; ordinary ones |
| Battlestaves, of which the window shows a number of its own (script 6093): Haf has 31 in the cache | sells the 16 that the window shows and the wiki names. When a player sells some there on top of the full stock, the number shown stays at 16 |
| "Withdraw Money Pouch" (1473:10, child 4865, option 3) | asks "Enter amount:", as the bank does; the price checker and "Examine Money Pouch" do nothing yet |

Not built: shops with a window of their own, such as 1594, repairs, coins from the pouch in a trade.

## What goes by itself

- Containers are sent after everything else of the tick, all changed slots at once, as the live game does.
- The action bar follows what is worn (`autoBar.ts`): the ability lists are in the cache, and the bar is drawn again when varp 13849 goes up.
- A click on a skill opens its guide and a click on the ribbon's combat button its experience panel (`content/skillGuide.ts`).
- Windows move, resize, lock and close by the game's own scripts (`content/windows.ts`). The settings window and edit mode are in `content/settings.ts`; a setting whose state is one varbit works by itself.

## Testing

`content/tutorial/` is the largest example: a file per tutor or two, each step one block. `test/tutorialPlayer.ts` plays it with a simulated client, up to any step (`playTo`).

`test/island.ts` makes a world with the game's data in which a test can join, click and look at what was sent; see `test/scripts.test.ts`. `test/hostile.test.ts` sends random and hostile packets and checks that nothing breaks, appears or gets lost: add what your content can be made to do wrongly. To try it by hand: `RS3_PORT=8211 RS3_SPAWN=3797,4254,0 RS3_PLAYERS_DIR=.local/players-test node packages/rs3-server/src/main.ts`. With `RS3_SPAWN` new players skip the creation screen. Players are kept in `.local/players/` unless `RS3_PLAYERS_DIR` says otherwise; delete a file there to start over.
