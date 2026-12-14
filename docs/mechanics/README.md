# Mechanics

How chances, experience, tools and recipes work in the server, and how to add to them. The goal is the live game of revision 952, not the tutorial: what only fits the tutorial stays in `content/tutorial/`. [AUDIT.md](AUDIT.md) says what was wrong; [spec/](spec/) has the specification and its test vectors. How to write content in general: [CONTENT.md](../CONTENT.md).

## The parts

| Where | What |
|---|---|
| `packages/rs3-mechanics/src/` | The formulas, as plain functions: no server, no cache, randomness is handed in. Some (`divination`, `archaeology`, crop windows, weapon ratings) are only used by the tests so far: they are the specification's, for who builds that part. `xp`, `chance`, `modifiers`, `mining`, `woodcutting`, `smithing`, `combat`, `life`, `runecrafting`, `thieving`, `slayer`, `farming`, `archaeology`, `divination`. The client uses `xp` too. |
| `data/rs3/mechanics/`, `data/rs3/wiki/` | Numbers the cache does not have, each with its source (below). Wiki data only in `wiki/`: its licence is CC BY-NC-SA. |
| `packages/rs3-server/src/skills.ts` | Experience and levels of a player |
| `effects.ts` | What changes chances, experience and levels from outside: outfits, potions, perks. `attempt`, `earn` |
| `repeat.ts` | Doing something over and over in the game's rhythm. It ends a fight, a walk and following, and starting anew does not make the next go come sooner |
| `gathering.ts` | `gather`: chances per try, several rewards |
| `recipes.ts`, `production.ts` | `recipeOf` reads a recipe from the cache; `produce` makes it |
| `storage.ts` | Where things go and come from besides the backpack |
| `toolbelt.ts` | The tool belt, and `chooseTool` |
| `combat.ts`, `combat/`, `prayers.ts` | Fights and prayers: [combat.md](combat.md), [prayer.md](prayer.md) |
| `rituals.ts` | Ritual sites: [rituals.md](rituals.md) |

## Levels and experience

`player.skills`:

- `base(skill)` is what the experience is worth, up to the skill's cap. `level(skill)` is what the player sees, with boosts and drains. `effectiveLevel(player, skill)` adds invisible levels; only chances use it.
- Requirements: to wear something, the base level. To make something, the visible level, unless item param 3649 is 0 (`recipe.boosts`): `refusal` does this.
- `boost(skill, by)` raises the visible level to `by` above the base, and does not add to a higher one. `drain` lowers it, `restore` gives drained levels back. Once a minute after the player entered, each gets 1 nearer to the base. All of it is saved.
- `earn(player, skill, points)` for what a player did. `skills.addXp` is for fixed rewards: no modifiers. Both round down to a tenth.

The client gets the packet `stats`: skill, the **visible** level and whole points. It works out the base level from the points itself (`packages/rs3-ui/src/hud/playerState.ts`), as the game's scripts ask for both (`stat`, `stat_base`). Life points are varps 13537 (now) and 13538 (most), from `player.setLifePoints`.

## Modifiers

A modifier has a stage and does one of `add`, `share` (of what the number was before the stage; they add up) or `times` (they multiply), in the order of `order`, with `round` after it if the game does.

| Stage | Works on | Examples |
|---|---|---|
| `invisible level` | the level a chance uses | familiars |
| `endpoints`, `high endpoint` | the chance at level 1 and 99, before the level counts | Honed |
| `chance` | the result | outfits, Ring of whispers, skillchompas |
| `xp` | experience of `earn` | |
| `most life points` | `player.maxLifePoints` | worn items, bonfires |
| `accuracy level`, `armour level` | the level a fighter's rating is worked out from | prayers |
| `damage`, `critical chance`, `critical damage` | a hit, by the skill that does the damage | prayers |

```ts
game.onModify((player, skill) => (skill === "fishing" && wearsOutfit(player) ? [{ stage: "chance", times: 1.05 }] : []));
game.effect("juju fishing potion", (strength, skill) => (skill === "fishing" ? [{ stage: "chance", times: 1.1 }] : []));
player.effects.start("juju fishing potion", 600); // ticks in the game; saved by this name
```

Add a stage to `modifiers.ts` when a formula has a place for one. The numbers above are examples, not the game's.

## Adding things

**A resource with a chance** (fishing, trees). Put its numbers in a file of definitions, then:

```ts
gather(player, {
  skill: "fishing", first, every: 4, animation,
  tool: { kind: { items: [NET] }, missing: "..." },            // { category: 35 } hatchets, 67 pickaxes, 4604 mattocks
  there: () => stillAt(player, loc),
  rewards: [{ item, level: 15, xp: 40, chance: { profile: HIGH_RESOLUTION, endpoints: { low: 24, high: 128 } } }, ...],
  then: (reward) => !fell(),                                   // false stops
});
```

Rewards are tried in their order; one the player has no level or `bait` for is passed over, and the bait goes with the reward (`noBait` says that there is none left). When the tool changes the chance, ask `chooseTool` first and work out the endpoints from its params.

