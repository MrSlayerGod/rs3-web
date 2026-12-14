# Fishing

`content/skills/fishing.ts`, `fishingPlaces.ts` (spots that move), `content/tutorial/survival.ts` (the one shrimp of the island), on `gathering.ts`. Data: `mechanics/fishing-spots.json`, `mechanics/fishing-places.json`, `wiki/fish.json`.

## Implemented mechanics

- **Ten kinds of spot** at 142 NPCs: crayfish cage, small net, sea bait, lure, river bait, lobster pot, harpoon, big net, shark harpoon, monkfish net. The levels, fish, bait, animation and their order are read from the cache's structs at run time (2631 to 2635, 2712, 2713, 2717, 2718, 2721). DOCUMENTED. Which NPC belongs to which struct comes from the game's own NPC names, e.g. `lumbridge_freshfish_lure`.
- **Trying in order.** Each fish the player has the level and bait for gets its own roll, in the cache's order, until one wins. The wiki's table has the same order. Most spots have the best fish first; big nets and shark harpoons do not.
- **Chance:** the high-resolution roll (threshold `10000 × interpolated`, of 2,550,001) with the endpoints in `wiki/fish.json`, after the patch of 2 December 2026.
- **Every 4 ticks**, 5 at harpoons and monkfish. The level is the visible one plus invisible levels.
- **Bait** goes only with a fish. Who runs out stops.
- **Tools** from the backpack, the hand or the tool belt; any harpoon will do.
- **Spots move** to another tile they were seen on, without walking there, and never onto another spot. Fishing ends then.
- **The tutorial** differs in two things: the first shrimp is certain (the game's own rule, in the patch notes) and comes after 6 ticks (T202 to T208).

## Mathematical test coverage

`packages/rs3-mechanics/test/` has the vectors of the specification for interpolation, profiles and the cascade. `packages/rs3-server/test/gatheringSkills.test.ts`: the order, levels and bait of the spots, the exact chance of crayfish at 1, 50, 98 and 99, the 4 ticks, bait on success only, a lost first roll followed by the second fish, wrong level, no tool, no bait, full backpack, walking off, a spot that moves away, and 2,000 ticks of two moving spots.

## Retail-verified behaviour

| What | Where |
|---|---|
| Animation 24930, the fish 6 ticks later, 10 experience, sound 41096, no message | T201 to T208 |
| Spots are put on their new tile at once | T7, T38, T40, T1075, T1142 of two recordings at Lumbridge |
| The tiles of the crayfish, lure and bait spots of Lumbridge | the same recordings |

Catches away from the tutorial were never recorded.

## Missing content definitions

- Rainbow fish (stripy feathers at a lure), what a big net brings besides fish, frogspawn and swamp weed, eels, karambwan, barbarian fishing, cavefish, rocktail, minnows, sailfish, jellyfish, the Arc, Menaphos, Prifddinas. Their spots answer "Nothing interesting happens."
- `Scout`, the option that tells what a spot has.
- Tiles for spots outside Lumbridge, and for those in its swamp: they stand still where the spawn files have them.
- Finds such as clue bottles and strange rocks; the fishing notes, urns, juju potions and outfits (the stages for them exist: `game.onModify`).

## Remaining uncertainties

- **Herring:** the patch made it easier without a number; 24 to 128 may be the old one.
- **The first try** comes after one whole interval here. The recording does not tell.
- **How long a spot stays:** the average, 420 ticks, is the wiki's, from ten movements. Evenly spread up to twice that is a guess; the recordings (5 moves in 1,383 ticks) allow 118 to 850.
- What a better harpoon does with item param 7854 (`fishing_catch_chance_boost`): not used.
- The words for who has no tool or bait.
- A roll equal to the threshold: see [README](README.md).
