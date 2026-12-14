# Archaeology

`rs3-mechanics/src/archaeology.ts`, `content/skills/facilities.ts`.

## Implemented mechanics

- **Restoring** 240 artefacts at any archaeologist's workbench, with the cache's materials, levels and experience, in 10 ticks each.
- **As a formula only:** what following the time sprite does (specification 10.1): 10% more experience from 1% focus, 20% more and 10% more precision from 40%, and at 100% a certain material, two to five times the precision by level, and focus back to 60%.

## Mathematical test coverage

`packages/rs3-mechanics/test/otherSkills.test.ts`: each threshold and level. `packages/rs3-server/test/facilities.test.ts`: the centurion's dress sword with its materials and 250 experience.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet.

## Missing content definitions

- **Excavating.** Hotspots, artefact progress, material chances, soil, screening, caches, relics, collections, research. Mining's numbers are not used in their place.
- Four artefacts behind an unlock.
- The workbench's "Store", and materials taken from the storage: only those in the backpack count.

## Remaining uncertainties

- Progress and material chance of an excavation, the pool of artefacts, how precision is rounded.
- Whether full focus keeps the 20% experience; here it does (DERIVED).
- The window opens at one group of artefacts; the cache has no names for the groups, so there is no list to switch between them.
