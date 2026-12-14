# Status of every skill

What works, what is proven, and what is not, on 2026-12-13 (game revision 952, cache pin 20261212). Each skill's page has the details and the sources. How the parts fit together: [README](README.md). What was wrong before: [AUDIT](AUDIT.md).

**Retail-verified** means: seen in a recording of the live game. There is one, of Tutorial Island at level 1. So everything above level 1 is at best DOCUMENTED (cache, or a page of the wiki with its revision). "Vectors" are those of the [specification](spec/).

| Skill | Implemented | Maths tested | Retail-verified | Missing definitions | Uncertainties |
|---|---|---|---|---|---|
| [Attack](attack.md) | Accuracy, requirements, 5 abilities | Vectors, recorded rating | Rating at levels 1 and 90, six chances to hit | Abilities from level 37 | Boosted levels for abilities |
| [Strength](strength.md) | Melee damage of both hands, critical damage | Vectors, recorded damage | 3 by hand, 41 with a dagger, 223 at level 81; three hits | None | Rounding of the second weapon |
| [Defence](defence.md) | Armour, affinity, damage taken off, wrong armour | Vectors | Ratings at levels 1 and 2, affinity 60 | The Defence book, tank armour, shields that block | Order of level and protection prayer |
| [Constitution](constitution.md) | Life points, regeneration, food, death, Death's office, gravestones, reclaiming | Vectors | 1,000 at level 10; 0.8 xp for 50 life points; eating in a fight and outside one (`recordedRepairs.test.ts`); a death from the blow to Lumbridge (`deaths.test.ts`) | Drinks, what some food does besides, the Constitution book | Graves and fees were never recorded; places to wake besides Lumbridge |
| [Ranged](ranged.md) | Bows, crossbows, thrown weapons, ammunition, 4 abilities | Vectors, recorded damage | 28 and 76; three hits; flight; arrows on the ground | Special ammunition, abilities from 36 | Heavy crossbows |
| [Magic](magic.md) | Elemental spells, auto-cast, runes, 4 abilities | Vectors, recorded damage | Air Strike at levels 1 and 3; 34 casts of Wild Magic, Sonic Wave and Dragon Breath | Other spells, teleports, alchemy, enchanting | Runes: 15 in 100 by the wiki, 8 of 93 recorded; where a spell hits people |
| [Necromancy](necromancy.md) | Basic attack, 2 abilities, Necrosis; the makeshift communion; talents can be chosen | Vectors, recorded damage and experience | Damage at levels 2, 3 and 5; the basic attack, 20 of 20; the communion and its 134 XP, the first two levels' talent point, the quest (`rituals.test.ts`, `talents.test.ts`, `necromancy.test.ts`) | Conjures, incantations, all rituals but the makeshift communion ([rituals.md](rituals.md)) | When its two abilities land |
| [Prayer](prayer.md) | 33 prayers, drain, altars, bones and ashes | Vectors | Points of a new player and with a level, two altars, burying | Curses, prayers of quests, quick prayers, potions | Drain of the second strength (cache 50, wiki 40), animations of scattering and offering |
| [Farming](farming.md) | 18 saplings; 64 patch IDs, 77 crops; rake through harvest, offline growth | All 88 chains, 497 playable crop/patch pairs, restart and regrowth | Nothing retail-verified | Special crops, gardeners, buffs, tree woodcutting | Disease endpoint, compost disease reduction, initial patches, rhythm |
| [Navigation](navigation.md) | 42 passage directions before the unchanged climbing heuristic; all seven reported wrong landings corrected | Every endpoint, option, standing tile, landing and reverse; existing climbing tests | No new retail recording | Open handlers for closed covers; arena admission; 37 of the earlier 66 dead ends remain listed | Map-derived links and exact arrival tiles; global quest/instance reachability |
| Monsters ([combat](combat.md)) | Their hits, weakness, life points of 6,512 | Highest and lowest roll | Guards against goblins, a goblin against a player: timing, spread of damage, leash, return (`monsters.test.ts`); aggression, the clock of a fight, a wizard's spells (`aggression.test.ts`) | Loot, animations of most | **How often they hit a player**; how far others than a dark wizard see |
| [Mining](mining.md) | 48 kinds of rock, pickaxes, stamina, criticals, rockertunities, geodes, ore boxes | Vectors, every recorded swing | Level 1 with a bronze pickaxe on copper and tin, all of it | Divine, daily and event rocks, Prospect | Where stamina starts; two odd swings |
| [Smithing](smithing.md) and [smelting](smelting.md) | Every metal, heat, 918 of 1,009 items, metal bank, upgrades | Vectors, every recorded blow | Two bronze bars and one dagger | Masterwork, quest items, gauntlets, Superheat | Ticks of the faster smelting levels; rounding of 11 work |
| [Fishing](fishing.md) | 10 kinds of spot, 17 fish, spots that move | Vectors; some chances are out of date in the specification since 2 December 2026 | One shrimp; how spots move | Eels, barbarian, Arc; spots outside Lumbridge | Herring's chance, the first try |
| [Woodcutting](woodcutting.md) | 11 kinds of tree, every hatchet, felling, stumps | Vectors | One log; the stump | Elder, ivy, nests, wood boxes, 969 placed trees | Chance of ordinary trees since the patch, magic trees' return |
| [Firemaking](firemaking.md) | 13 kinds of logs, fires, bonfires | Experience and ticks in server tests | One fire in the tutorial | Six kinds of logs on a fire, fire spirits | How long fires burn |
| [Cooking](cooking.md) | 33 foods, fires and ranges, burning | Burn levels of all 33 against the skill guide | One shrimp, one bread; never a burnt one | Food without burn numbers, Cook-o-matic | Nine foods changed on 2 December 2026 without numbers |
| [Crafting](crafting.md) | 395 recipes | Server tests of each family | Nothing of its own | 47 recipes | Where thread is counted, animations |
| [Fletching](fletching.md) | 218 recipes | Server tests | Nothing | 69 recipes, the workbench | What a short last batch gives |
| [Herblore](herblore.md) | 218 recipes | Server tests | Nothing | **Drinking**, 97 recipes | Extra doses |
| [Runecrafting](runecrafting.md) | 11 altars, multiples, extra runes, tiaras | The wiki's whole table of multiples | Nothing | Astral, blood, soul, time and necrotic altars, runespan, abyss | The extra rune: for each essence or once |
| [Summoning](summoning.md) | 182 pouches and scrolls | Server tests | Nothing | **Familiars** | One by one or all at once |
| [Divination](divination.md) | 116 recipes of energy | Formulas of the specification, not in use | Nothing | **Wisps and rifts** | Spread of 1 to 3 energy |
| [Archaeology](archaeology.md) | Restoring 240 artefacts | Formulas of the time sprite, not in use | Nothing | **Excavating** | Progress and chance of materials |
| [Construction](construction.md) | 11 planks at a sawmill | Server test | Nothing | **The house** | None yet |
| [Thieving](thieving.md) | 63 targets, 25 stalls | The chance for every class of level | Nothing | Chests, doors, traps | Several pockets at once; who sees a thief |
| [Slayer](slayer.md) | Jacquelyn's tasks, kills, points | Points, weighted pool | Nothing | Other masters, shop | The task counter's variables: the screen does not show the task |
| [Agility](agility.md) | Nothing | None in the specification | Nothing | Every obstacle | Chance to fall |
| [Hunter](hunter.md) | Nothing | None in the specification | Nothing | Traps, creatures | Chance of a catch |
| [Dungeoneering](dungeoneering.md) | Nothing but the curve | The curve | Nothing | Floors and all in them | How floors are made |
| [Invention](invention.md) | Nothing but the curve | Both curves, every level | Nothing | Components, perks, machines | Perks' odds |
| [Experience](experience.md) | Curves, caps, boosts, tenths | Vectors, every level of both tables | Each award rounds down to a tenth | Bonus experience, auras, outfits | Order of several modifiers |

