# Herblore

`content/skills/making.ts`, with the files of [Crafting](crafting.md).

## Implemented mechanics

- **218 recipes:** cleaning herbs, unfinished potions, potions of three and four doses, grinding and crushing, combination potions as far as their parts can be made. Levels, materials and experience from the cache; ticks from the wiki.
- "Clean", "Mix", "Grind", "Crush" and "Powder" open the window with what the item goes into.
- The vial of water leaves nothing; buckets, jugs and bowls stay.

## Mathematical test coverage

`packages/rs3-server/test/making.test.ts`: a herb from grimy to a finished potion, with every experience award and the room that is needed.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet.

## Missing content definitions

- 97 recipes behind an unlock: overloads, quest herbs and potions, bombs. They are refused.
- **Drinking:** potions can be made, but not drunk, decanted or combined; `player.skills.boost` and `player.effects` are there for it.
- Botanist's workbench, portable well, Meilyr recipes, the scroll of cleansing and factory outfit.

## Remaining uncertainties

- The ticks of "Summoning renewal (3)" are those of the other potions of three doses (DERIVED).
- The chance of extra doses from equipment is not there.
