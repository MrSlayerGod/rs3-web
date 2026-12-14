# Summoning

`content/skills/facilities.ts`, with the files of [Crafting](crafting.md).

## Implemented mechanics

- **Infusing at an obelisk:** 182 pouches and scrolls in the game's own window, sorted by charm, with the cache's levels, shards, charms, ingredients, amounts and experience; one a tick.

## Mathematical test coverage

`packages/rs3-server/test/facilities.test.ts`: spirit wolf pouches until the shards run out, with the experience. There is no formula to test apart from that.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet. Five pouches were infused at the obelisk of Taverley in the running game.

## Missing content definitions

- **Familiars:** summoning one, how long it stays, its special moves, carrying, fighting. None of it is there, so a pouch can only be made.
- Summoning points are in the cache's interface but not kept: "Renew points" does nothing.
- 8 pouches behind an unlock; the jackalope pouch has no ticks on its page.
- Swapping pouches for shards, pets, ancient summoning.

## Remaining uncertainties

- 91 scrolls have no ticks on their page; they get the 1 of those that have (DERIVED).
- Whether pouches are infused one by one or as a batch, and the animation.
