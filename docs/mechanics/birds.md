# Birds that fly off

Crows on the ground and some seagulls are **locs of the map files**, not NPCs. They take off when someone comes near and are back later. Code: `packages/rs3-server/src/content/shyBirds.ts`, a line per kind. Tags: **[C]** a recording, with the line of its `.txt`; [cache]; **[I]** inferred; **[U]** not known.

| | crows | seagulls |
|---|---|---|
| locs [cache, names in index 67] | 89475, 89476, 89477 `TUT5_CROW_ON_GROUND`, `_B`, `_C` | 141359 `CRITTER_BIRD_SEAGULL_PROXIMITY` |
| where [cache] | Lumbridge's cemetery (24), Draynor Village and Manor (9 and 16), Ardougne (7), squares 5808, 14374, 14500, 18105, 18233 (40) | tutorial island (2), Port Sarim (8) |
| animation of flying off | 23470, 2580 ms, with the sounds of wings and a caw in it | 36186, 1800 ms, with its sounds |
| scared by | a player within **3** tiles, diagonals count as 1 [C] | a player within **2** [C] |
| taken off the map | **4** ticks after the animation [C, all 72] | **3** ticks after it [C, 4 of 4] |
| back | 500 ticks later [I]; more than 340, at most 560 [C] | 118 to 141 ticks later, each on its own [C, 3] |

## The rule [C]

- A bird flies on tick *t* if a player stood within reach **at the end of tick *t* - 1**. Where the player passed within that tick does not count, nor where they go in *t*. That is all there is to it: no chance, no memory. Each bird decides for itself; that a row goes at once is only because it is equally far.
- Running makes no difference: 34 times a crow was scared by someone who had just run there, 37 times by someone who stood there already, 2 times after a teleport. Nobody walked in the recordings; that walking is the same is [I].
- It need not be the player who records: whoever is near scares them, everyone sees it, and nothing of it is kept per player.
- NPCs do not scare them [C]: Xenia and the prisoner stand within 3 tiles of some for thousands of ticks (R03, R05).
- They come back although someone stands there, and fly again on the next tick (R09, lines 6267 and 6303). This is what one sees in a cemetery where people stand about for the quest: empty, and now and then a few crows for three seconds.
- The live server sends the animation once for **each** player within reach, so up to three times on one tick (line 7587). It looks the same; we send it once.
- They have no menu options [cache], so a click does nothing but walk. Nothing plays when they come back: `loc_add_change`, then the standing animation 23469.

### When they do not fly

| Recording | Where the player was | What happened |
|---|---|---|
| R01, ticks 74 to 91 | still, 3244,3195: **4** from the crows on 3191 | nothing for 18 ticks; one step to 3244,3193 and both are off (line 11718) |
| R09, ticks 75 to 79 | two people, 4 and 5 from the crows on 3192 (line 8380) | they stay, while those on 3195 fly from the same two people (line 8376) |
| R09, tick 640 | one 3 away, another 4 | flies, and the animation is sent once, not twice (line 22736) |

In all recordings: 6986 times a crow sat somewhere with everyone known at 4 tiles or more, and stayed; not once did one stay with a player at 3 or less. 13 flew with nobody known near, each time with the recording player 32 tiles away or more, where other players are not sent.

So "only in certain scenarios" is: they have to be there (gone for minutes after anyone passed), and one has to come within three tiles.

### How long they are gone

Crows that flew on the same tick come back on the same tick, rows in the order they left, so the time is fixed. R07 sees the cemetery for 340 ticks: of the 23 that were gone at the start 13 were not back at the end. R09: the two on 3195 were taken away on tick 79 and sat there again on tick 639. 500 ticks, five minutes, is the only round number of the game between these, with 400 [I].

## How to see other players in a transcript

RSProx writes only the recording player unless the setting `PLAYER_INFO_LOCAL_PLAYER_ONLY` is false. Give `DefaultSettingSetStore.Companion.load` a directory with a copy of `~/.rsprox/settings/*.txt` in which it is, and a copy of the `.bin`. The text then has names of strangers: keep it out of the repository and delete it.

## In our client

Every loc with an animation is drawn as an actor (`movingLocs.ts`); `animate_loc` makes it do something else once, with the sounds of that animation. Added locs are no exception. Two things were missing: a flight now begins when its animation is loaded, not in the middle; and a bird that is taken away does not stand on the ground again between the end of its flight and the moment the square is rebuilt without it.

## Not known, not done

- Whether crows are back after 400 or 500 ticks. A recording of six minutes in the cemetery with nobody near would tell.
- `CRITTER_BAT_LOC_PROXIMITY` (117748, `_DELETE` 117749; 34 on the map, fly off with 33480) and `CRITTER_BIRD_STANDARD_PROXIMITY` (134197, a raven, 33476; not on the map) are of the seagulls' family and were never recorded: they stay [U]. With the seagulls' numbers they are one line each.
- `CRITTER_BIRD_SEAGULL_IDLE` (141358), `CRITTER_BIRD_STANDARD_IDLE` (134195) and the older seagulls and pigeons have nothing in their names or the recordings that says they fly.
- Whether more than one player makes the live client play the sounds more than once.
