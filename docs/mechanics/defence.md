# Defence

Shared rules: [combat.md](combat.md).

## Implemented mechanics

- Armour rating: worn armour (param 2870, whole points) and the rating of the level, with prayers as extra levels.
- Affinity of who is hit: that of each worn piece, weighted by its armour; 60 without any.
- Each level takes a thousandth off the damage (client script 8465).
- Experience from every style, when ticked.
- Armour of the wrong style costs accuracy: the game's numbers for armour that is weak and strong against the weapon's style.

## Mathematical test coverage

The specification's vectors for armour, penalty and hit chance; `combat.test.ts` for the damage of a monster at its highest roll.

## Retail-verified behaviour

Rating 44 at level 1 and 48 at level 2 (varp 3563), armour 1 for who wears nothing (711), affinity 60 for every style (712, 713, 714, 11217), all at T0 to T746.

## Missing content definitions

The abilities of the Defence book (Anticipation, Freedom, Barricade and others) are refused. Tank armour's share of damage taken off, and shields that block.

## Remaining uncertainties

In which order Defence, protection prayers and rounding follow each other: the level first here.
