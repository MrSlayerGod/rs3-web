# Places that depend on the player

Everybody is in one world, and each player sees it as far as they are. A building, a person or a tree that changes is one loc or NPC on the map, a **shell**, which shows one of
several others by a variable of who looks (its morph; `node tools/loc.ts <id>`, `node tools/npc.ts <id>`). So a quest that changes a place **sets the variable and nothing else**.

- **A shell may show nobody**: no config, or one without a name, an option or a model, such as NPC 23780. The server sends it all the same, as the live game does [C], and
  `world.shownNpc(player, npc)` is undefined for that player: no click, examine or item on it does anything, and nobody sees it.
- **The ground is one for all.** What blocks is the shell's own config and the flags of the map, never what a player sees of it. [C] Nothing in 15 recordings contradicts that;
  UNRESOLVED: nobody has been recorded walking inside a building of the fort. Under four of them (town hall, workshop, command centre, chapel) the map has no ground to click, only the building's own floor: a click
  there goes through to the tile where a building stands. A door or gate that is open for one player only must therefore bring them through (`content/fortForinthry.ts`).
- Compare the progress of a quest with `>=`: the live game leaves six of the 104 finished ones it was read from higher than the cache's "done".

Sources: [C] two recordings of 2026-12-14, world 56 (a member who has built all) and 81 (a new player), and the cache 20261212; [W] the wiki; [I] concluded.

## Fort Forinthry

A new player finds ruins and nobody inside the walls; the fetid zombies outside have no variable. (In the recording of the new player they are missing too: that was a world without
membership, where the live game leaves out everyone who is for members. [captures.md](formats/captures.md) §4.) UNRESOLVED: no recording shows a member who has built nothing.

### What is built

In the code: `Built` in `packages/rs3-server/src/content/fortForinthry.ts`. All are varbits; 0 is the ruin.

| Varbit | What | Values | South-west corner, shell |
|---|---|---|---|
| 52502 | workshop | tier 1 to 3 | 3276,3549: 125042 to 125051. The bank chest and the sawmill are there always |
| 52505 | town hall; from 1 also Copperpot and Zoe | tier 1 to 3 | 3294,3563: 125000 to 125032, four floors |
| 33400 | kitchen | tier 1 to 3 | 3312,3566: 125193 to 125200 |
| 52503 | chapel | tier 1 to 3; 4 to 9 dedicated to a god | 3322,3558: 124891 to 124899 |
| 52504 | command centre | tier 1 to 3 | 3311,3534: 124903 to 124909 |
| 52822 | guardhouse | tier 1 to 3 | 3292,3532: 125336 to 125353 |
| 53028 | ranger's workroom | tier 1 to 3 | 3287,3533: 125712 to 125729 |
| 54486 | botanist's bench; from 1 also Leaf and Granny Rowan | tier 1 to 3 | 127675 |
| 52991 | the grove's cabin; from 2 also Willow, the leprechaun and the fairy ring | tier 1 to 3 | 3346,3555: 125493 to 125550 |
| 52506 | main gate, an arch that is always open | 1 | 3300,3530: 124945, 124946 |
| 52507, 52520 | rear gate; its door | 1; 1 closed, 2 open | 3283,3576: 124947; 3285,3576: 124948 |
| 52508 to 52517, 52529 | the ten walls; all of them, with the ladders | 1 | 124951 to 124966 |
| 52996, 52993 | wall to the grove; side gate | 1 | 125566; 3334,3547: 125498 |
| 52518 | lodestone | 1 | 3297,3525: 124993. `content/lodestones.ts` |
| 52595 | store of building material | 1, 2 | 125047 |
| 52823 to 52825 | trophies of the guardhouse | 1 built, 2 better | 125339 to 125341 |
| 52521, 52522 | what is being built; how far | | the hotspots 125062 to 125114 and others have a varbit each: 1 a hotspot, 2 the best one |
| 52519 | the trees' season | 0, 1 autumn; 2 winter; 3 spring; 4 summer; 5 Easter; 6 Hallowe'en | 124996, 124998 |

### Who is there

| Who | Shell, where | There when |
|---|---|---|
| Bill | 29805, 3286,3557 | 56016 = 1 |
| Aster | 29807, 3302,3571 | 52592 is 40 to 60, or 65 |
| Overseer Siv | 29810, 3319,3540 | 52592 is 45 to 65 |
| Father Flint | 29812, 3323,3563 | 52592 is 50 to 65 |
| Copperpot, who keeps a bank; Zoe | 29814, 3303,3546; 29816, 3296,3558 | 52505 from 1 |
| Guard captain Sofía | 30079, 3290,3537 | 53035 is 10 to 100 |
| The Raptor | 30027, 3292,3544 | 51669 is 1 or 2 |
| Four guards at the gates, who never take a step | 30029, 3301,3527 and 3289,3574; 30030, 3307,3527 and 3284,3574 | 52854 = 1 |
| Two guards on the walls, seen from below too | 30116, 3273,3557,1; 30115, 3309,3577,1 | 53045 = 1 |
| Princess; Rodney | 23161, 3314,3569; 23159, 3315,3569 | 18828 = 1; 51668 = 2 |
| Leaf; Granny Rowan | 30526, 3296,3567; 26134, 3296,3568 | 54486 from 1 |
| Oak | 30070, 3324,3553, then 30071, 3351,3549 | 52997 is 10 to 50, then 60 to 80 |
| Willow; tool leprechaun | 30074, 3353,3546; 30076, 3357,3542 | 52991 from 2 |
| stray dogs | 20495, 3279,3520; 18809, 3319,3554 | 18851 = 1; 18866 from 1 |

