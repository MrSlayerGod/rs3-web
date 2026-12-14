# Strength

Shared rules: [combat.md](combat.md).

## Implemented mechanics

- The level's part of melee ability damage, for each hand.
- A melee weapon of a tier above the Strength level does 75% of its damage and the other 25% by level / tier (client script 8461). The wiki and the specification cap the tier instead; the recorded 41 of a bronze dagger at level 1 fits only the script.
- The extra damage of critical melee hits, by the base level: 10% below 20, then 5% more every 10 levels.
- Experience from melee kills, when ticked; the box is only there for melee.

## Mathematical test coverage

The specification's vectors for ability damage and criticals; `combat.test.ts` for the recorded damage with and without a dagger, and that a second weapon adds about half.

## Retail-verified behaviour

3 by hand and 41 with the dagger at level 1 (varp 3531, T0 and T656); 223 without a weapon's help at 81 (S0), where rounding the level's part down gives 222. A hit of 110 to 130% of 41 gives 45 to 53; recorded were 49, 51 and 53.

## Missing content definitions

None of its own.

## Remaining uncertainties

- The share of a weapon above the Strength level is kept exact until the damage is rounded once; the script shows whole percents.
- Extra critical damage goes by the base level. The wiki (Critical strike) only says "the level", so a boosted one may count.
