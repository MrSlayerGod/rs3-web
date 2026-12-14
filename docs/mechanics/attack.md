# Attack

Shared rules: [combat.md](combat.md).

## Implemented mechanics

- Aims every melee attack: accuracy rating of the visible level (floor(L³/1250 + 4L + 40)) and the weapon's own accuracy, with prayers as extra levels.
- Requirement for melee weapons and the books' abilities, by base level.
- Adaptive Strike (7), Assault (3), Overpower (15), Rend (18), Fury (21). Bloodlust from level 18 (client script 7495).
- Experience from melee kills, when ticked.

## Mathematical test coverage

Ratings: the specification's vectors. `combat.test.ts`: the recorded rating, each ability's cost, rest and hits, and Assault with full Bloodlust. Prayer levels: `prayers.test.ts`.

## Retail-verified behaviour

Rating 44 at level 1 (varp 3561, T0). 983 at level 90 (S0), also with a staff without a spell. The dagger's 100% against the rat (variable 7158, T687).

## Missing content definitions

Abilities from level 37 on, among them Hurricane, Dismember, Punish and Berserk; they are on the bar of who has the level, and Revolution passes them over.

## Remaining uncertainties

Whether a boosted level counts for an ability; the base level does here.
