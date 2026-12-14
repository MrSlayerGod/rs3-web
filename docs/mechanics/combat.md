# Combat

Rules of 2 March 2026 and later, revision 952. Formulas: `packages/rs3-mechanics/src/combat.ts`. Server: `combat.ts` (whose turn it is) and `combat/`:

| File | What |
|---|---|
| `loadout.ts` | what a player fights with and what protects them, from items and levels |
| `abilities.ts`, `data/rs3/mechanics/abilities.json` | abilities: costs, rest and level from the cache, hits from the definitions |
| `attack.ts` | using one: what it costs, what is seen, its rolls |
| `hits.ts`, `rewards.ts` | damage that lands, deaths, experience |
| `monsters.ts`, `npcStats.ts`, `noises.ts` | what NPCs do, their numbers, their cries |
| `spells.ts`, `focus.ts`, `recovery.ts`, `stats.ts`, `marks.ts` | spells and runes; cooldowns and stacks; what comes back by itself; what the windows show; hit marks and bars |
| `clock.ts`, `aggression.ts` | when a fight is over; who goes for a player unasked |
| `content/monsters.ts` | the monsters around Lumbridge and the guards that hunt them |
| `content/skills/combat.ts` | the action bar, the books, the combat settings |

Per skill: [attack](attack.md), [strength](strength.md), [defence](defence.md), [ranged](ranged.md), [magic](magic.md), [necromancy](necromancy.md), [constitution](constitution.md), [prayer](prayer.md).

## Implemented mechanics