**Work with progress** (mining, anvils, archaeology): `repeat` with its own sum, `chooseTool` for the tool, `store` for what comes out, `earn` for the experience. Keep the progress on the player or the item, so that starting again goes on.

**A recipe.** `recipeOf(world.data, product)` has levels, tools, materials (with alternatives), amount, experience and work for an anvil. Only the rhythm, animation and place are yours:

```ts
produce(player, { recipe, every: 4, times: 28, animation, there: () => stillAt(player, furnace), outcome: () => (burns() ? { item: BURNT, xp: false } : undefined) });
```

Every go takes all its materials or none, and the product goes where the first one was, or to the first free slot when a vessel stays behind (an emptied bucket keeps its own slot). Some recipes ask for more than levels (`recipe.unlocks`), by the game's own kind and number: 61 is a quest, 62 one of many questions of client script 7163. They are refused until content answers: `game.unlock(62, 187, (player) => atOrdinaryAnvil(player))`.

**The window for making things** (make-X): the families of it need no code per product. `content/skills/making.ts` opens it for an option of an item or for one item on another, `content/skills/facilities.ts` for objects: one line there (name and options of the object, the menus, the wiki's name of the place) makes every one on the map work. By hand: `makeAt(player, placeAt(player, loc, menus, "Furnace"), item?)`. Where the cache's experience can't be read like that of other recipes, `wiki/production-experience.json` has it, or says that nobody knows it. A product is refused until `wiki/production.json` or `mechanics/production.json` has its ticks; `node tools/fetch-wiki-production.ts` reads them from the wiki.

**A storage** (ore box, metal bank): `game.storage({ fills, room, add, count, remove })`. Gathering and making use it from then on. With `standIn` it answers the recipes of the cache that name a pseudo item for it (47066 metal bank, 47067 ore box); `first` says whether it is used before the backpack.

**An ability:** a record in `data/rs3/mechanics/abilities.json` with its hits; everything else is in the cache. What no record can say is a few lines in `combat/attack.ts`. See [combat.md](combat.md). **A prayer:** a record in `data/rs3/wiki/prayers.json`.

When something is not known, refuse it as the game refuses things ("Nothing interesting happens."). Never fall back on a number of the tutorial.

## Definitions

A file in `data/rs3/mechanics/` or `data/rs3/wiki/`, read with `definitions<Shape>("wiki/trees")`:

```json
{
"about": "...", "licence": "CC BY-NC-SA 3.0 (only and always in wiki/)",
"evidence": {
  "page": { "revision": 952, "source": "wiki Tree, revision 37000000", "confidence": "DOCUMENTED" },
  "guess": { "revision": 952, "source": "wiki Tree, revision 37000000", "confidence": "UNRESOLVED", "note": "The page gives a range." }
},
"records": [{ "item": 1511, "xp": 25, "respawn": 9, "evidence": { "respawn": "guess", "rest": "page" } }]
}
```

`evidence` of a record is one name, or one per field with `rest` for the others. A file with anything missing is refused when it is read, and `test/definitions.test.ts` reads them all.

| Label | Means |
|---|---|
| CAPTURE_VERIFIED | Seen in a recording of the live game (name the ticks), or the owner saw it. Nothing else earns this. |
| DOCUMENTED | In the pinned cache, or on a named page and revision of the wiki |
| DERIVED | Worked out from those |
| UNRESOLVED | Not known; the note says what |

In code the label and the source are in the comment of the formula or constant.

## Evidence

1. The recording, never in the repository; [formats/captures.md](../formats/captures.md), [formats/tutorial.md](../formats/tutorial.md). Recorded numbers without names or texts are in `packages/rs3-mechanics/test/recorded.test.ts`.
2. The cache, pin 20261212: config enums 716, 10699, 10865 and 10868 (experience, caps), client scripts 1432 (combat level), 14717, 7105, 7106, 7113 and 3833 (recipes), 7163 (unlocks), 7090 (tool belt).
3. The wiki, by page and revision. 4. The specification.

Tests: `node --test "packages/rs3-mechanics/test/*.test.ts"` runs every vector of the specification; a vector whose mechanic nobody implements fails. `packages/rs3-server/test/skills.test.ts` has the services.

## Not known yet

- Whether a roll equal to the threshold wins (1 in 2,550,001).
- When the first try of fishing and woodcutting is. The recorded first success came 6 ticks after the start both times: a first try after 2 and then every 4, or after 6, both fit.
- How experience with extras rounds: once at the end here.
- The experience of a last go that makes fewer than usual, where the cache counts it by the go: its share here.
- Whether a lesser pickaxe comes back when a better one goes on the belt. It does here (DERIVED: the wiki says since 2 December 2026 that tools can be taken off it). Taking tools off is not built.
- At T488 a swing had the critical bonus without its hit mark, at T538 the mark without the bonus.
- Life points come back on ticks of the world here; the player's own clock is as likely. No recording shows it.
- Whether a boosted level is enough to use a tool. It is here.
