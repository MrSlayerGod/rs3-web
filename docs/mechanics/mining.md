# Mining

Revision 952. Labels: CAPTURE_VERIFIED (with the ticks of the first recording of the tutorial), DOCUMENTED (cache, wiki), DERIVED, UNRESOLVED. The formulas are in `packages/rs3-mechanics/src/mining.ts`, the rest in `packages/rs3-server/src/content/skills/`.

## Implemented mechanics

| What | Where | Evidence |
|---|---|---|
| Any rock placed in the world: 48 kinds, 337 locs | `miningRocks.ts`, `data/rs3/wiki/rocks.json` | Hardness, durability, experience and milestones: wiki, page and revision with each. Outputs, their levels and weights: cache table 34, read when needed |
| Pickaxes: damage and penetration | `pickaxeOf` | cache table 36 by item param 7796. Wiki "MiningPicks/Data" 37051878 agrees |
| Damage of a swing: levels, Strength / 10, pickaxe, critical bonus, less what the rock is harder; then stamina and rockertunity | `swingDamage` | CAPTURE_VERIFIED at level 1 (T480 to T550), also the order for a rockertunity; stamina's place DOCUMENTED |
| First swing after 2 ticks, but never within 4 of the last one (T484, click T486, T488), then every 4; animation at the click and 1 tick before each swing | `mining.ts` | CAPTURE_VERIFIED T478 to T550 |
| Progress for each player and kind of rock, also after a visit; what is over stays; one swing gives one ore at most | `dig`, varbits 43150 to 43185 and more | CAPTURE_VERIFIED T488, T504, T538; varbits by name |
| Experience on every swing from the whole damage, down to a tenth | `swingXp`, `earn` | CAPTURE_VERIFIED: all 17 recorded totals |
| Stamina from level 15: full at every click on a rock, 10 less a swing, 90% when not full, 20% when empty, with the tired animation | `maxStamina`, `staminaFactor` | DOCUMENTED wiki "Mining" 37335280; varbit 43187 |
| Critical swings, their milestones for each rock, and the player's setting to hide marks | `mining.ts` | mark 243 and sound CAPTURE_VERIFIED; numbers DOCUMENTED; varbit 27189 |
| Rockertunities for one player only: 4, 5 or 6 times, within 6 squares, 40 to 60 ticks of rest | `rockertunities.ts` | look, sound and 4 times CAPTURE_VERIFIED; the rest of 44 ticks at T488 to T532 fits the DOCUMENTED range |
| Double ores, geodes, stone spirits | `miningOres.ts` | DOCUMENTED; spirits by item param 7800 |
| Opening sedimentary and igneous geodes: one a click, or all, one every 2 ticks | `geodes.ts`, `data/rs3/wiki/geodes.json` | wiki "Sedimentary geode" 37258373, "Igneous geode" 37258374 |
| Ore boxes: fill, capacity with levels and mastery, use by furnaces and the metal bank, emptying at a bank ("Empty - ore", client script 14419) | `oreBox.ts` | varbits and mastery from client scripts 18309 and 13281; wiki "Ore boxes" 36853238 |
| Essence by level, gem rocks by weight, concentrated rocks with several ores at a time | `pickOre`, `amount`, `best` | cache table 34, wiki |

The tutorial (`content/tutorial/mining.ts`) uses the same `mine()`. It only adds its arrow, its objectives, its counters and where the lesson stops.

## Mathematical test coverage

- `rs3-mechanics/test/vectors.test.ts`: the vectors for damage, stamina, progress and experience. `edges.test.ts`: limits. `recorded.test.ts`: the recorded numbers.
- `rs3-server/test/mining.test.ts`, with chosen rolls: the recorded tin swings T478 to T504 through the server (progress, experience, marks, bar, ores); two players at one rock; leaving and coming back; level, pickaxe, full backpack and walking off; rockertunity rest and loss; stamina from full to empty; doubles, spirit and geode; ore box limits; essence, gems and concentrated coal; every rock's cache row and the room in its variable.

## Retail-verified behaviour

Only **level 1 with a bronze pickaxe on copper and tin**: timing, damage, critical bonus, rockertunity, overflow, experience, bars, graphics, sounds. Everything for other rocks, levels and pickaxes rests on the cache and the wiki.

## Missing content definitions

- Divine and crashed star rocks, red and crystal sandstone (daily limits), mineral deposits, essence veins, event and quest rocks. They have no definition, so the click gives the game's ordinary refusal.
- The option Prospect. Metamorphic geodes: their strange and golden rocks belong to a collection we don't have.
- Stone spirits in an ore box, "Inspect" and "View metal bank".
- Juju potions, signs of the porter, outfits, perks and auras. Their places exist (`game.onModify`, `game.storage`).

## Remaining uncertainties

All UNRESOLVED:

- T488 has 44 damage, which needs a critical bonus, but shows no critical mark; T538 shows the mark, but 24 damage has no bonus. The server shows the mark when the bonus counts.
- Stamina: the skill guide names level 28 where the wiki's table starts at 15. That bar 5 is the stamina's is a guess from how it moves.
- Whether the tenth of a swing at low stamina is kept in the progress (the variable holds whole numbers).
- The least damage of a swing on a rock that is much too hard (here 0).
- What "leaves the area" means for a rockertunity (here 15 squares).
- What becomes of the weight of a gem the player is too low for (here shared among the others).
- What happens to a geode without room (here lost), and whether a boosted level counts for the critical bonus.
- Whether concentrated coal has coal's milestones: the wiki's pages contradict each other. Here it has geodes at 10% and rockertunities of 4 times, but no more critical swings or double ores. Whether rocks without core ores give geodes: the wiki says 5%, its pages of those rocks name none (here none).
- The words of a few refusals.