What nobody knows is refused in the game ("Nothing interesting happens.", "You can't make that here yet."), never filled in with a number of the tutorial. Where a choice had to be made to have something work at all, it is labelled UNRESOLVED in the code and on the skill's page.

## The recordings that would help most

In this order. Each with RSProx as before ([captures](../formats/captures.md)); the captures stay on this machine. Stand still for a few seconds before starting and after ending, and note the levels and what is worn. No extras unless asked for: no familiar, aura, potion, outfit or prayer.

| | What to do | Level | How long | Settles |
|---|---|---|---|---|
| 1 | Let a goblin (then a cow or guard) hit you, auto-retaliate off, no armour; then the same with armour that it misses more | any | 5 minutes each, at least 60 hits | How often monsters hit players. Guards and goblins fit their params alone, without a part for the level; for players nothing decides yet. Every fight in the game depends on it |
| 2 | A fight with each style against something with much life (a training dummy or a moss giant): basic attacks only, then each low ability once, then Revolution | 20 to 40 | 3 minutes a style | Rounding and order within a hit, criticals, rest times, animations, when runes go |
| 3 | Mine iron or coal, 10 swings with full stamina, go on until it is empty, click again; watch for a rockertunity and leave it once | 15 to 40 | 10 minutes | Stamina, the odd swings T488 and T538, critical damage, when a rockertunity goes |
| 4 | Smelt 5 iron or steel bars, then smith one iron item and one above it with heat going from high to none | 20 to 40 | 10 minutes | Ticks of faster smelting, edges of the heat bands, rounding of 11 work |
| 5 | Chop ordinary trees, then oak, until 10 fall; light 5 logs, put 10 on one fire, and wait until it goes out | 1 to 30 | 15 minutes | Chance since the patch, felling, return, first try, burn time, experience on a bonfire |
| 6 | Net and bait fishing at one spot until it moves twice; then cook all 28 at a range and 28 on a fire | under 20, so that some burn | 20 minutes | Chances, first try, how long spots stay, burn chance and words |
| 7 | Eat, pray at an altar, bury 3 bones, switch on one prayer and let it run out | any | 5 minutes | Animations, timing, drain and its rounding |
| 8 | Craft 5 of something by hand, fletch one load of shafts with too few logs for a whole batch, clean herbs, make a potion and drink it | any | 10 minutes | The windows, animations, first tick, short batches, drinking |
| 9 | Craft one load of air runes by talisman, in and out | any, best with a chance of an extra rune | 3 minutes | Extra rune, arrival tiles, animation |
| 10 | One lap of the Gnome Stronghold or Burthorpe course | 1 | 5 minutes | All that Agility needs but the chance to fall |
| 11 | Pickpocket men until caught three times; steal from a stall with its owner near | any | 5 minutes | Animation, stun, hit mark, who sees it |
| 12 | Get a Slayer task from Jacquelyn and finish it | any | 10 minutes | The task counter, the words, who gets the experience |
| 13 | One patch from raking to harvest; one excavation to an artefact; one wisp and its rift; one familiar | lowest possible | 10 minutes each | The four skills that are missing their main part |

## Running the tests

From the top of the repository, with the cache in `.local/cache`:

```
node node_modules/typescript/bin/tsc --noEmit -p .
node --test "packages/rs3-mechanics/test/*.test.ts"          # formulas and vectors: seconds
node --test "packages/rs3-server/test/*.test.ts"             # the game: a few minutes
node --test "packages/*/test/*.test.ts"                      # everything: about ten minutes
node scripts/build-client.mjs
```

`vectors.test.ts` runs every vector of the specification and fails for one whose mechanic nobody implements. `recorded.test.ts` and `tutorial.test.ts` hold the recorded numbers. `definitions.test.ts` refuses any number in `data/rs3` without source, revision and label. `robust.test.ts` lets three players do everything at random.

Played in the real client on 13 December 2026: the whole tutorial to the end of the adventure guide; then, with levels set in the save, mining iron, smelting it and smithing an iron dagger, net fishing, oak logs and a bonfire, shrimps with two burnt, a goblin with each style, burying and a prayer that drains, unstrung bows, fire runes, a Slayer task, a geode opened at a bank chest. The monsters' loot is missing: a killed goblin leaves only bones.
