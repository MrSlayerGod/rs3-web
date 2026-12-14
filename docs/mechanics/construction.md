# Construction

`content/skills/facilities.ts`.

## Implemented mechanics

- **Planks at a sawmill:** the window's 11 recipes, 2 ticks each, with the cache's levels and experience. The map has a sawmill of this kind in Rimmington.

## Mathematical test coverage

`packages/rs3-server/test/facilities.test.ts`: three logs into three planks.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet.

## Missing content definitions

- The house: rooms, hotspots, furniture, servants, flatpacks, contracts, Fort Forinthry. Nothing of it is there.
- Operators who saw planks for coins ("Buy plank"), the plank maker, the stonecutter.

## Remaining uncertainties

- Whether a sawmill asks for anything besides logs on this build; the cache's recipe does not.
