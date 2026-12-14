# Audit: the server against the mechanics specification

The [specification](spec/RS3_Gameplay_Mechanics_Specification.md) held against the server as it was on 2026-12-12 (protocol and cache 952, pin 20261212). Files are in `packages/rs3-server/src/`. Lines of files that the foundation replaced (`skills.ts`, `skilling.ts`, `toolbelt.ts`) are those from before; all others are of the code now. "Now" says what the foundation changed; what it left to a skill's own work names that work.

Verdicts: **right**, **wrong**, **fitted** (a number that reproduces the recorded tutorial and nothing else), **hard-coded** (right for the tutorial's one case), **missing**.

| Spec | What the server did | Verdict | Now |
|---|---|---|---|
| 1.1 curve | The standard curve (`skills.ts:9`) | right up to 99 | One table to 120, and Invention's own; checked against config enums 716 and 10699 |
| 1.1 caps | 99 for every skill (`skills.ts:5`) | wrong: 99, 110 or 120 | Config enum 10865 |
| 1.1 most experience | none | missing | 200,000,000 |
| 1.1 boosts | one level only (`skills.ts:28`) | missing | Base, visible and invisible levels; visible ones go back by 1 a minute |
| 1.2 awards | Fractions of a point added up as they come (`skills.ts:33`) | wrong | Whole tenths, each award rounded down |
| 2.1 to 2.3 chances | A chance was a function the content had to make up (`skilling.ts:39`); no order of rewards, no modifiers | missing | `rs3-mechanics/src/chance.ts`, `gathering.ts`, `effects.ts` |
| 3.1, 3.5 mining | A swing fills 32 to 51 of a 255 bar (`content/tutorial/mining.ts:29`) | fitted | [mining.md](mining.md): one `mine` for every rock, also the tutorial's |
| 3.3 critical swings | 1.6 times the fitted amount (`content/tutorial/mining.ts:30`, `:91`) | fitted; the game adds 5 at level 1 | as above |
| 3.4 rockertunities | Gives the whole ore at once (`content/tutorial/mining.ts:85`) | wrong; 4 times the damage | as above |
| 3.5 experience | 1 per swing and 2 per ore (`content/tutorial/mining.ts:83`, `:71`) | fitted | as above |
| 3.5 overflow | Thrown away (`content/tutorial/mining.ts:68`) | wrong | as above |
| 3.2 stamina, 3.5 data of other rocks | none | missing | `content/skills/mining.ts`, `data/rs3/wiki/rocks.json` |
| 4 fishing | One certain shrimp after 6 ticks (`content/tutorial/survival.ts:96`) | hard-coded, marked as the tutorial's | [fishing.md](fishing.md): ten kinds of spot, bait, spots that move; the island keeps its certain first shrimp |
| 5.1 woodcutting | One certain log after 6 ticks (`content/tutorial/survival.ts:106`) | hard-coded, marked as the tutorial's | [woodcutting.md](woodcutting.md): 11 kinds of tree, every hatchet |
| 5.2 felling | Always after one log, back in 9 ticks (`content/tutorial/survival.ts`, `TREE_GROWS`) | hard-coded | as above: a roll after each log; the island keeps its 9 ticks |
| firemaking | One fire, 40 experience; the logs vanished and the player stepped aside a tick late (`content/tutorial/survival.ts`) | hard-coded, partly wrong | [firemaking.md](firemaking.md): 13 kinds of logs, bonfires; the island keeps its fire of 119 ticks |
| 6.1, 6.2 heat | 306 most, 51 a tick (`content/tutorial/dagger.ts:7`, `content/tutorial/smithing.ts:41`), the right bands (`dagger.ts:20`) | hard-coded; right at level 1 only | `rs3-mechanics/src/smithing.ts`; [smithing.md](smithing.md): every metal |
| 6.3 to 6.6 | One dagger: 200 work, 30 experience, kept on the item's own variables | hard-coded; the form on the item is the game's | Work, materials, tools and experience of every item come from the cache (`recipes.ts`); worked by `content/skills/smithing.ts`, also the dagger |
| 7.1 smelting | Bronze only, 4 ticks, 1 experience (`content/tutorial/smithing.ts:35`, `:103`) | right, hard-coded | `recipeOf` and `produce`, [smelting.md](smelting.md) |
| 7.2 cooking | Never burns; 50 experience for the shrimp, 60 for the bread (`content/tutorial/survival.ts:159`, `content/tutorial/chef.ts:8`) | hard-coded; the ordinary game gives 30 and 40 | [cooking.md](cooking.md): burning, fires and ranges for 33 foods; the island keeps its points and burns nothing |
| 7.2 baking | The bread took 1 tick (`content/tutorial/chef.ts`) | wrong; 3 in the recording (T345 to T348) | as above |
| 8.1 combat level | Counts 1 in place of half of Summoning (`skills.ts:42`) | wrong on a members' world | Client script 1432 |
| 8.2 ability damage | Level and weapon damage, 1.5 times for two hands, (`combat.ts:248`) | fitted; no tier limit, armour bonus or off hand | Formula in `rs3-mechanics/src/combat.ts`, used by `combat/loadout.ts` |
| 8.2 magic | Every staff does 480 (`combat.ts:40`) | hard-coded | done: [combat.md](combat.md) |
| 8.3, 8.4 hit chance | Right shape, but always the affinity for the same style (`combat.ts:253`), no armour penalty; a hit does at least 1, so nothing misses (`combat.ts:255`) | wrong | done: [combat.md](combat.md) |
| 8.5 range | 92 to 108% (`combat.ts:255`); the basic attacks have 110 to 130 and 90 to 110 | fitted | done: [combat.md](combat.md) |
| 8.5 critical hits | 10% more at every level (`combat.ts:255`) | wrong above 19 | `criticalBonus` |
| 8.6 timing | An attack every 3 ticks, 9% adrenaline (`combat.ts:14`, `:22`) | right for basic attacks; other abilities are refused | done: [combat.md](combat.md) |
| 8.7 NPCs | Hit between 0 and their most, with a fixed affinity of 55 (`combat.ts:183`); 100 life points a level when the wiki has none (`npcStats.ts:19`) | invented | done: the attack's own affinity, unknown life points refuse, the damage is marked UNRESOLVED (combat.md) |
| 8.8 experience | A twentieth of the life points, and a third of that for Constitution | right for skills, wrong for Constitution (0.0165 of the life points) | `combatXp`, for who kills it; shares by damage and by the settings |
| 9.1 life | 100 a level; a thousandth back each 10 ticks outside a fight (`combat.ts:216`) | right | Also from modifiers, and a boost no longer raises it; food: [constitution.md](constitution.md) |
| 9.2 prayer | Points can be filled (`player.ts:123`); nothing drains them, no prayer works | missing | `prayers.ts`: [prayer.md](prayer.md) |
| 10.1 to 10.5 | none, but for Runecrafting's multiples, which used a formula for runes that don't follow it | missing | Recipes of every family through one window: [crafting](crafting.md), [fletching](fletching.md), [herblore](herblore.md), [summoning](summoning.md), [divination](divination.md), [archaeology](archaeology.md), [construction](construction.md). Altars: [runecrafting](runecrafting.md). Also [thieving](thieving.md), [farming](farming.md), [slayer](slayer.md). Not begun: [agility](agility.md), [hunter](hunter.md), [dungeoneering](dungeoneering.md), [invention](invention.md) |
| 0.2 production | All materials were checked, then taken one by one (`skilling.ts:75`); what did not fit dropped on the ground; nobody used it | approximate | `production.ts` |
| 0.2 tools | Any tool of a list; five tools on the belt (`toolbelt.ts:7`) | missing | 196 tools from the game's script; the choice follows the player's level |
| 0.2 persistence | Experience, items and their variables | right | Also boosts and effects; version 4, older saves are converted |
| 0.2 randomness | `Math.random` everywhere | missing | `world.random`, in every service and in combat and mining |

## What the recording says where the specification does not

Ticks of the first recording of the tutorial. `rs3-mechanics/test/recorded.test.ts` checks them.

- **Experience rounds down to a tenth at each award.** The total after the mining swings of T480 to T538 fits nothing else.
- **A swing's experience comes from its damage before the cap, its progress after it.** T488: 44 damage gave 11.6 experience but one ore of 40.
- **What is over stays** for the next ore (T504, T538).
- **A rockertunity multiplies the sum of levels, pickaxe and critical bonus** (T488), with the pickaxe's average, rounded down (T538).
- **The first swing lands 2 ticks after the player stands at the rock, the next every 4**; the animation starts at once and then 1 tick before each.
- **The heat band of a blow is the one before it takes its 10** (T615, T617).
- **Fights:** every share of the experience is rounded down to a tenth by itself (T700, T738, T932).
