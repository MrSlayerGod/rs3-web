# Smelting

Revision 952. Labels as in [mining.md](mining.md). Code in `packages/rs3-server/src/content/skills/`.

## Implemented mechanics

| What | Where | Evidence |
|---|---|---|
| Every furnace of `data/rs3/mechanics/smithing-stations.json`, options Smelt and Open smithing interface | `smelting.ts`, `stations.ts` | cache locs by option |
| The game's own window 37: metals, products, amount, put in and take out | `metalWindow.ts` | CAPTURE_VERIFIED T575 to T578 for variables, scripts and how it closes; lists from the cache |
| All 21 bars and similar: ore, level and experience | `recipeOf` | cache |
| Time for a bar: 4 ticks, 3 and 2 from the metal's levels | `smeltingTicks`, `smithing-metals.json` | 4 CAPTURE_VERIFIED for bronze (T578, T582, T586); 3 and 2 DERIVED from the skill guide's 25% and 50% |
| 10% chance of a second bar from the metal's level, into the metal bank | `smelting.ts` | DOCUMENTED wiki "Smithing" 37332242 and the skill guide |
| Metal bank: saved with the player, shared by all furnaces, anvils and forges; used before backpack and ore box; notes go in and come out; ores come out at a furnace, bars at an anvil or forge; the switch to work from the backpack alone | `metalBank.ts`, container 858 | T606 CAPTURE_VERIFIED for putting in; wiki "Metal bank" 37080537; enum 15093; varbit 43235 |
| Progress window, stopping after any bar without loss | `makeWindow.ts`, `production.ts` | CAPTURE_VERIFIED T578 to T586 |
| Jewellery and other castings whose time is known (78) | `workplace.ts` | `data/rs3/wiki/production.json` |

## Mathematical test coverage

`rs3-server/test/smithing.test.ts`: the recorded two bars tick by tick; 4, 3 and 2 ticks by level; the extra bar; the metal bank with notes, its order and what comes out where; missing level and ore. The tutorial test plays the recorded lesson.

## Retail-verified behaviour

Two **bronze** bars at level 1: when they come, their slots, 1 experience each, animation, sounds, window and progress window.

## Missing content definitions

- Without a known time, so refused: Concentrated, Enriched and Immaculate alloy bar, Primed glorious bar, Conductor, Blurite keystone.
- Smelting gauntlets (60 at a time, straight into the metal bank), Superheat Item and Superheat Form.

## Remaining uncertainties

All UNRESOLVED:

- The wiki still gives 5, 4 and 3 ticks for a bar; the recording shows 4 for the first. Whether the faster two are 3 and 2 needs a recording.
- Bars without levels of their own (silver, gold, platinum, blurite, obsidian, havensilver, the unensouled bars, and corrupted ore) take 4 ticks here at every level.
- Which metal the window opens with for a higher level (here bronze).
- The words when there is nothing to put in or take out.
