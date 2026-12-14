# Adding an NPC

For someone who has never seen this project and is asked to bring an NPC to life: where it stands, what it says, what its other menu options do, and what "Examine" says. A quest is in [QUEST-GUIDE.md](QUEST-GUIDE.md). All rules and calls are in [CONTENT.md](CONTENT.md); this page is the way through them. If others work at the same time, read [TEAMWORK.md](TEAMWORK.md) first.

Run everything from the repository's root, in Git Bash. **[C]** means read from the game's cache, **[O]** seen in a recording, **[I]** our guess, **[U]** unknown.

## 1. Look it up

```sh
node tools/npc.ts cook      # all of that name, one line each
node tools/npc.ts 278       # everything about one
```

The second answers nearly every question you have:

```
NPC 278  Cook  cook
  options:  "Talk to"
  examine:  no text of its own
  1 by 1 tiles,  stands still
  chat head:  older make

Quests the cache links it to (config number):
  Cook's Assistant (257)

Where it stands:
  3209,3215,0  data/rs3/spawns/captures.json

Content files with this number:
  content/npcs/cook.ts
```

| Line | What to do with it |
|---|---|
| options [C] | Each needs a handler, or the player reads "Nothing interesting happens." Some have one for every NPC already (part 5) |
| "It shows each player another NPC" [C] | What stands in the world is an empty number that shows one NPC or another, by a variable. Father Aereck: 456 stands there, and shows 33037, or 33038 once The Restless Ghost is done. You never change who is shown: you set the variable |
| "Other NPCs show it" [C] | The same from the other side: you looked up 33037, and 456 is the one that stands there. A handler may name either number |
| Quests | The ones the cache knows of. The wiki's infobox and text may name more: ask for those too, as far as they are written |
| Where it stands | With how far it walks around, if it does. The whole world has its NPCs, one file for each source: `captures` and `cache` can be trusted, `list`, `virtue` and the wiki's `pins` are older or coarser, so compare the place with the wiki. Nowhere: part 2 |
| Content files with this number | Somebody has written it. Read that file, and part 6 before you add to it |
| Its shop | What its "Trade" opens, with the first things it sells, or that nobody has written down which shop it is: [Shops](#shops) |
| Its animations | Only for who can be attacked: the cache's names of those of its kind, for `game.fighter` (part 5) |
| The same name | Often one per event or quest. Take the one that stands in the world, or that the wiki's page has in its infobox |

When the name on the screen does not find it, the cache's own names may: `node tools/inspect-ui.ts find "gillie" npc`.

**The wiki**, for who it is, where it stands and what it does:

```sh
node tools/wiki-page.ts "Gillie Groats"     # saved in .local/wiki; prints the revision to cite
```

The infobox's `id` must be your number: many share a name, and then the page is called like "Bob" or "Shopkeeper (Lumbridge)". Read the newest lines of "Update history" first; they can have changed where it stands or when.

Facts may be used, with page and revision. Sentences may not: no line of the game, of the wiki or of its transcripts goes into a tracked file. Say the same thing in our own words, in the voice of the character. Best leave the "Transcript:" pages closed: what you did not read you can't copy.

## 2. The file, and where it stands

One NPC, one file in `packages/rs3-server/src/content/npcs/`. It is switched on by being there.

```ts
// content/npcs/shopkeeper.ts
import type { Content } from "../../content.ts";
import { questState } from "../../quests.ts";

const SHOPKEEPER = 520, BREAD = 2309, MET = "shopkeeper lumbridge met";

/** The shopkeeper of Lumbridge's general store (wiki "Shopkeeper (Lumbridge)" revision 37317159; place from a recording). Our words. */
export default function shopkeeper(game: Content) {
  game.onTalk(SHOPKEEPER, async (player, keeper) => {
    await keeper.say(player.counters.get(MET) ? "You again! Did the last one break already?" : "A new face! If it is useful and a little dusty, I have it.", "happy");
    player.counters.set(MET, 1); // after the page that earns it: who walked off has not heard it
    const answers = ["Is there any work around here?", "Can you cook?", "I'm only looking."];
    const answer = await player.choice(answers);
    await player.say(answers[answer]);
    if (answer === 0) {
      const cake = questState(player, "Cook's Assistant");
      if (cake === "new") await keeper.say("The Cook up at the castle has been in here twice today, asking for eggs. I don't sell eggs.", "confused");
      else if (cake === "going") await keeper.say("Aren't you the one who fetches things for the Cook? One job at a time!", "asking");
      else await keeper.say("Not since you saved the Duke's birthday. It is dull without a disaster.", "laughing");
    } else if (answer === 1) {
      if (player.skills.base("cooking") >= 10) await keeper.say("Not as well as you. I can smell it on your sleeves.", "happy");
      else await keeper.say("I can boil water, if somebody watches me.", "worried");
    }
  });

  game.onItemOnNpc(BREAD, SHOPKEEPER, async (player, bread, npc) => {
    await player.talkTo(npc).say("For me? I haven't left this counter since breakfast!", "surprised");
    if (player.backpack.slots[bread.slot]?.id !== BREAD) return; // looked at again after the wait
    player.backpack.set(bread.slot, null);
  });
}
```

It runs, but it is only an example: nobody has written him yet. His "Trade" is not in it because it works already ([Shops](#shops)). `content/npcs/hans.ts`, `bob.ts` and `fatherAereck.ts` are in the game.

**Standing nowhere?** Put it down from its own file, and say how you know the place. Jeffery, the smith of Edgeville, is one whom no data file has:

```ts
game.npcSpawn({ id: 637, x: 3108, y: 3500, plane: 0 }); // wiki "Jeffery" revision 37314339; in no data file
```

A wiki pin can be on a tile where nobody can stand. Look at the place first; it also shows doors, objects and who is there already:

```sh
node tools/tile.ts 3108 3500        # also: x y plane, and how many tiles around
```

| Also | |
|---|---|
| `wander: 3` | walks up to three tiles around, if the cache lets it ("may walk about" in the tool's answer). Only for your own: one from the data walks as far as its row there says |
| `angle` | where it looks, in 1/16384 turns: 0 south, 4096 west, 8192 north, 12288 east |
| `when: (player) => ...` | only those players see it. It is asked every tick and may look at the world too, e.g. whether a coffin is open. Nobody vanishes while the player talks to them |

Never edit the files in `data/rs3/spawns/`, `wiki/spawns-*.json` or `tutorial-spawns.json`: tools make them, and your change is gone the next time. When one of them has the NPC some day, the server refuses to start and tells you to take yours out.

## 3. Talk

- `npc.say(text, mood)` and `player.say(text, mood)`, always with `await`. A box has room for **four lines** [I]: the text wraps by itself, but it does not turn the page. Two short pages are better than a full one.
- Moods: `calm` (when you give none), `neutral`, `happy`, `laughing`, `asking`, `confused`, `surprised`, `shocked`, `worried`, `scared`, `sad`, `stern`, `angry`, `scornful`, `sly`.
- `player.choice([...])` takes one to five answers of one line and gives the number of the one picked, from 0. The player does not say it aloud by itself; let them, as above.
- `player.messageBox(text)` is a box without a speaker, `player.objectBox(item, text)` one with a picture.
- To come back to the choice after an answer, use `for (;;)` and return at the last one (`directions` in `content/quests/cooksAssistant.ts`).
- Walking off or Esc ends the script at the `await` where it is. So after the last page **look again, then take and give in one go** ([CONTENT.md](CONTENT.md#nothing-twice-nothing-lost)).
- To give something, `player.give(item)`; where it must not get lost, `award(player, item)` from `quests.ts`.

**Talk that depends on something** is an ordinary `if`, or a part with a `when` (part 6):

| On | Ask |
|---|---|
| a quest | `questState(player, "Cook's Assistant")`: `"new"`, `"going"`, `"done"`. The name as in the quest list; a wrong one is an error |
| a stage of a quest | only that quest's file knows its stages. Put such talk there, as a part |
| a level | `player.skills.base("cooking")`; `level` is with what a potion does to it |
| an item | `player.backpack.has(BREAD)`, `player.worn.has(...)`; `owns(player, item)` also looks in the bank |
| what was said before | `player.counters.set("hans met", 1)` and `.get(...)`, which gives undefined until then: saved, under a name that begins with the NPC's. Set it after the page that earns it |
| what they wear, or an item that is lost | the cache often has a varbit for it, and other NPCs and locs change with that. `game.keepBit(varbit, (player) => ...)` keeps it right by itself |

## 4. Examine

**This repository has no examine texts:** those of NPCs and objects are the game's own. Without one "Examine" says the name. So every NPC file brings a text in our own words:

```ts
game.examine("npc", SHOPKEEPER, "He knows what everything costs.");
game.examine("npc", COOK, (player) => (questState(player, "Cook's Assistant") === "done" ? "He looks relieved." : undefined)); // undefined: what it says otherwise
```

It works the same for `"loc"` and `"item"`. One file per number; a second one stops the start.

## 5. The other options

| Option | Where it belongs |
|---|---|
| `Pickpocket` | a record in `data/rs3/wiki/pickpocketing.json`, with its source ([mechanics/thieving.md](mechanics/thieving.md)) |
| `Attack` | works. Life points are in `npc-life-points.json` for most. Animations (the tool lists them), sounds and what it leaves: `game.fighter(...)` in its file, or in `content/monsters.ts` for kinds that stand about in numbers. What each of its fields means: [CONTENT.md](CONTENT.md#a-fight-in-a-quest) |
| `Bank`, `Tan hide` | nothing to do |
| `Trade`, `Shop`, and other words for it | works for who is in `data/rs3/wiki/shops.json`: [Shops](#shops) |
| `Repair-all` | nothing wears out yet. Let them say so in their own way, take no money, and mark it `UNRESOLVED` (`npcs/bob.ts`) |
| anything else | `game.onNpc(id, "the text in the menu", (player, npc) => ...)` |

An item used on it is `game.onItemOnNpc(items, npc, (player, item, npc) => ...)`, for one item, a list or `"any"`.

### Shops

`node tools/npc.ts <number>` has a part "Its shop". **If it names a shop, there is nothing left to do:** the option works, and no file has to mention it. `"Trade" finds no shop` means that the player reads that there is nothing to sell. Then:

1. Find the shop's page on the wiki, through the NPC's page ("Bob's Brilliant Axes", not "Bob"): `node tools/wiki-page.ts "<page>"`, which prints the revision. The `id` in its infobox is the **container**, the shop's number in the cache. Without one, look by the cache's own names: `node tools/inspect-ui.ts find axe container`.
2. Add one line to `records` in `data/rs3/wiki/shops.json`, in the order of `container`. The NPC's number is the one that has the option:

```json
{"name":"Bob's Brilliant Axes","container":1,"free":554,"keepers":[519],"page":"Bob's Brilliant Axes","read":37337719,"evidence":"page"},
```

3. `node tools/npc.ts <number>` now prints what it sells. Compare that with the wiki's table. Other things: it is the wrong container.

| Field | |
|---|---|
| `container`, `free` | what it sells, and the free samples, which are a container of their own (`..._freebies`). **Never write an item, an amount or a price anywhere:** they are in the cache, and the prices come from the client's own formulas (`rs3-mechanics/src/shops.ts`). A price that differs from the live game is a fault in a formula: report it |
| `keepers` | all who open the same shop. An NPC stands in one record only, unless each has its own `option` |
| `currency` | 0 or left out: coins; 1 trading sticks, 2 TokKul, 3 pieces of eight, 4 magic beans, 5 zemomarks, 6 chimes, 7 taijitu. A shop that takes anything else (points, tokens, marks) has a window of its own that is not built: leave it out, and list it in your report |
| `option` | only when one NPC has two shops, e.g. `"Trade-Co-op"` and `"Trade-Drinks"`: the text in the menu |
| `needs` | `{"quest":"Dragon Slayer"}`, the name in the quest list, when the wiki says that the **shop** asks for it, not the way there. It counts only once that quest is written here |
| `restock` | only when the page says it comes back by the day: `{"days":1,"items":[314]}`, all of it over so many days; without `items`, everything in the shop. All else comes back by the minute, by itself |
| `page`, `read`, `evidence` | the wiki's page and its revision. `"page"` when the page says that this NPC keeps this shop, `"guess"` when you chose it by name or place |

**What a shop has that changes with the player, and who is turned away**, goes into the NPC's file. Both are asked at the click and must change nothing:

```ts
game.shop(49, { // by the `container` of the record
  stock: (player) => (player.skills.base("fletching") >= 99 ? 466 : 49), // another container of the cache: it has the skill's cape too
  refuses: (player) => (player.worn.has(CAP) ? undefined : "Not without a cap. House rules."), // what the keeper says; undefined lets them in
});
```

Which shops have more than one container is in [CONTENT.md](CONTENT.md#shops). `needs` takes care of quests without any of this.

**From a talk:** `openShop(player, 1)` from `content/shop.ts`, by the container, as the last thing the answer does (`npcs/bob.ts`: "Can I see what you sell?"). **Something quite different:** your own `game.onNpc(id, "Trade", ...)` goes before all of this, also before the record.

Who has "Trade" but no shop that you can find: leave it as it is, and list it. Giving or selling one thing by talk is fine too.

Test it like the rest (part 7); the stock lies in the order of the container, from 0:

```ts
player.coinPouch.add(995, 10_000);
await me.npc(520, "Trade");                 // me.click(button, child, option): 2 buys one, 3 five, 4 ten, 5 fifty, 6 five hundred, 7 all
assert.ok(player.screen.isOpen(1265));
await me.click("1265:20", 0, 2);            // the first thing it sells; free samples are 1265:14
assert.equal(player.backpack.items.length, 1);
await me.click("1265:32");                  // the Sell tab: now 1265:20 has the slots of the backpack
await me.click("1265:20", 0, 2);
assert.equal(player.backpack.items.length, 0);
```

`test/shops.test.ts` goes through the whole list: that the containers have a stock, the keepers the option, the quests a name in the list, and that nobody can buy cheap here and sell dear there. Run it after every change of the list: `node --test packages/rs3-server/test/shops.test.ts`.

**Done when** the window opens with the right title and the goods of the wiki's table, one thing is bought and one sold, and each condition has been tried both ways.

## 6. An NPC that others use too

One file has the **ordinary** talk, a plain function. Every other file adds **parts**, with a `when` and an `ask` that the player picks it by. The NPC's own file needs to know nothing about them.

```ts
game.onTalk(COOK, { ask: "Have you seen a ghost?", when: (player) => questState(player, "The Restless Ghost") === "going", run: (_, cook) => cook.say("Only the one in the soup.", "laughing") });
```

When a part applies, the NPC says what `game.onGreet(COOK, ...)` has, and then the player picks. So for an NPC that quests use:

- write the greeting with `onGreet`. **It is only heard while a part applies**, so let the ordinary talk begin with a line of its own, or it begins with a bare choice;
- keep the ordinary talk free of quest steps.

You hardly ever need to change somebody else's file: a part in your own does it. The exact order is in [CONTENT.md](CONTENT.md#several-files-one-npc).

## 7. Test it

**By packets**, in seconds. `packages/rs3-server/test/<name>.test.ts`:

```ts
// test/shopkeeper.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { of, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const SHOPKEEPER = 520, BREAD = 2309, WORK = "Is there any work around here?";

test("the shopkeeper knows who he has met and how the Cook fares, and takes the bread only at the end", options, async () => {
  const { world, enter } = await playWorld({ start: { x: 3214, y: 3241, plane: 0 } }), me = await enter("Ann"), { player } = me;
  await me.npc(SHOPKEEPER);
  assert.deepEqual(await me.talk(WORK), [`${WORK}|Can you cook?|I'm only looking.`]);
  assert.match(me.heard(), /new face[^]*asking for eggs/);

  const quest = world.content.quests.get(257)!; // Cook's Assistant, begun and ended by hand
  quest.start(player);
  await me.npc(SHOPKEEPER); await me.talk(WORK);
  assert.match(me.heard(), /You again[^]*One job at a time/);
  quest.finish(player);
  await me.npc(SHOPKEEPER); await me.talk(WORK);
  assert.match(me.heard(), /birthday/);

  player.backpack.add(BREAD);
  await me.onNpc(BREAD, SHOPKEEPER);
  assert.ok(player.screen.isOpen(1184), "he speaks");
  player.interrupt(); // walks off in the middle
  assert.equal(me.count(BREAD), 1);
  await me.onNpc(BREAD, SHOPKEEPER); await me.talk();
  assert.equal(me.count(BREAD), 0);

  me.news(); await me.examineNpc(SHOPKEEPER);
  assert.equal(of(me.news(), "message").length, 1);
});
```

```sh
node --test packages/rs3-server/test/shopkeeper.test.ts
npx tsc --noEmit -p .
```

| | |
|---|---|
| `me.npc(id, "Trade")` | picks an option of the nearest one, the first without a name, and waits until the player is there, however far it walks meanwhile |
| `me.talk("answer", ...)` | clicks through the pages and picks these answers; gives the choices there were. A page of more than four lines is an error |
| `me.heard()` | everything that was said since the last call |
| `me.onNpc(item, id)`, `me.item(item, "Wear")`, `me.loc(id, "Open")`, `me.onLoc(item, id)`, `me.take(item, tile)` | the other clicks |
| `me.go(tile)` | puts them somewhere. Name the place in `load` as well |
| `player.skills.addXp("cooking", 5000)`, `player.backpack.add(item)`, `quest.start(player)`, `quest.advance(player, 4)`, `quest.finish(player)` | brings them into a state |
| `playWorld({ random: () => 0 })` | decides every chance, and where NPCs walk |

"Examine" shows the text of the content file, or else the name. **Run your test 20 times before you call it done:** NPCs walk about by chance, and a test that counts ticks fails now and then.

The test loads everybody's content. If it fails at once and names a file that is not yours, see [TEAMWORK.md](TEAMWORK.md#when-something-of-someone-else-is-broken).

**By hand**, once, to see the face, the text and the place: [TEAMWORK.md](TEAMWORK.md#your-own-server).

## 8. Done when

- [ ] every option of the menu does something, and your report lists those that only give an excuse
- [ ] it stands where the wiki or a recording says, and the file says which, with the revision
- [ ] "Examine" gives a sentence of ours, not the name: its file has `game.examine`
- [ ] all words are ours, and no page is longer than four lines
- [ ] its talk fits before, during and after each quest that the tool or the wiki names, as far as those are written
- [ ] walking off at any page loses nothing, and talking again gives nothing twice: there is a test
- [ ] `tsc` is clean, `quests.test.ts` passes, and your test does 20 times in a row
- [ ] you looked at it in the browser
- [ ] what you could not find out is marked `UNRESOLVED` in the code and listed in your report