### What can be done

| Thing | Before | After |
|---|---|---|
| Blueprints, 125059 | gives a tablet to Varrock [W]; here once, as how often is UNRESOLVED | from the first stage of New Foundations the window with the plans, with the lists and variables of the recording. **Building itself is missing**: the message says so when the window opens and at "Start blueprint", which takes nothing. Chosen at the start is the last of the plans that come next whose Construction level the player has, else the first that comes next: that gives the one recording, where UNRESOLVED is whether the live game goes by that or by what was chosen before. UNRESOLVED: the order of the hotspots, the ticks, the animations. One recording of a wall being built would answer it |
| Side gate, 125498 | no option | brings one through behind a black screen, one tick after it goes black [C west to east, I back] |
| Rear gate, 124948 | no option | one walks through, and it closes. How the live game does it is UNRESOLVED |

A plan's own item has its level (param 2645), points times ten (2697), units of work (8760), tier (8759) and what else it takes (2646).

## What a finished quest changes where

Read from what a member with 104 finished quests sees and a new player does not [C], except where it says [W]. It is what the two walked past: Lumbridge, Draynor, Varrock, Falador's edge, Edgeville and
the fort. Whatever a quest changes elsewhere is not in it. vb is a varbit, vp a player variable.

### At the fort

| Quest (config) | Progress | Brings |
|---|---|---|
| New Foundations (489), begins at 3217,3473 | vb 52592, 5 to 65 | Bill, the first workshop, Aster, Siv, Flint; then walls, gates and the rest can be built [W] |
| Murder on the Border (490) | vb 52689, to 195 | kitchen, Princess, Rodney. Can't be written yet: `node tools/quest.ts 490` says why |
| Unwelcome Guests (491) | vb 52844, to 120 | guardhouse, the Raptor (51669), the guards at the gates (52854) |
| after it, a talk with Oak | vb 52997, to 80 | the wall to the grove, the grove with Willow, the side gate |
| Dead and Buried (492) | vb 53035, to 100 | ranger's workroom, Sofía, the guards on the walls (53045) |
| Ancient Awakening (502) | vb 54562, to 50 | the botanist's bench, Leaf, Granny Rowan |
| Battle of Forinthry (507) | vb 54707, to 50 | a hatch (128571), a statue (128574 by vb 58376). Can't be written yet, as 490 |

### Elsewhere

| Place | Variable at the end | What changes |
|---|---|---|
| Lumbridge | vp 2324 = 5, The Restless Ghost | Father Aereck 33037 is 33038 |
| | vb 10790 = 1, 10791 = 2, the same | coffin 89481 is 89482, rocks 47714 are 142106. Before the quest the live game has 0 in 10791, ours 2 |
| | vb 13963 = 11, The Lost Tribe | Sigmund 2079 is gone |
| | vp 2551 = 6, Lost City | the swamp's door 2406 is 118020 |
| | vb 18021 = 250, The World Wakes | the well 54639 at 3161,3220 is a fountain, 87946 |
| | vb 13400 = 2, Garden of Tranquillity | statue 36751 is a plinth, 36754 |
| | vb 10826 = 60, The Blood Pact | Xenia 11476 is 9634 |
| Draynor | vb 11870 = 105, Stolen Hearts | jail guards 917, 448, 449 come |
| | vb 11884 = 14, the same | Ozan 15856 at 3094,3276 is gone |
| | vb 53549 = 70, Necromancy! | portal 127140 is 127141 |
| | vb 49600 to 49602 = 1 | three scarecrows are gone |
| Varrock | vb 12163 = 250, Defender of Varrock | Hartwin 13486 comes, 3203,3500,2 |
| | vb 15348 = 1 | Surok 5834 is 5835 |
| | vp 2175 = 6, Gertrude's Cat | Fluffs 7742 comes |
| | vb 17963 = 2 | Niles is Giles |
| | vb 46463 = 100, Archaeology 101 | Drew is Reiniger |
| | vb 22154, 22155 = 1 | Relomia is gone, the tables of the party are empty |
| | vb 54562 = 50, Ancient Awakening | headstone 132597 |
| | vb 9928 = 180, Fairy Tale III | bunk bed 24099 is 52694 |
| | vb 27209 = 40 | portal 16514 |
| | vb 13399, 13400, 13415 to 13423, Garden of Tranquillity | the palace garden is planted |
| | vb 16314 to 16334 | the cases of the museum are filled |
| Falador | vb 13399 = 2, Garden of Tranquillity | Saradomin's statue 9243 is a plinth, 9241 |
| | vb 10015 = 1, 10035 = 1 | Doric's and Boric's workshop |
| | vb 30233 = 1 | the Invention guild |
| Edgeville | vb 19970 = 1 | the cabbages at 3050,3503 are burnt |
| | vb 12163 = 250, Defender of Varrock | hole 39203, 3010,3498 |

Where no quest is named, which one it is is UNRESOLVED. Finished quests also leave: Cook's Assistant vb 12208 = 1, 12209 = 1; The Restless Ghost vb 10789 = 1, 10793 = 2, 10794 = 1; The Lost Tribe
vb 13965 = 3, 13968 = 3, 13972 = 4; Defender of Varrock vb 12161 = 1, 12162 = 3, 12168 = 2; Stolen Hearts vb 11872 = 1, 11880 to 11883 = 1. Ours sets none of them yet, and nobody has looked what they do.
