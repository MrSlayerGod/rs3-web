# Crafting

`content/skills/making.ts` (by hand), `content/skills/facilities.ts` (at objects and tanners), `makeMenu.ts`, `makeWindow.ts`, `workplace.ts`, on `production.ts`. Data: the cache's recipes; `wiki/production.json`, `mechanics/production.json`, `mechanics/making-animations.json`.

## Implemented mechanics

- **395 recipes** of the game's own window: leather, dragonhide and cloth, cutting gems, glass, jewellery and its strings, pottery, urns and their runes, spinning, weaving, battlestaves, tanning. Products, levels, tools, materials, amounts, experience and whether a boost counts are read from the cache at run time. DOCUMENTED.
- **The window** is the game's (1370 and 1371, progress in 1251): categories, number, the last product made comes back, else the best one the player can make (wiki "Make-X" revision 37341408).
- **Where:** spinning wheels, looms, potter's wheels, pottery ovens, furnaces, water sources and tanners are found by the name and option of the object in the cache, so every one on the map works.
- **How long** each takes is the wiki's number on the item's own page, kept with its revision.
- **Thread** lasts five pieces, or four of hard leather (wiki "Thread" revision 37240013). How far a spool is used is saved.
- **Coins** for tanning come out of the backpack and then the money pouch.
- Nothing is taken before a piece is done; walking off, the window's button or leaving the game keeps the rest.

## Mathematical test coverage

`packages/rs3-server/test/making.test.ts`: the window's choice and number, thread, missing needle, water and its vessel, walking off. `facilities.test.ts`: spinning, a ring at a furnace, a pot from wheel and oven, filling buckets, the price of green dragonhide from backpack and pouch, two players at one wheel, leaving halfway.

## Retail-verified behaviour

Nothing of Crafting itself. Two things it shares with the tutorial are: what is made takes the slot of the material, and an empty vessel stays in the slot of the full one (T336).

## Missing content definitions

- 12 products whose page has no ticks (dinosaurhide, dracolich armour, unblessed symbol, unfinished net) and 35 behind something to unlock (masterwork leather and thread, flasks, ...). They answer "You can't make that here yet."
- The crafting guild, the portable crafter, the scrimshaw and clockwork benches, Invention and player-owned port benches.

## Remaining uncertainties

- **Where the game counts the thread of a spool.** Here it belongs to the player.
- **Animations.** Those of the cache were matched to products by what they show; only some families have one.
- Whether the first piece takes as long as the next ones; here it does.
- The words when tools or materials are missing, or when an object has nothing to do with an item.
