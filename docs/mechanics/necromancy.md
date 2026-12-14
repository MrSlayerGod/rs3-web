# Necromancy

Shared rules: [combat.md](combat.md). Rituals: [rituals.md](rituals.md).

## Implemented mechanics

- Death guard and skull lantern as a pair of weapons, with their own accuracy, damage (params 8879 and 8881) and skill.
- Its basic attack, which lands after 1 tick, Touch of Death (13) and Finger of Death (8). Necrosis: up to 12 stacks; up to 6 pay for 100 adrenaline each of Finger of Death.
- The automatic bar, the settings box, hit marks 477 and 478 (varbits 53252 and 53253), Protect from Necromancy and its six starter prayers.
- It is neither strong nor weak against other styles (60), which hit a necromancer at 50; all other armour spoils its aim.

### Talents (`src/talents.ts`, window in `content/skills/wellOfSouls.ts`)

- The tree, its prices and pictures are tables 231 to 233; what a tier or a talent asks for is nowhere but in the client's scripts 17482, 17490 and 15411, and is read from their instructions. 7 tiers, 21 talents, 21 points.
- XP from fights with the style counts towards a point once the quest "Necromancy!" is done: 80 for the first, then as enum 16977 has it, each from 0 (the wiki's "Talents"). Nobody is told of more than 21 points, and they can't be spent.
- `unlockTalent` checks the level, the souls (varbit 53627), one talent of the tier before, the one that it betters, the quests and the points. `hasTalent(player, row)` is what anything else asks.

## Mathematical test coverage

The specification's vectors for damage of two weapons. `combat.test.ts`: the mark, four stacks from Touch of Death, and 200 instead of 600 adrenaline for the next Finger of Death. `recorded.test.ts`: the damage of three levels. `recordedRepairs.test.ts`: when the basic attack lands and what lights up.

`talents.test.ts`: the demands of every tier against the wiki's, the first two points, all refusals, all 21 talents for 21 points, random clicks.

## Retail-verified behaviour

The first ritual and fights of 14 December 2026 (N in [combat.md](combat.md)): ability damage 102, 106 and 112 at levels 2, 3 and 5 with a death guard (N1869, N1912, N2174); 20 basic attacks, all landing after 1 tick, from the next tile as from 6 away (N1879, N1909), those that did not kill 92 to 115 (N1879 to N1937). Each lights up graphic 7853 on who does it (slot 1) and 7854 on the target (slot 2, after 30 of 20 ms, on the ground), as here; its turn by eighths is not sent.

The window of the well, its numbers, the message and popup of a point, and the first talent's unlocking: from the recording of the quest, whose own numbers (800 tenths, 20,000 next, varp 11089 from 1 to 65537) the tests use.

## The quest Necromancy!

`packages/rs3-server/src/content/quests/necromancy.ts` has the plan, the portals, who is talked to and the trolls; `necromancy/` the rest. Everything comes from one run in recording R13 (T838 to T2251); the words are ours.

| File | What it has |
|---|---|
| `stages.ts` | the quest's varp 10982: varbit 53549 (5 to 70), 53550 the step at the ritual site (1 to 12), 53551 that at the well (1 to 7), 53552 and 53553 a dead troll each, 53554 the window at the end was seen |
| `places.ts`, `shots.ts`, `words.ts` | who stands where, where the camera stands, what is said: `[who, text, mood, shot]` |
| `run.ts` | one visit to the copy of the City of Um: `enterUm`, `cast`, `point` (arrows), `tell`, `scene`; a look every tick takes arrows, panels and the site's windows away when the player is out of it, however that came |
| `arrival.ts`, `meeting.ts`, `ritual.ts`, `well.ts`, `tour.ts` | the parts, in this order |

No progress is kept outside the varp. `story` in `necromancy.ts` goes on from it whenever somebody steps through the portal. `lesson` and `wellLesson` say what comes next from the step, and are what a talk with Malignius starts again. Whether a task is done is read from the site itself.

| XP | When |
|---|---|
| 34 | making four candles, two Commune glyphs, and the repair |
| 100 | the makeshift communion |
| 2 times 40 | a ghost troll's death; also 40 of the 80 for the first talent point |
| 200 | the reward, with 25 ectoplasm: level 5 |

Ours, as the recording has one way through it and no other [I]:

- Leaving the copy or the game puts the player before the portal; "Enter" goes on at the same step. A scene that was broken off begins again.
- Materials are never more than what is missing, come out of the bank first, and wait until there is room. A ritual that is broken off takes the focus: Malignius has another.
- Falling to a troll costs nothing: one wakes at the well, and the troll that is dead stays so.
- The quest point comes with the rest at T2170; the live game gives it with the window at T2250. Whoever leaves during the tour sees the window as they come back.
- After the quest the portal leads to 1038,1760,1 in the city, and its portal back to Draynor. In the quest's copy that one is a way out.
- Closing the well without a look at a talent goes on all the same.
- Experience at the site comes once: of a ritual that is broken off and begun again only the steps that were not paid for yet, and of repairs the one that is asked for. Whatever happens, the quest ends at 414 XP.
- Malignius is heard from 10 tiles; the recording has one talk from 8 (T1423).
- The camera turns after three scenes (T1347, T1768, T1864), by the game's own script 179. Which way round its number goes is [I], from who stands where; its third number, how far off the camera is, is UNRESOLVED and left alone.
- The sword's blow is a mark with the life points one has, and takes none (T882). In the office whoever was hurt before gets 10% of all a tick (T888).

How it looks: the blue without clouds over the city is what the numbers of that place give ([lighting.md](../formats/lighting.md) §4.8; `fogSky.test.ts`), and the recording changes none of them there (`environment_override` with no fields at T1375). The ghosts' bodies are graphic 668, whose materials 1416 and 1424 are unlit and almost white; the exposure of so dark a place, 3.5 at most, makes them white. UNRESOLVED whether the live game shows both like that: one picture of it would tell.
- What Malignius and Ted say about it afterwards, and what the others say in between.

Not there: param 7560 of the trolls (a player never misses them), and what stops a fourth player but a message, as there are only three copies.

`test/necromancy.test.ts` plays it by packets: to the end; with the game left at every stage and step; with other clicks in between; with a death to the trolls; with a full backpack; with the ritual broken off until all is used up, for no more XP; with four players. The blow, the arrows and the camera, and the only window at the end have tests of their own.

## Missing content definitions

Conjures, Death Skulls, Blood Siphon, Soul Sap and residual souls, incantations and everything else of the skill that is not a fight. An NPC weak to it has no own number.

What the talents do: they can be unlocked, and only those with an ability of their own show in the ability book.

## Remaining uncertainties

- Its basic attack was seen from up to 6 tiles away, and always lands after 1 tick; from farther it is not known. Touch and Finger of Death were never recorded: that they land after 2 ticks is taken from magic.

Talents: UNRESOLVED are whether bonus XP counts (it does not here), whether XP from before the quest's end counts (it does not), the words of "Inspect" at the well (a line with the number of souls, in our words), the sound of later talents (the first one's) whether only members may have the later tiers (not checked), and how large a `<sprite=n>` in a text is drawn (the client leaves it out, so the icons of points and damage are missing in the window).