- **Ability damage** per hand from level, weapon and armour bonus. The weapon counts by its tier, which is worked out from its damage, speed and accuracy params; Strength, ammunition or the spell limits it. A second weapon does half; two hands do one and a half. What the level is worth is rounded to the nearest, then each part down.
- **Hit chance** in thousandths = floor(floor(100 x accuracy / armour) x affinity / 10), at most 1000, then what is added to it; it scales the damage. Below 1% nothing lands. The affinity is the weakness's, or goes by the two styles (NPC params 2849 to 2852); others hit a necromancer at the last of them, 50. A monster's armour is param 2865 and what its Defence level gives: the level whose rating that param is, or the wiki's for the 1 in 20 without it. Armour of another style costs accuracy.
- **Rolls** (order of the wiki's "Ability damage"): the chance scales the ability damage, then come prayers, then the roll between the ability's least and most, then the critical hit; each step is rounded down; at most 30,000.
- **What flies:** an ability flies as its style's basic attack does unless its definition says how (`flights`: Wild Magic's two at once, Sonic Wave); `first` is the tick in which it lands, `self` the graphic on who uses it.
- **Critical hits:** 1 in 10; the extra damage goes by the base level of the skill that does the damage.
- **Rhythm:** 3 ticks between abilities, whatever the weapon. A picked ability waits until it has rested and there is adrenaline. Another click on Attack on who one already fights changes nothing (UNRESOLVED: no capture has one). Channelled ones stop when the player walks off.
- **19 abilities of beginners**, with Bloodlust, Necrosis, Flow, Fury, the discounts and the criticals of some. Any other ability is refused: "That ability can't be used here yet."
- **How to use one:** the action bar with its keys, or a click in the books. In Revolution the game fills the bar (client script 1931) and uses the first ability that can be; a basic attack only when none can. The slots of the player's own bar number the books 1 melee, 3 Defence, 4 Constitution, 5 ranged, 6 magic, 17 Necromancy (client script 5889), not as param 2806 does. The switches for each kind of ability in the settings work.
- **Adrenaline:** 90 of 1000 for a basic attack, what the cache says for others, 50 less every 2 ticks from 18 ticks after the last swing by them or at them.
- **Experience** comes with the kill, from the wiki's number for the monster or a twentieth of its life points; by damage between players, then by style, then in equal parts to the skills ticked in the settings (varp 627). The loot goes to who did most.
- **NPCs** attack with the speed, style and most damage of their params; one without damage (the tutorial's rat) never does. They go for who hits them and walk around things. The chance decides whether they hit; each whole damage up to the most is as likely. Who is hit fights back, unless they turned that off (varp 462), also when they work at something over and over (`repeat.ts`), which that ends; not in a conversation, a scene or a trade.
- **Who an NPC fights** can be another NPC (`npc.enemy`). Both sides follow the same rules, marks and bars; a type that `hunts` (`Fighter` in `content.ts`) looks for prey beside it.
- **How far it is to an NPC that covers several tiles** goes from edge to edge, for who strikes it, for it, for what it sees and for its leash; an arrow or spell needs a free line to the nearest of its tiles. CAPTURE_VERIFIED for a ghost troll of 2 x 2: the first blow came from 6 tiles off its near side (R13 T1879).
- **Aggression:** what the wiki file calls aggressive (`npc-life-points.json`), and a `Fighter` with `aggressive`, goes for a player it has in sight within 3 tiles, unless their combat level is more than twice its own, they or it have a fight going, or they have been around for 1000 ticks (a region of 16 tiles around where they came to rest; leaving it starts anew). Monsters of level 76 and more fear nobody, and one whose `mayAttack` content decides about is left to that content. One for whom nothing came of it in 16 ticks, e.g. across water, leaves that player alone in that place from then on, unless it can strike from where it stands.
- **The clock of a fight** runs 16 ticks from the last swing of either side: the target window, the stance of a fighter and varbits 1899 and 27003 stay that long, then the NPC is healed completely. Guards keep their wounds (`keepsWounds`). Only this clock keeps a player from the lodestones: being looked at by a monster that has not struck does not.
- **What misses** says so in the tick of the swing for a melee blow (mark 482, spark 3466, a flinch); nothing at all is seen of a spell that fails but the spell.
- **Leash:** an NPC goes after nobody further than 8 tiles from its spawn. From who is further, but still fights it, it walks straight away while it looks at them, and turns around when they are back.
- **Life points:** NPCs get 1 back every 100 ticks, also in a fight; all of them when its fight is over; players regenerate every 10 ticks from when they entered, also in a fight.
- **Death** of a player: 5 ticks on the ground, then Death's office or Lumbridge ([constitution.md](constitution.md)). Who killed them turns away a tick after they fell.

## Mathematical test coverage

All vectors of the specification (`rs3-mechanics/test/vectors.test.ts`). `recorded.test.ts`: the ability damage of six more loadouts, six chances to hit, the ends of the recorded rolls. Three vectors are off by one or keep a fraction the game cuts; what is expected there instead, and why, is in `vectors.test.ts`. `rs3-server/test/combat.test.ts`: the ability damage of all six loadouts of the tutorial; every recorded hit among the hits the formula can give, with 100 rolls per weapon; a critical hit; cost, rest, number and tick of hits; Bloodlust; the order of Revolution; runes and arrows at the rolls on both sides of their chances; two weapons; shares of two players; protection at the highest roll. `hostile.test.ts`: 1,500 ticks of random packets in a fight.

## Retail-verified behaviour

| What | Where |
|---|---|
| Ability damage: 3 by hand, 41 dagger, 28 bow without arrows, 76 with bronze arrows, 3 staff without a spell, 76 with Air Strike | T0, T656, T723, T725, T921, T924 (varp 3531) |
| Dagger hits 53, 53, 49, 51; bow 72, 73, critical 81; a chicken with 50 life points killed by one Air Strike | T688 to T697, T729 to T735, T932 |
| 3 ticks between attacks; melee lands 1 tick after the swing, arrows and spells 2 | T687 to T738, T930 |
| 90 adrenaline per basic attack; how it drains | T687 to T719 |
| Damage past the last life point does not count | T700, T738, T932 |
| 1.2 Magic, 1.2 Defence and 0.8 Constitution for 50 life points | T932 |
| Arrows lie under the target as the hit lands, not every time | T729, T735, T738; not T732 |
| What the client is told with an attack: global cooldown, ability, chance to hit | T687 |

T is a tick of the capture of 12 December 2026 (the tutorial); F one of 13 December 2026 (the bridge of Lumbridge). Of the same two days and the next: S one of 13 December; K 13 December (The Blood Pact); N 14 December (Necromancy); L 14 December (a Crassian Leviathan); V 14 December (the dungeon around it).

| Formulas | Where |
|---|---|
| Ability damage 102, 106, 112 with a death guard at Necromancy 2, 3, 5; 87 with a staff of air at Magic 3; 827 at Magic 99; 223 with a staff without a spell, Strength 81, Attack 90, and a rating of 983, that of Attack | N1869, N1912, N2174; N0; L0; S0 |
| Chance to hit 490, 873, 828, 430, 805 and 236 thousandths, all six only with both cuts. Where the wiki has Defence 1 for three of them, the param gives 4, 5 and 5, and fits | K192, K302, K435, K534, K610; L262 |
| 105 basic attacks of six recordings that did not kill, in every style, and 89 direct hits of L within the ends the formula gives. Five hits of 28 damage at 43% of 76 fit only when that is cut to 32 first | K537, K549, K552, K573, K579 |
| Wild Magic: 8966 twice in one tick, 35 to 55 and 45 to 65, each with its 8967; Sonic Wave: 9010, 40 to 60; Dragon Breath: 3561 on the mage, nothing flies, lands after 1 tick | L262 to L625: 18, 6 and 10 casts |
| What a spell lights up on its target is in slot 128, and that of a second hit in 130, when nothing else lights up there in that tick; behind Combust (8170) 130 and 132, behind 5714 129 and 131 | V359, V673, V1824 and others: every cast of Wild Magic and Sonic Wave in L and V |
| The basic attack of Necromancy lands after 1 tick | N1879 to N1937, 20 of 20 |
| 8 of 93 casts used up their runes | L262 to L625 |

| NPCs | Where |
|---|---|
| A guard (32429) on its post looks around every 3 ticks, counted from the end of its last fight, and strikes a goblin in the 4 tiles beside it at once; it never leaves the post or sees one diagonally | 12 of 12 fights |
| Its blows come every 4 ticks and land 2 ticks later; 50 of 50 hit, for 3 to 256 | F143 to F285 and others |
| The goblin turns in the tick the blow lands, strikes 2 ticks after it and then every 4 ticks; that lands 1 tick later; 1 of 38 hit | same |
| Melee of NPCs is never diagonal | 48 of 48 blows |
| The guard turns away 1 tick after its enemy has died or stepped off | F162, F274 |
| Goblin: falls 5 ticks, is back 69 later; giant rat of Lumbridge 4 and 60; chicken 3. Always on the same tile, looking south | 14 of 14 |
| A player's share of the life points pays experience and, when it was the most, gives the loot; goblins killed by guards leave nothing | F287; 4 deaths |
| A retreating goblin: the line from the player's tile through its own, until the player is 8 from its spawn | F274 to F280 |
| The first attack comes 1 tick after the player is in reach (not always: see [below](#remaining-uncertainties)); in pursuit they run and cast in one tick, always 2 tiles (here 1 where the second would lose the target behind a wall, which was not seen) | T686, T726, F272, F277, F279 |
| The percentage of life points of the target is rounded down | F276 |
| Life point of NPCs every 100 ticks | both guards: F56, F156, F256 |
| A player's adrenaline drains from their own last attack on, though they were hit later; their life points come back 4 ticks after a wound | F285 to F309; F290 |

D is a tick of the capture of 13 December 2026: auto retaliate off, a goblin east of the bridge, the dark wizards south of Varrock, death. Replayed in `aggression.test.ts` and `deaths.test.ts`.

| Who does not fight back | Where |
|---|---|
| The goblin swings every 4 ticks and lands a tick later; a miss shows in the tick of the swing, with mark 482, spark 3466 and a flinch | D19 to D47; D23, D43 |
| A fight is over 16 ticks after the last swing: stance, target, varbits 1899 and 27003; the goblin has all its life again | D19 to D35, D47 to D63 |
| Life points come back in a fight too, 10 ticks apart | D20, D30, D140 |
| The goblin follows who runs off, stops 8 tiles from its place and waits there | D47 to D63 |
| Dark wizard 33007 lets a player stand 4 tiles away for two ticks, and casts in the tick after they came to 3; first the curse, then a spell every 4 ticks that lands 2 ticks later | D120 to D154 |
| One of twelve attacks, the others look on | same |
| 2 of 8 spells fail; nothing is seen of that but the cast | D132, D144 |
| How loud the player cries goes with the share of their life that the blow took: 118 + 137 x share, silent for little ones | 7 blows |
| The last blow: cry, death cry 3130, jingle 27656; the wizard turns away a tick later | D154, D155 |

Nothing else here was ever recorded: no ability of melee, ranged or Necromancy, no second player.

## Missing content definitions

- All abilities but those 19: the Defence and Constitution books, ancient spells, conjures, everything with another effect. Adaptive Strike with a two-handed weapon and Dragon Breath hit only the target, as the width of their cone is not known.
- Loot beyond the starter monster definitions, conditional quest/ring drops and rare-table routing; animations without a cache family or unambiguous weapon, and special attacks. The spells of wizards other than 33006 to 33008 (the necromancer 33009 strikes without one).
- Effects of weapons and armour sets, the part of tank armour that takes damage off (varbits 22841, 22842), poison, familiars, perks.
- Changing the own action bar by dragging. The server reads the first of the own bars (varps 739 to 750) whatever the weapon, while the client shows the second to fourth for a bow, a staff and Necromancy; fights between players.
- NPCs whose life points the wiki does not have can't be fought ("Nothing interesting happens."); the server has them for 6,512 ids.

## Remaining uncertainties

- **Rounding:** that of the second weapon, which nobody has recorded, and whether prayers come before or after the roll.
- **Where a spell hits:** Air Strike ends 50 above the ground at goblins and chickens (T930) and 128 at people and skeletons (K192, K435, K534, K610); nothing in the cache was found to tell them apart, so here always 50. It is the same for every spell (V): 78 lower at goblins, imps and chickens, 62 higher at some demons. So Wild Magic and Sonic Wave, here always at a person's height, end too high at goblins. Omnipower was never recorded and flies as Air Strike does.
- **Affinity with Necromancy:** what its attacks have against the other styles (60 here); that arrows and blades hit a necromancer at 50 is taken from magic.
- **How often monsters hit.** UNRESOLVED. Between NPCs their params alone, accuracy / armour, fit both measured rates: guard 134/120 is always (50 of 50), goblin 20/234 is 8% (1 of 38). The formula used against players, with a part for the level and the affinity, gives 89% and 12%; 50 of 50 would then happen 3 times in 1,000. Other formulas fit as well, and no recorded player case decides, so players keep the old formula.
- Part of NPCs' accuracy and armour that comes from their level; wiki levels, or the combat level where it has none. From how far archers and mages among them hit (7 here).
- The leash of 8 and the retreat are those of one goblin; here they hold for all. When an NPC strikes back at a player (here 3 ticks after the attack, as at a guard) was not seen.
- **Aggression.** UNRESOLVED, with the mildest choice that fits: whether others see further than 3 tiles; how often they look (here every tick); how big the place is in which 10 minutes make them tolerant; whether who fights somebody else is spared (here yes); how far a mage follows (casts were seen from 3 tiles, 7 here).
- **The first blow after a click.** UNRESOLVED: it comes 1 tick after the player is in reach at T686, T726, T927, F272, K191, K301, K434 and L260, and in the very tick at K453, K534, N1877 (the first ghost troll), N1909 and many times in V, mostly from one fight to the next, but V859 and V1335 came long after the last blow. No rule was found that fits all, so here it is always 1 tick, also where the recording has none.
- **Work and a blow.** UNRESOLVED: whether a blow ends work when auto retaliate is on (here it does, or who chops beside a monster would die without a swing), and how soon a monster that cannot reach a player gives up for good.
- The wizards' hit chance by the formula is 100%, but 2 of 8 spells failed. How long the curse lasts (here until levels come back by themselves) and whether it comes again (here once a fight).
- Whether the game refuses to log out in a fight; here one may, and NPCs forget them. What is seen of an arrow that misses a player (here nothing, as of a spell).
- The recorded goblin's bones, staff of air and 15 mind runes are possible in the wiki roll. Unknown wiki chances (including goblin tin stone spirits), unsupported conditional drops and rare-table routing remain refused; see P2 below.
- Guards that patrol (15650, 32428) stand still here, as their cache type does not wander; their routes are not known. Ducklings do not follow their duck.
- Walking ends the fight here, so nobody can walk while channelling Assault, which the game allows.
- Bloodlust from Basic Attack and Adaptive Strike follows the specification (8.6); the client says nothing about it. The windows do not show the stacks yet.
- Heavy crossbows: what their bolts add. How shares of experience round with several players.

## P2: default loot and monster movements (14 December 2026)

When content supplies neither `fighter.drops` nor `game.drop`, `combat/loot.ts` uses the dated definitions in `data/rs3/wiki/drops.json`: 195 NPC types, starting with cows, chickens, goblins, rats, spiders, swamp frogs, men, town guards, imps, skeletons, zombies, wolves, bears, dark wizards and hill giants. Explicit content retains priority, including an empty drop list. Only a winning player receives loot; guards' kills still leave nothing. These are members-world tables.

Each kill gives the unconditional drops, makes one main draw, and draws separately for charms, spirit gems and other extra tables. Beginner weapons use total level and saved `beginner-drop:<item>` counters; owning the other weapon doubles the chance. Existing saves have no historical counter: their first eligible kill is treated as their first beginner roll (UNRESOLVED). The level bands are guaranteed below 76, then 1/2 for 76–100, adding one to the denominator per 25 levels and capping it at the documented 101 through level 2600. UNRESOLVED: the template's final interval and its 25-level progression disagree by one band; the stated cap wins. The previously-dropped chance is 1/200 before the ownership multiplier.

Sources: RuneScape Wiki `dropsline` fetched 2026-12-14, with the page URL and revision on every definition; e.g. [Cow 37337257](https://runescape.wiki/w/Cow?oldid=37337257), [Chicken 37338189](https://runescape.wiki/w/Chicken?oldid=37338189), [Goblin 37326753](https://runescape.wiki/w/Goblin?oldid=37326753), [Goblin (Lumbridge) 37143270](https://runescape.wiki/w/Goblin_(Lumbridge)?oldid=37143270), and [BeginnerWeaponsDropLines 36720860](https://runescape.wiki/w/Template:BeginnerWeaponsDropLines?oldid=36720860). ValthyronRS3/952 supplies only N-row NPC/page leads. No older quantities or chances were imported. `node tools/fetch-wiki-drops.ts` refreshes the snapshot; `--offline` rebuilds from the retained scratch responses. The server never fetches the wiki.

Conditions and unknown chances stay in the data and are refused, without redistributing their probability. This includes quest/ring restrictions, rare-drop-table routing/luck, ambiguous expanded zombie herb variants, noted/discrete quantities, and unresolved item identities. Giant-rat meat is currently withheld because the wiki's Stronghold exception is not modelled. New dark wizard 33008 and necromancer 33009 receive only page-wide drops until their main variants are known. The main table probabilities of every mapped NPC sum to at most one.

Animation order is explicit content, NPC param 2816 (struct params 2914/2917), the named standing/walking family, then a human's uniquely identified worn weapon. `tools/build-monster-animations.ts` derives the data from cache pin 20261212; `--check` reproduces every row. ValthyronRS3/952 suggested the worn-model join, but supplies no animation numbers. Family and weapon inference is DERIVED, not retail verification. Explicit timings, sounds, spells and special blows are unchanged.

Two corrections to the plan's candidate inventory: duck 6113 has the exact `bird_duck_attack` (36765). Chicken bas 3206 has a weighted standing variant `chicken_update_ready_variation`; reading `standVariants[].seq` identifies the family for attack 3701, flinch 3816 and death 3806. The earlier critic flattened numeric arrays but missed these variant objects. Goblin and giant-rat families reproduce 6184/6183/6182 and 33928/33923/33929 respectively. The list that `tools/build-monster-animations.ts` makes covers all 197 kinds between Falador and Al Kharid; 80 have all three roles, while partial and missing roles are listed explicitly.

Checks: `drops.test.ts` checks every active probability table, feather boundaries, beginner bands and the recorded goblin outcome. `monsterLoot.test.ts` checks all identified item names and NPC identities against the cache, persisted beginner history and both explicit overrides. `monsterAnimations.test.ts` checks the known families, precedence, and actual attack/flinch/death packets for a cow. Existing recorded fight tests check timing and rewards. No browser animation review or new retail recording was performed; further animation choices remain DERIVED.
