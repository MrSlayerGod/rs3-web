# Smithing

Revision 952. Labels as in [mining.md](mining.md). Formulas in `packages/rs3-mechanics/src/smithing.ts`, the rest in `packages/rs3-server/src/content/skills/`.

## Implemented mechanics

| What | Where | Evidence |
|---|---|---|
| Every anvil and forge of `data/rs3/mechanics/smithing-stations.json`, also burial and barbarian anvils for what asks for them | `stations.ts` | cache locs; client scripts 7163 and 2646; item param 7803 |
| 918 of the 1009 things an unfinished item can become, with materials, level, work and experience; +1 to +5 and burial items made of the one before | `recipeOf`, `metalWindow.ts` | cache; client scripts 2542 and 2543 |
| The game's own window 37, also with amount and metal bank | `metalWindow.ts` | CAPTURE_VERIFIED T603 to T613 |
| The unfinished item 47068 keeps product, work, experience left and heat in its own variables | `unfinished.ts` | CAPTURE_VERIFIED T613 to T648; client script 5828 |
| Several unfinished items; the first in the backpack is worked, then the next | `smithing.ts` | wiki "Unfinished smithing item" 37257367 |
| A blow every 2 ticks; 10 work times 1, 1.3, 1.6 or 2 by the heat before the blow; 10 heat less | `blowWork` | CAPTURE_VERIFIED at 10, 13 and 20 (T615 to T648); 16 DOCUMENTED |
| Most heat `300 + 3 Smithing + 3 Firemaking`, and 50 or 100 from the metal; the bands go by the part without the metal | `heatOf` | 306 CAPTURE_VERIFIED; the rest is client script 2546 |
| Heating in 6, 4 or 2 ticks by the metal's levels | `heatPerTick` | 51 a tick CAPTURE_VERIFIED T622 to T627; the rest script 2546 |
| Metal milestones: starts hot, 11 work for a blow, hotter, faster | `data/rs3/mechanics/smithing-metals.json` | script 2546 and the skill guide |
| What is begun at a forge is hot at once | `heat` | wiki "Smithing" 37332242 |
| Experience with the work, to a tenth, and the rest with the last blow | `xpLeftAt` | CAPTURE_VERIFIED T615 to T648 |
| Under the level because a boost is gone: half the work, no experience | `hammer` | wiki "Smithing" 37332242 |
| Stopping, walking off and leaving lose nothing | item variables | form on the item CAPTURE_VERIFIED |

The dagger of the tutorial is an ordinary recipe now. `content/tutorial/smithing.ts` only has the lesson's shorter lists, the guide's pages, and the objectives.

## Mathematical test coverage

- `rs3-mechanics/test/`: the vectors for heat, blows and experience; edges of the bands and of heating that does not divide evenly; the recorded blows.
- `rs3-server/test/smithing.test.ts`: a rune item from cold to done with all its experience to the tenth; its +1, which starts hot; a burial item at the wrong and the right anvil; two items in turn with stopping, walking off, leaving and coming back, beside a second player; a forge start; a boost that wears off; no hammer, bars or level; how many products have all they need.
- `rs3-server/test/tutorial.test.ts`: the dagger's variables blow by blow, as recorded.

The vector for heat per tick leaves out the remainder that the game's script adds, so it is compared without it.

## Retail-verified behaviour

One **bronze dagger** at level 1: window, variables, 2 cold and 9 hot blows, 6 ticks in the forge, bars, graphics, sounds, messages and experience. The formula for other levels and metals is the client's own script, which the tooltip uses.

## Missing content definitions

Refused, because what they ask for is not known here: masterwork (its rivets, plates and trims; four pieces also have no work in the cache), the Spear of Annihilation, the earth and song and the life and death tools, havensilver weapons. Blurite, dart tips, obsidian armour and barbarian weapons need quests or books that nothing gives yet.

Also missing: the auto-heater, the luminite injector and Superheat Form.

## Remaining uncertainties

All UNRESOLVED:

- Whether heat right on the edge of a band counts for the higher one.
- How 11 work rounds with heat (here down, once).
- The sparks at medium heat, and what the two flags beside the heat are for.
- With what metal the window opens for a higher level (here bronze).
- The words when an item is taken to the wrong kind of anvil.
