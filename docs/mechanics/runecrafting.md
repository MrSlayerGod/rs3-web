# Runecrafting

`rs3-mechanics/src/runecrafting.ts`, `content/skills/runecrafting.ts`. Data: `wiki/runes.json`, `mechanics/altars.json`.

## Implemented mechanics

- **Runes per essence:** one more at each multiple of the rune's period, n² + 10, and the wiki's own numbers for the runes that do not follow it. On top of that a chance of one extra, which rises to about 60% just before the next multiple; miasma runes have no such chance (wiki "Runecrafting" revision 37311075).
- **The whole backpack at once,** experience by the essence and not by the runes. "Savvy runecrafting" multiplies it by 1.75 to 4 from base level 25 to 105, as in the cache's skill guide (structs 52310 to 52315).
- **Eleven altars,** air, mind, water, earth, fire, body, cosmic, chaos, nature, law and death: the ruins let in who carries or wears the talisman or tiara, the portal leads out, talismans tell the direction, tiaras are made.
- Rune essence only where the rune takes it; pure essence for all.

## Mathematical test coverage

`packages/rs3-mechanics/test/runecrafting.test.ts`: the wiki's whole table of multiples, the chance, savvy. `packages/rs3-server/test/runecrafting.test.ts`: a backpack at an exact level, a boost (more runes, not more experience), wrong essence, low level, entering and leaving, tiaras.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet. In the running game 20 pure essence at level 49 gave 105 air runes.

## Missing content definitions

- Astral, blood, soul, time and the necrotic altars: their numbers are in `runes.json`, but no way to reach them.
- Combination runes, Ourania, the runespan, the abyss, pouches, magical thread, exalted and unstable essence, staves at altars, "Use" and "Configure" at an altar.

## Remaining uncertainties

- Whether the extra rune is rolled for each essence (here) or once for a backpack.
- The line of that chance: from 0 to 60% is DERIVED from the wiki's words.
- Where the player stands after the ruins and the portal: the nearest free tile (DERIVED).
- The animation and how long the action takes.
