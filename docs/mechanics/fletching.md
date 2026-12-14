# Fletching

`content/skills/making.ts`, with the files of [Crafting](crafting.md).

## Implemented mechanics

- **218 recipes** of the window: arrow shafts and headless arrows, arrows, bolts, darts and gem tips, unstrung bows and their strings, crossbow stocks, limbs and strings, shieldbows, incense sticks, wood shards. All from the cache, by the options "Craft", "Fletch", "String", "Feather" and "Tip", or by using one thing on another.
- Products that come by the number (15 arrows, 20 shafts of oak) follow the cache's amounts. When the last batch has too little, it makes fewer and gives that share of the experience.
- Logs open at what was made last, else at the best product; incense sticks only when those were last (wiki "Make-X" revision 37341408).

## Mathematical test coverage

`packages/rs3-server/test/making.test.ts`: the family of oak logs, a product that stands for another in the window (cache param 2989), the number set with the slider, walking off.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet. The window was played in the running game: 8 oak logs to 160 shafts, in the game's own layout.

## Missing content definitions

- 67 recipes behind an unlock (blisterwood, ogre bows, eternal magic and primal bows, masterwork); two without ticks (tortle trap, eldritch crossbow).
- The fletching workbench's 18 products and the portable fletcher.

## Remaining uncertainties

- What a short last batch is worth.
- Animations of some families.
- Ticks are the wiki's and have not been timed.
