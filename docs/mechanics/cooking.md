# Cooking

`content/skills/cooking.ts`, on the window and the production of `making.ts`, `makeWindow.ts` and `production.ts`. Data: `wiki/cooking.json`, `wiki/production.json` (ticks and place), `mechanics/containers.json`.

## Implemented mechanics

- **Ranges and fires of the whole map**, told by name and option (`Cook at`, `Cook-at`, `Cook on`, `Cook`), or by using food on them. Each has the game's own menu: 6794 for ranges, 6809 for fires. Baking needs a range: "You can't cook that on a fire."
- **The game's own window** to choose what and how many, and the one that counts. With one thing to make it starts at once, as recorded.
- **Rhythm:** the first after 3 ticks, then 4 (plain pizza 5).
- **Burning** for 33 foods: a high-resolution roll with the food's endpoints. A burnt one gives no experience. Cod, monkfish and shark differ on a fire; lobster, swordfish, monkfish and shark have better endpoints with cooking gauntlets; nothing burns with a cooking cape.
- **A player's fire** gives a tenth more experience, and the cooking ends when it goes out.
- **Dough and other mixtures** are made in the hands, through the menu 6784 of the same window, with the cache's recipes; the empty pot, bucket, jug or bowl stays in the slot of the full one. This works for every recipe now.
- **The tutorial** differs: 20 experience more for the shrimp and the bread, nothing burns, its dough comes at once and gives no experience. The bread took 1 tick here before; it takes 3, as recorded.

## Mathematical test coverage

`packages/rs3-server/test/cooking.test.ts`: for all 33 foods, that the endpoints reach certainty at exactly the level the game's own skill guide names and not one level before, and the same for six foods on a fire or with gauntlets; the last roll that cooks a shrimp at level 1 and the first that burns it; the 3 and 4 ticks; both windows; walking off; a fire that goes out; gauntlets at a roll between the two chances; the slots of pot and bucket. The specification's vectors for this roll run in `packages/rs3-mechanics/test/`.

## Retail-verified behaviour

| What | Where |
|---|---|
| Shrimp on a fire: animation 35803, sound 10070, done after 3 ticks | T277 to T280 |
| Bread on a range: no window to choose for one piece, the one that counts (kind 6800), done after 3 ticks | T345 to T348 |
| Flour and water: pot and bucket stay in their slots, the dough goes to the first free one | T336 |

Burning was never recorded.

## Missing content definitions

- Food without known endpoints is not offered: potatoes and other toppings, sinew, snails, bacon, gnome food, great white sharks and everything above sharks, and the food of events and the Arc.
- The Cook-o-matic range of Lumbridge castle burns less after Cook's Assistant. Its levels from before the patch are known, the new ones are not; it is an ordinary range here.
- Portable ranges, ranges of clans and the fort, the sous chef's outfit, the Dwarven army axe, urns.
- Wine and other things that take time, and milling.

## Remaining uncertainties

- **Nine foods changed on 2 December 2026** without numbers: shrimps, crayfish, anchovies, meat, chicken, rabbit, sardine, herring, mackerel. The levels from which they no longer burn are in the cache (21, 22, 32 and 41). The chance at level 1 is worked out from that and the old chance at 99, to about 1%; if the one at 99 changed as well, both are off.
- **The other endpoints** come from three that the wiki has and charts of the older game; every one of them gives exactly the level of this game's guide, which the older numbers could hardly do by accident. DERIVED all the same.
- Whether a fire that goes out lets the piece that is on it finish (the wiki says so, at ordinary experience); here it ends.
- The words for a burnt piece, and what is said for a cooked one ("successfully" is only recorded for bread, in the tutorial).
