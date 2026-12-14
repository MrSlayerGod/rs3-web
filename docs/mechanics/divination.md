# Divination

`rs3-mechanics/src/divination.ts`, `content/skills/making.ts`.

## Implemented mechanics

- **Weaving energy:** 116 recipes of the cache (portents, signs, transmutation) by "Weave" on any energy.
- **As formulas only,** because nothing can be harvested yet: energy of a harvest (1 to 3, 2 to 3 from level 45, 3 from 75), the points for enriched memories at 39, 59, 79 and 99, chances over 100% (specification 10.4).

## Mathematical test coverage

`packages/rs3-mechanics/test/otherSkills.test.ts`: every limit between the bands, chances of 100 and 150% at the edge of the roll. `packages/rs3-server/test/facilities.test.ts`: oak logs out of flickering energy.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet.

## Missing content definitions

- Wisps, springs, memories, rifts and their three rewards, caches, boons, divine locations. Needed first: the chance of a harvest by level, how long a spring lasts, experience by memory.
- 25 recipes behind an unlock (boons, elder energy); four without ticks.
- The older energies (items 29189 and on) have recipes of their own in the cache that no menu leads to.

## Remaining uncertainties

- How 1 to 3 energy is spread; evenly is an assumption.
- The base chance of an enriched memory.
- Ticks of willow logs and raw tuna are those of the other logs and fish (DERIVED).
