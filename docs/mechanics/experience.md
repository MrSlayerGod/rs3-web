# Experience

`rs3-mechanics/src/xp.ts`, `life.ts`; `rs3-server/src/skills.ts`, `effects.ts`. How to use them: [README](README.md#levels-and-experience).

## Implemented mechanics

- Kept in whole tenths of a point. Each award is rounded down to a tenth before it is added, up to 200 million points.
- The standard curve to level 120 (config enum 716) and Invention's own table to 150 (config enum 10699). Caps of 99, 110 or 120 for each skill from config enum 10865. DOCUMENTED.
- Base level, visible level (boosts and drains, 1 nearer to the base each minute) and invisible levels, which only count for chances.
- Everything that makes or gathers goes through `earn`, which applies modifiers of the stage `xp`; quest-like rewards go through `addXp`, which does not.

## Mathematical test coverage

`packages/rs3-mechanics/test/`: the specification's vectors for the curve, every row of both tables against the enums, the caps, the rounding and the 200 million. `packages/rs3-server/test/skills.test.ts`: boosts, drains, recovery, saves of older versions.

## Retail-verified behaviour

| What | Where |
|---|---|
| Each award is rounded down to a tenth by itself | mining swings T480 to T538; fights T700, T738, T932 |

The rest comes from the cache or the wiki, not from a recording.

## Missing content definitions

- What changes experience: bonus experience, auras, outfits, urns, double experience, the assist system. The stage for them exists; the things themselves do not.

## Remaining uncertainties

- The order in which several experience modifiers are applied and rounded.
- The minute after which boosts wear off counts from entering the game here. No source says when the game's begins.
