# Woodcutting

`content/skills/woodcutting.ts` on `gathering.ts`; formulas in `packages/rs3-mechanics/src/woodcutting.ts`. Data: `wiki/trees.json` (kinds), `mechanics/tree-locs.json` (trees of the map).

## Implemented mechanics

- **A try every 4 ticks** for every tree. The hatchet's power (item param 485) changes both endpoints, not the rhythm; the roll is the fine one (2,560,000 outcomes, `FINE_ENDPOINTS`).
- **Felling is a roll of its own** after each log, of 256: 96 for ordinary and dead trees, 32 for the others. So an ordinary tree gives several logs too, as it has since 19 January 2026 (wiki Tree, revision 37320275).
- **The hatchet** comes from the hand, the belt or the backpack: the one held if the level allows it, else the one with the most power. Each has its own animation (param 8822).
- **165 locs** are trees of 11 kinds: ordinary, oak, willow, teak, maple, acadia, arctic pine, eucalyptus, mahogany, yew, magic. That is 12,503 of the 13,472 trees on the map.
- **Stumps** are the game's own, found by its names (`ffh_oak_tree_trunk`, `ffh_oak_tree_stump`). Where a variety has none of its own, the one with the nearest name stands in: 3,015 trees, marked DERIVED. While a tree is down its crown, a loc on the plane above, is gone as well.
- **Respawn:** ordinary trees after 59 to 98 ticks, drawn each time; yews 25; others 22.
- Everybody who chops a tree stops when one of them fells it.
- **The tutorial** differs: the log is certain and comes after 6 ticks (T238 to T244), the tree falls after it and is back 9 ticks later, and the logs are an item of their own.

## Mathematical test coverage

The specification's vectors for hatchet endpoints, chances and felling run in `packages/rs3-mechanics/test/`. `packages/rs3-server/test/gatheringSkills.test.ts`: the highest roll that wins and the first that loses at level 1 with bronze, the felling roll at 95 and 96 of 256, the first and last tick of the stump, the crown, a second player at the same tree, a rune hatchet at 50, wrong level, no hatchet, and for all 165 trees that they can be chopped and their stump can't.

## Retail-verified behaviour

| What | Where |
|---|---|
| Animation 21191 with a bronze hatchet, the log 6 ticks later, 25 experience, no message | T238 to T244 |
| Stump and missing crown on the same tick, sound 2871 at volume 180, 5 tiles | T244 |

Chopping away from the tutorial was never recorded.

## Missing content definitions

- 969 trees of 50 kinds of loc answer "Nothing interesting happens.": evergreens named `cath16_evergreen_tree`, the old tutorial's trees, trees of quests and events (no stump is known); achey and bamboo (no respawn is known); eternal magic trees, which are cut to a timer.
- Elder trees, ivy, crystal trees, vines, roots, evil trees, divine trees, player-planted trees.
- Birds' nests, wooden knots (1 in 20, only with a Dwarven army axe), wood boxes, the beaver, perks and outfits. The modifier stages for them exist.

## Remaining uncertainties

- **Ordinary trees:** the patch of 2 December 2026 raised their chance without a number; 64 is from before.
- **Magic trees:** the wiki's page says 13.2 seconds and, in its trivia, 3 minutes. 22 ticks are used.
- The first try after one whole interval, as in fishing.
- The message for a hatchet far below one's level, which the patch notes mention; its words are not known. The words for who has no hatchet.
- Whether the game keeps the animation going over several tries or starts it anew; here it starts with each.
