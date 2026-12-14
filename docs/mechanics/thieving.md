# Thieving

`rs3-mechanics/src/thieving.ts`, `content/skills/thieving.ts`. Data: `wiki/pickpocketing.json` (63 kinds of target), `wiki/stalls.json` (25), both made by `tools/fetch-wiki-thieving.ts`.

## Implemented mechanics

- **Pickpocketing** by the rules since "Lost Her Marbles" (wiki "Thieving" revision 37237960): 75% at the target's level and 1% more for each level above; 15, 20 or 25% more for the first 10 tries (25 tries from level 100); a quarter of a percent less for each later one. It goes on every 3 ticks until the player is caught, moves or is full.
- **Caught:** the target's damage and share of the base life points, and 5 ticks without moving. Nothing protects from it.
- **Loot** by the wiki's tables: what is always there, and at most one thing of the table.
- **Stalls:** level, experience, loot and the time they stay empty. The empty stall is the object the cache has for it.

## Mathematical test coverage

`packages/rs3-mechanics/test/thieving.test.ts`: the chance at both ends, every class of head start, the first try after it, damage. `packages/rs3-server/test/thieving.test.ts`: the rhythm, being caught and the stun, low level, full backpack, walking off, every entry of the farmer's table in its exact share, a stall that fills again.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet. A man in the running game was robbed 9 times in a row.

## Missing content definitions

- Targets and stalls whose loot the wiki gives without numbers are left out; `unknown` counts them in records that are there. A target without a record answers "Nothing interesting happens."
- Chests, safes, doors, traps, the pyramid, lock-outs at Rogues' Castle, the Arc and Prifddinas, camouflage, gloves and masks.

## Remaining uncertainties

- **Several pockets at once** (x2 to x4): the levels for it are known, the chance is not, so it never happens here.
- **Who sees a thief at a stall.** Owners and guards stop and attack in the game; no source says from how far. Here nobody does.
- The animation (881, from the notes of OpenRS), the hit mark, how damage is rounded, and that the target stands still meanwhile.
- The first try comes after 3 ticks here.
