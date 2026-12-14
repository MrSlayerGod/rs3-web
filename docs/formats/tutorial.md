# The tutorial island ("tut6"), from Play to Lumbridge

Everything the live game (build 952) does between pressing Play in the character creation and the end of the adventure guide's
introduction in Lumbridge, read from one complete capture of a new character (1,150 ticks of 0.6 s). Written so that the tutorial can
be built without opening the capture.

- `[C]` = seen in the capture (the default). `[S]` = read from the cache's scripts or tables. `[G]` = a guess; check before relying on it.
- `T123` = tick 123 of the capture. Only distances between ticks matter; the player's own thinking time is in between.
- `@28` = the value of `tut6_main` (varbit 39917) at that moment. `->28` = it changes to 28 in this tick.
- **No game text is in this file.** Pages are named by their key in `.local/tutorial/tutorial.json` (`tut6_guide@0#1` = first page of the
  guide's conversation that begins at step 0). Without that file the island speaks in words of our own, kept in the same form in
  `packages/rs3-server/src/content/tutorial/ownTexts.ts`.

Make the json with `node tools/build-tutorial.ts [transcript]` (default `.local/tutorial/full-with-looks.txt`, made as in
[captures.md](captures.md) §6):

| section | contents |
|---|---|
| `steps` | every change of `tut6_main`, with the objectives it sets |
| `conversations` | dialogue pages in order: kind (`npc`, `player`, `object`, `message`, `choices`), speaker, head animation, text, options and the picked one, objects |
| `interfaceTexts`, `scriptTexts`, `mapTexts`, `messages` | other text the server sent, with the component or script it went to |
| `panels` | the guidance panels (2.7): database rows, ok button, from/until tick |
| `npcs` | NPCs of the island and the mine, with start tile, facing, walk box |
| `groundItems`, `locs` | items on the ground; locs that appear, change, animate |
| `ticks` | **the server's packets of every tick in the order sent**, as our `ServerPacket`s, with the step. Where the prose here is short, look up the tick there. |

## 1. Overview

| tut6_main | what starts this value | objectives in order | what the player does next |
|---|---|---|---|
| 0 | character confirmed | 3898 | talk to the guide 25273 |
| 4 | 2nd page of the guide continued | 3899 | guide's door |
| 8 | guide's door opens | 3900 | talk to survival 25274 |
| 10 | page continued: skills window given | 3901 | |
| 12 | page continued: net given | | |
| 11 | last page continued: backpack given | 4622 | net to the tool belt |
| 12 | net on the tool belt | 3906 | fishing spot |
| 14 | shrimp caught | 3907 | talk to survival |
| 16 | hatchet page continued | 3902 | hatchet to the belt, cut the tree |
| 18 | logs cut | 3903 | talk to survival |
| 20 | tinderbox page continued | 3904 | tinderbox to the belt, light the logs |
| 22 | fire made | 3909 | (pages) |
| 26 | page continued | 3905, 3909 | shrimp on the fire |
| 28 | shrimp cooked | 3910 | (pages) |
| 30 | page continued | 3911 | gate |
| 32 | gate opens | 3912 | talk to the chef 25275 |
| 34 | flour and water given | 3913, 3917; dough made: 3918 | flour on water, dough on the range |
| 36 | bread baked, cooking level 2 | 3919 | talk to the chef |
| 38 | 2nd page continued | 3920 | chef's back door |
| 40 | door opens | 3921 | talk to the quest guide 25276 |
| 42 | page continued: quest window given | 3922 | panels |
| 43 | panels done | 4521 | open the quest journal |
| 44 | journal opens | 3923 | close it, talk to the quest guide |
| 46 | page continued | 3924 | cave entrance |
| 48 | entrance used | 3925 | talk to the mining tutor 25277 |
| 50 | pickaxe page continued | 3926; 2 tin: 3927; 2 copper: 3928 | pickaxe to the belt, mine tin, mine copper |
| 52 | talking to the tutor with both ores | 3929 | (pages) |
| 54 | page continued | 3930 | furnace |
| 56 | second bar smelted | 3931 | (pages, start by themselves) |
| 58 | hammer page continued | 3932 | hammer to the belt, anvil |
| 62 | dagger made, page continued | 3933, 3934, 3932, 3934 | wield the dagger, gate |
| 64 | gate opens | 3935 | talk to the combat tutor 25278 |
| 66 | page continued: worn window given | 3937 | kill a giant rat |
| 68 | rat dead | 3938 | talk to the combat tutor |
| 69 | bow and arrows given | 4522; bow: 4523; arrows: 4522, 4524 | wield both, kill a second rat, talk |
| 70 | page continued | 3939 | ladder up |
| 72 | ladder used | 3940 | talk to the finance tutor 25279 |
| 74 | last page continued | 3941 | bank |
| 76 | bank closed | 3942 | finance door |
| 78 | door opens | 3943 | talk to the prayer tutor 25280 |
| 80, 82 | page continued: prayer window given | 3944, 3945 | panels |
| 83 | panels done | 4525 | (page) |
| 85 | page continued | 4526 | altar |
| 86, 88 | prayed | 3946 | (pages, start by themselves) |
| 90 | page continued | 3945, 3946 | prayer door |
| 92 | door opens | 3947 | talk to the magic tutor 25281 (ironman tutor 31407 is optional) |
| 94, 95 | 2nd page continued: ability book given | 3948, 3949 | (pages) |
| 96 | staff and runes given | 4527; staff worn: 4528; spell set: 4529 | wield, set the spell, kill a chicken |
| 97 | chicken dead | 4530 | (pages), dragon cutscene, talk to the magic tutor |
| 98 | last page continued | 3950 | home teleport |

Two values in one row are sent in the same tick, also two or more objectives without a reason in between. 12 before 11 is right.
Objectives are achievement ids; the tracker window (interface 1854) takes their text from the cache.

After 98 the game goes on with `tut7_main` (varbit 49044) = 100 and the adventure guide (varbit 14906, values 0..6).

## 2. How it works in general

### 2.1 Where it takes place

Live, the island is a private copy ("instance"). Every zone keeps its rotation, so all coordinates here are the normal ones of the
cache: x 3744..3871, y 4192..4319 for the island; x 3648..3711, y 4288..4351 for the mine. The rest of the live 104x104
scene is filled with copies of the sea zone at (3616,4192). Live coordinates are island + (8672, -1632) and mine + (11840, -1344);
transcripts print the normal ones, except inside variables, camera packets and NPC `del` lines. A server without instances can use the real squares.

### 2.2 One step change

Within a tick the packets come in this order: variables and sounds, trail off, player and NPC updates, locs, items, interfaces and scripts, stats, hint arrow, new trail.
For a step change:

1. varp 7825 `tut6` (varbit 39917 = its bits 0..6).
2. Trail off (model -1).
3. The objective (2.3).
4. What the step gives or opens.
5. Hint arrow: next target, or `reset`; with a target also the new trail.

### 2.3 Objectives

| packet | meaning |
|---|---|
| varp 7124 `cheevo_path_guidance_id` | the current objective (id of an objective struct) |
| varp 6901 `cheevo_tracker_var_3` | varbit 44834 = 3 (system: guidance) and 44835 = id. Sent twice: 0, then the new value, so the tracker redraws |
| varbit 5161 (varp 8276) | number of finished achievements, +1 |
| varps 6899, 6900 | the last four finished ones, newest first (varbits 35407..35410, value = id + 1) |
| varp 8731 | redraw counter of the path book, also raised by every step of an objective that counts |
| varbits 44768, 44769, 44770 | how many tin ore, copper ore and bronze bars the player has made, for "(1/2)" in the tracker. The capture only has the two ores; we count the bars in the same way |

### 2.4 Hint arrow and trail

- Arrow slot 3, always on a tile (also when the target is an NPC), height 60, model parameter 92026. `reset` removes it.
- Trail slot 3, model 49207: the walking path from the player to the target, sent again in each tick the player moves.
- With the arrow go three client variables for the world map: varc 629 tile, 2549 label (in `mapTexts`), 630 style 280. With the reset: null, "", -1; at the same
  time the backpack highlights (varcs 1957..1960) go to -1.
- The adventure guide in Lumbridge uses slot 1 with varcs 625, 2547, 626. Slot 2 has 627, 2548, 628.
- Every change of the arrow, in order (`-` = reset; the trail follows it):

  | ticks | arrow |
  |---|---|
  | guide | T127 3798,4259; T152 -; T155 3801,4259; T161 3807,4250 |
  | survival | T184 -; T189 3808,4242; T208 -; T210 3807,4250; T227 -; T229 3803,4250; T244 -; T246 3807,4250; T255 -; T282 3807,4250; T285 -; T288 3793,4244; T298 3779,4236 |
  | chef | T329 -; T339 3782,4236; T348 3779,4236; T363 -; T365 3777,4242; T372 3790,4274 |
  | quests | T400 -; T414 3790,4274; T428 -; T430 3792,4271; T435 - |
  | mine | T441 3664,4314; T468 3655,4316; T483 3657,4317 (rockertunity); T504 -; T506 3654,4313; T536 3654,4310 (rockertunity); T550 -; T553 3664,4314; T569 3664,4311; T586 -; T589 3664,4314; T596 3662,4310; T626 3662,4313 (dagger hot); T651 3678,4310; T661 3679,4314 |
  | combat | T674 3685,4324; T700 -; T706 3679,4314; T719 -; T725 3685,4324; T738 -; T740 3685,4324; T744 -; T746 3698,4315; T757 -; T759 3826,4273 |
  | finance, prayer | T784 3825,4274; T792 3833,4276; T803 3827,4259; T824 -; T834 3825,4258; T844 3826,4254; T847 -; T849 3826,4254; T855 3845,4241 |
  | magic | T909 -; T910 3845,4241; T916 -; T924 3845,4246; T932 -; T934 3845,4246; T936 -; T939 3845,4241; T942 -; T971 3845,4241; T1000 - |

### 2.5 Dialogue

All pages open in **1477:796**. A new page replaces the old one; after the last page the interface is closed.

| kind | interface | filled by the server | continue |
|---|---|---|---|
| NPC speaks | 1184 | :4 title, :10 text, :8 NPC head + animation, :11 shown | resume 1184:15, sub -1 |
| player speaks | 1191 | the same components with the player's own head | resume 1191:15 |
| object | 1189 | :3 text. One object: :7 object (zoom 400), :4 shown, :10 hidden. Two: :12 and :14 objects, :4 hidden, :10 shown. :8 hidden, :16 shown | resume 1189:20 |
| message | 1186 | :3 text, :4 button | resume 1186:8 |
| choices | 1188 | script 5589 [title, count, option 1..5] ("" for the missing ones) | resume 1188:8, :13, :18, :23, :28 for option 1..5 |

- The client answers with "resume pause button" on the component above. Script 8178 [] follows each opened page.
- Varp 101 `pagepos` is 0 while a page is open, 1 when closed.
- The next page comes in the same tick as the resume, sometimes one later. The step changes on the **resume** named in the overview, not when a page opens.
- NPC and player turn to each other when the conversation starts. Texts hold their own `<br>` and `<p=...>` tags: send them unchanged. `{name}` in the json stands for the player's name.
- First dialogue ever: with the first page varbit 45889 becomes 1 and varcs 1947 = 1184:15, 1948 = -1, 1949 = 1191:15, 1950 = -1 highlight the
  continue button. On the first resume the varbit becomes 2 and the four varcs go to -1.

### 2.6 Windows: open, available, flashing

A window the player does not have yet stays closed. To give one: open its interface, set its click events, script **8862 [window, 1]** (takes away the
"unavailable" cover; 0 puts it back), script **8310 [window]** (brings the window to the front and flashes it).

| window | in 1477 | interface | click events |
|---|---|---|---|
| 0 skills | :302 | 1466 | 1466:7 0..29 OP1-4 |
| 2 backpack | :105 | 1473 | 1473:5 sub -1 DRAGTARGET; 1473:5 0..27 OP1,2,3,7,8,10, all targets, DRAGROOT, DRAGTARGET; 1473:21 0..17 |
| 3 worn equipment | :116 | 1464 | 1464:15 0..18, 1464:20 |
| 4 prayer | :138 | 1458 | 1458:41 0..45 OP1, DRAGROOT |
| 5 abilities | :171 | 1617, with 1461 magic in :6, 1460 melee in :4, 1452 ranged in :5, 1219 necromancy in :7, 1883 defence in :8 | per book, see json (T438) |
| 9, 10, 11 | :411, :313, :547 | 590 emotes, 1416 music, 1417 notes | |
| 15 and 16, 27 | :580, :525 | 1427 friends chat, 1519 group | |
| 28 and 29, 30 | :345, :367 | 1588 telemetry, 1732 graph | |
| 31 quests | :378 | 190 | 190:7 0..375 OP1-3 |
| 32 objective tracker | :389 | 1854 | 1854:8, :14, :9 |
| 47, 48, 49 | :591, :558, :569 | 1623 plugin, 1503 combat mode, 1656 account summary | |
| 1004 minimap | :97 | 1465, with 1319 in 1465:7; compass 1919 in 1477:98 | |

All calls of 8310 between creation and Lumbridge: window 0 at T173; 32 at T175, T414, T419, T424, T438, T759, T847, T924; 31 at T400, T405; 4 at T824, T825, T829, T834, T839; 5 at T909, T910, T921;
2 at T184, T210, T215, T238, T246, T258, T263, T273, T333, T339, T344, T348, T355, T721, T723, T759, T764, T769, T784, T918; 1002, 1003, 1004 with each minimap (T298 only 1004). So when an item in the backpack is needed, the
backpack is brought up, and again 5 ticks later. The bow's comes a tick after its page closed.

8862 for window 5 goes for the books 33..36 and 6, 7, 8, 39, 40, 42..44 too [S]. Varp 9778 `tut_gui_lastwindow` = last window shown + 1.

Open windows, step by step:

| from | change |
|---|---|
| @0 | only the tracker 1854 and the control hints 579 (1477:43) |
| @10 | + skills |
| @11 | + backpack |
| @32 | - 579; minimap sent again (1465, 1319, script 21739 [0], 1919, 8310 [1004]) |
| @42 | + quests |
| @48 | on arrival in the mine: + worn, prayer, abilities |
| @50 | - worn, prayer, abilities |
| @66 | + worn |
| @72 | on arrival above: + prayer, abilities |
| @74 | - prayer, abilities |
| @80 | + prayer |
| @95 | + abilities |
| @97 | cutscene: all closed; afterwards **everything** open, also 1503, 1427, 590, 1416, 1417, 1519, 1588, 1732, 1623, 1656 |
| @98 | - telemetry |

The **client** shows or hides ribbon, minimap, world map button and home teleport button from `tut6_main` by itself [S]: script 15783 (with 15780 and 21805) changes the ribbon
at 10, 11, 42, 66, 80 and 94 (database table 124, rows 3921..3927), shows the minimap above 30, the world map button from 42 and the home teleport button from 98.
It works when varp 9774 `tut_gui_allowtransmit` = 1 and varbit 49045 `tut_is` = 6. The server only runs script 15782 [] (which calls it) at T1, T2, T3 and T128;
later calls come from the client's own scripts. The same script hides the **chat window** (1477:420) for as long as that lasts, so on the island nobody can
read or type chat, though the chat's interfaces are open from login on; script 15784 at T1030, the arrival in Lumbridge, shows it [S]. With `tut7_main` = 100 and varbit 60098 = 1 the tutorial is over for the client (script 15532).

### 2.7 Guidance panels (interface 955)

A box next to a component or a thing in the world that explains one thing. Its **text is in the cache**: database table 71 has the panels (column 0 title, 2..4 page lists),
table 72 the pages (column 3 text, 6 component, 7 child, 10 = 1 "an action ends it" or 2 "ok button", 23 highlighted component and child, 24 spotlight).

To open one:

1. varps 8745 = panel row, 8746 = page row, 8747 = page index. If it hangs on a loc: 8749 = loc id, 8751 = its tile (8748 object, 8750 NPC). 8752 / 8753 = component / child when not the cache's.
2. Close 955 if open. Hide 955:20 (cross) and 955:7 (lock layer); show or hide 955:17 (ok).
3. Open 955 in **1477:847**; for a loc with "open sub on active loc", for an NPC with "open sub on active npc".
4. Events 955:1 0..pages OP1. Varcs 7047 = 0, 7048 = -1 (new layout).
5. Sound 41756, volume 180, twice.

The player answers with button 1 on 955:17 (sound 36961) or by doing what the text asks. Next page: step 1 to 5 again. To close: the varps -1 (8747 and 8753: 0), close 955,
open it again empty with :20 and :7 hidden.

A **highlight** is a pair of varcs (component, child): 1949/1950 for panels, 1957/1958 and 1959/1960 for backpack slots (1473:4, slot; only where section 5 says so). A **spotlight** (the rest of the screen dark):
open 673 in 1477:845, varcs 3844 = 0, 3845 = 100, 3846 = 50, script 9289 [component, child]; close 673 to end it.

| step | panel: pages | at | ends with |
|---|---|---|---|
| 32 | 2522: 2523 | minimap 1465:0 | ok, or the first page after the flour at @34 |
| 42 | 5627: 5628, 5629 | quest window | ok, ok |
| 54 | 2199: 2200 | start button 37:137 | pressing it |
| 58 | 2206: 2207, 2208, 2209, 2210 | 37:67, 37:15, 37:87, 37:135 (spotlights) | put bars in, choose bar, choose dagger, start |
| 74 | 5615: 5616 | bank booth | opening the bank |
| 82 | 5623: 5624, 5625 | prayer window | ok, ok |
| 98 | 5617: 5618, 5619, 5620 | 1465:34, -, 1092:17 | home teleport clicked, ok, Lumbridge clicked |
| Lumbridge | 21488: 21489; 21493: 21494; 21495: 21496; 21497: 21498; 21499: 21500 | adventure guide | section 6 |
| later | 21555: 21556; 5429: 5430 | skills window, skill guide | first opening of these windows after the tutorial |

### 2.8 Doors and travelling

**Doors** (option 1): the player walks next to it. When it opens: sounds 3937 (volume 255) and 3930 (delay 50); the closed loc becomes 83 (invisible wall) on its own tile and the
open door appears on the neighbouring tile; the player is walked through; the step changes; two ticks later both locs are put back.

**Fade:** open 89 in 1477:46, script 14150 [2], varc 3695 = 0 (colour), varc 3694 = speed: -3 (slow) or -7 (fast) to black, 3 or 7 back.

**Cave entrance and ladder:** T+0 step, fade -3 (ladder -7), arrow reset. T+3 (ladder T+2) teleport; tracker with 8862 [32, 1], 8310 [32], [1002], [1003]; minimap again; all windows of the step opened again
with 8862 [w, 1]; varc 3694 back. Three (ladder two) ticks later: script 815 [], varc 3694 = 0, close 89, 14150 [2], minimap state 0. The new arrow comes with that (T441), after the ladder already with the teleport (T759).

In the mine 1563 is open in 1477:45 with scripts 14150 [1] and 2852 [0, 9166] (blurred dark border); closed on leaving.

### 2.9 Tool belt, items, levels

- Net, hatchet, tinderbox, pickaxe and hammer go to the tool belt with **option 7** on their backpack slot (1473:5). Server: varp 1102, varbit 2982 net, 2985 hatchet, 2986 tinderbox, 2983 pickaxe, 2984 hammer = 1;
  item removed; game message; sound 9179; script 948 [message, 1473:4, slot, 0]; highlight off, if it had one.
- A given item: backpack slot, then an object page. Flour with water, bow with arrows, staff with runes also play sound 9704 (volume 150).
- Level up: stat packet; two ticks later at most a jingle (cooking 70073, defence 70077, volume 160; enum 1479 has one per skill); game message; graphics 2457 in slots 0, 1, 2 (delay 0, 10, 30; height 230, 270, 300; rotation 0, 3, 6);
  1216 in 1477:859 with varc 5188 = 16777216 + skill number in the level-up list (cooking 16, defence 5): the level, here 2, is in bits 23 to 31 (varbit 31169), the skill in bits 0 to 5 (31168); varbits 3261, 3282 and 20182 (total level, combat level, flash).

## 3. The world

### 3.1 NPCs

| id | where | facing | notes |
|---|---|---|---|
| 25273 tut6_guide | 3798,4259 | south | animation 21985 (wave) every 8 ticks until the player talks |
| 25274 tut6_survival | 3807,4250 | south-west | |
| 25285 tut6_fish | 3808,4242 | | fishing spot, option 1 |
| 25275 tut6_chef | 3779,4236 | east | |
| 25276 tut6_quest | 3790,4274 | south | |
| 25277 tut6_mining | 3664,4314 | north | |
| 25278 tut6_combat | 3679,4314 | south-west | |
| 25282 tut6_giantrat | 10 of them, x 3682..3689, y 4320..4329 | | level 3, 250 life points |
| 25279 tut6_finance | 3826,4273 | east | |
| 25284 tut6_banker_female | 3825,4276 | south | |
| 25280 tut6_prayer | 3827,4259 | south | |
| 31407 group_ironman_tutor_tutorial | 3833,4236 | north-west | optional |
| 25281 tut6_magic | 3845,4241 | south | |
| 25283 tut6_chicken | 9 of them, x 3843..3847, y 4245..4249 | | level 1, 50 life points; 5 to 6 ticks after a death a new one with sound 5525 (range 6, volume 160) and graphic 86 |
| 33010 elvarg_cutscene | 3845,4239 | west | only in the cutscene |
| 32952..32964 | see json | | rabbits, cows, chickens, without options |

A dying NPC gets `disabled_ops` 255 (no options while it dies). NPCs that should show no name get an empty `name_change`.

### 3.2 Doors and gates

| loc | closed at, rotation | open loc at, rotation | step |
|---|---|---|---|
| 110897 guide's door | 3802,4259, 0 | 110901 at 3801,4259, 1 | 4 -> 8 |
| 110907, 110908 survival gate | 3793,4244 and 3793,4243, 2 | 110909 at 3794,4244, 1; 110910 at 3795,4244, 1 | 30 -> 32; extra sound 11642 |
| 110898 chef's back door | 3776,4242, 2 | 110901 at 3777,4242, 3 | 38 -> 40 |
| 110911, 110912 mine gate | 3668,4313 and 3668,4312, 2 | 110913 at 3669,4312, 3; 110914 at 3669,4313, 1 | 62 -> 64; sounds 4272, 2901, 3930 |
| 110899 finance door | 3834,4276, 0 | 110901 at 3833,4276, 1 | 76 -> 78 |
| 110900 prayer door | 3826,4253, 1 | 110901 at 3826,4254, 2 | 90 -> 92 |

All are wall shape 0.

### 3.3 Other locs

| loc | tile | use |
|---|---|---|
| 110929 tree | 3803,4250, rotation 1, shape 10 | becomes stump 110937; its canopy 84032 at (3802,4249, plane 1) is deleted; both back after about 9 ticks |
| 110942 fire | 3806,4250, rotation 1, shape 10 | burns about 120 ticks |
| 110944 range | 3782,4236 | dough |
| 110945 cave entrance | 3792,4271 | to (3672,4327) |
| 110948 ladder | 3698,4314 | to (3815,4267) |
| 141391, 141390 tin | 3655,4316; 3657,4317 | |
| 141392, 141394 copper | 3654,4313; 3654,4310 | |
| 110954 furnace, 141395 forge, 141396 anvil | 3663,4310; 3662,4310; 3662,4313 | |
| 110956 bank booth | 3825,4274, rotation 2, shape 10 | option 2 = bank |
| 110959 altar | 3825,4258 | option 1 = pray |
| 141359 seagulls | 3836,4264 (rotation 2, shape 10); 3836,4265 (rotation 3, shape 11) | animation 36186, deleted 3 ticks later, back after 118 to 141: they fly off when somebody comes within 2 tiles ([birds.md](../mechanics/birds.md)) |

## 4. Character creation

### 4.1 Login of a new character (T0)

Besides what every login gets:

- The complete window set is opened and most of it closed again. Open in the end: 1461, 1884, 1885, 1887, 1886 (magic books in 1477:171, :182, :193, :204, :215), 1220 in :237, 1221 in :248, 1466, 1473, 1464, 1458,
  190. Script 8862 [w, 0] for windows 6, 7, 42, 8, 39, 40, 48, 49, 9, 10, 11, 12, 15, 16, 17, 1008, 27, 45, 28, 29, 30, 32, 41, 47; [5, 1]; script 8310 [32].
- Camera forced to pitch 200, yaw 1000. Music 15978, then 33928 (volume 140; the island's track).
- **1420 `acc_create` in 1477:861.** The player stands at **(3797,4254)**. The arrow on the guide and its trail are already there.
- All skills level 1; constitution 10 (1,154 xp).
- Variables, compared with the same character after the tutorial:

| variable | new | finished | meaning |
|---|---|---|---|
| varbit 39917 tut6_main | 0 | 98 | |
| varbits 49044 tut7_main, 60098 tut_teleported | 0, 0 | 100, 1 | |
| varbit 49045 tut_is | 6 | 6 | which tutorial |
| varp 9774 tut_gui_allowtransmit | 1 | -1 | the client follows the tutorial's ribbon |
| varp 9773 tut_gui_ribbon | -1 | -1 | |
| varps 1295, 1297, varbit 20945 | 0, 0, 0 | 1000, 1, 1 | old tutorial done, quest points, tutorial done |
| varps 7123, 7124, 8729, 8731 | 1, 3898, 1, 3 | 0, 0, 0, 0 | guidance path (7125 = 1 and 7126 = 2 stay) |
| varp 6901 | 1995779 | 0 | the tracker shows objective 3898 |
| varps 3711, 4334, 12431 | 1268908010, -276762650, 411 | 64, 16777222, 0 | locked tabs of the big windows, see below |
| varps 8745, 8746, 8748..8752 | -1 | -1 | no guidance panel |
| varbit 14906 | 0 | 6 | adventure guide introduction |
| varbit 19949 (varp 8176) | 4 | 0 | camera mode of the creation screen |
| varbits 993, 51938, 51939, 51940 | 1, 0, 0, 0 | 0, 1, 1, 1 | creation in progress; initialised; looks done; name done |
| varbits 25406, 49039 (varp 4819) | 6, 6 | 0, 0 | game mode: clicked, chosen (6 = nothing) |
| varp 3812 | 2 | 0 | |
| varbits 27169, 27170, 60441, 60446 | 0 | 1, 2, 1, 1 | classic interface layout; set when creation ends |
| varbit 33087 newplayer_experience | 0 | 2 | answer to the question of 4.5 |
| varp 1102 | 0 | 507904 | tool belt |
| varps 8732..8736 | 0 | section 6 | path tasks that the tutorial counts as done |

What some of these are called in the cache [C]: 8729 `cheevo_path_book_id`, 8731 `cheevo_path_refresh`, 8732..8736 `cheevo_path_intro*` (counters),
13846 `combatv2_auto_revolution_enabled`, 12351 `league_current_locality`. Most bits of the locks are varbits `toplevel_v2_parent_lock*`: 3711 bits 1, 3, 5 to 16, 21, 23, 24, 25, 27, 30;
4334 bits 1, 2, 5 to 11, 13, 14, 15, 23 to 27, 29, 30, 31; 12431 bits 0, 1, 3, 4, 7, 8. What stays set after the tutorial is bit 6 of 3711 and bits 1, 2 and 24 of 4334 [C].

A finished character gets no 1420 but the complete window set of 2.6, plus 1110 in 1477:514, 1678 in :356, 1661 in :292, 1670 in :77 and 1319 in 1465:7; 1477:627 is hidden; 8862 [w, 1].
This is also the state after arriving in Lumbridge.

### 4.2 Opening the screen (T1 to T10)

- T1: varbits 993 = 1, 19940 = 2; varc 1971 (zoom) = 1500; script 15782 [].
- T2, and the same again at T3:
  - varbit 51938 = 1; varbits 994, 995 (outfit, colour preset); varp 4919 = 585 and the costume containers 585 and up (preset outfits; the lists work without them [G]).
  - The player's look; live adds an invisible necklace (19713) while the screen is open.
  - Script 15557 with three suggested names. Varcs 6689, 6882 = false; 1413 `has_displayname` = false.
  - Varcs with the current look: 1008 head 0, 1009 jaw 10, 1010 torso 18, 1011 arms 26, 1012 hands 34, 1013 legs 36, 1014 feet 42, 1015 hair colour 0, 1016 torso 0, 1017 legs 0, 1018 feet 199, 1019 skin 0, 6881 second hair colour 0.
  - 798 (game mode) in 1420:182, 786 (name entry) in 1420:143. Script 7936 [2] (lays out the screen, hides the name entry, stops game input).
  - Events, all OP1: 1420:98 0..33 (styles), 1420:126 0..46 (colours), 1420:50 and :51 sub -1, 1420:198 0..1000, 1420:190 0, 798:6 and :7 0, 786:21, :22, :23, :6, :7 0.
  - Script 7901 [0] (male), script 7868 [head, torso, legs, feet, jaw, 0, 0, 0, 0, 199] (marks the chosen entries), script 15782 [].
- T6, T7: script 179 [1091, 518, 1500] (camera distance); camera reset.

The visible character is the real player in the world, seen with the normal camera.

### 4.3 Looks

The client draws the lists and remembers the tab itself (varc 3482: 0 appearance, 1 hair, 2 torso, 3 legs, 4 feet, 5 beard). The server hears:

| click (button 1) | server does |
|---|---|
| tabs 1420:87 hair, :71 beard, :83 torso, :79 legs, :75 feet | varbit 996 = 1, 2, 3, 6, 7 |
| tab 1420:91 appearance; 1420:105 female, :111 male | not captured; :91 surely 0 [G]; for the body script 7901 [1 or 0], default kits of that body, new look [G] |
| 1420:98 sub n: style n of the open tab | player's new look, and the varc of the slot (1008, 1009, 1010, 1013, 1014) |
| 1420:126 sub 2*i: colour i | player's new look, and the varc 1015..1019 |
| 1420:118 | nothing; the client opens the colour list |

Lists (enum male / female): hair 3304 / 3302 (value is a struct: parameter 788 = kit, 792 = name), beard 3307, torso 3287 / 3299, legs 3289 / 3301, feet 3290 / 3293. A torso may bring its own arms and hands
(struct parameters 1182, 1183, 1184; script 2793) [S]. Colours go through two enums, order then palette: torso and legs 7721 -> 3282, feet 7722 -> 3297, hair and beard 7723 -> 2345, skin 7724 -> 748.
The palette value is what goes into the varc and the look. This rule gives the captured result for every pick of the capture.

### 4.4 Game mode and name

- 1420:58 opens the game mode choice (798): :22 ironman -> varbit 25406 = 1, :32 group ironman -> 3, :12 standard -> 0. :6 confirm -> varbit 49039 = the clicked one. :7 back.
- Play is 1420:50 (small screens :51). **Without a name**: varbit 51939 = 1; scripts 1300 [] (lock buttons), 15551 [] (show the name entry); varc 1412 = false; 1302 [] (unlock); 1246 [1, 0, message, ""].
- Name check. The text field lives in the client. On its button the server sets varbit 1001 = 1 and runs script 3945 [true], which makes the client send the name ("resume string dialog") one tick later.
  One tick after that or more: varbit 1001 = 0, scripts 15551, 1302, **1246 [1, ok 0/1, message, name]**. The messages are in `scriptTexts`.
- Ours: Play pressed while a name is being checked counts when the check is over and the name is good. Pressed before the check began, it counts for the check that the
  screen asks for within 4 ticks; later ones do not start the game by themselves. The first press never counts: it only shows the field.

### 4.5 Entering the world (T115 to T128)

- T115, Play with a good name: varbit 1001 = 1; scripts 1300 [], 3945 [true]. T116: the client sends the name.
- T120, character made: varbits 1001, 993, 260 = 0, 51940 = 1; varp 4919 = 94; default settings (varbits 56611, 30492, 27169, 60446, 60441, 30161, 34458, 19929, 19009, 47982, 17864 = 1, 27170 = 2, 21684 = 0);
  look without the necklace; varc 1413 = true; script 1385; minimap again (1465, 1319, 21739 [0], 1919); scripts 8259 [1], 21558, 21556; **1775 in 1420:181, shown** (asks how well the player knows the game). T121: script 20505 (chat layout).
- 1775 has three answers: :64 new player, :73 returning player, :82 played recently. Captured: **1775:73** -> varbit 33087 = 2. The others [G]: 1 and 3.
- T127, the click. In this order:
  - varps 1295 = 1000, 1297 = 1; varbits 19964 = 1, 19949 = 0 (normal camera).
  - Scripts 4008 [false, 0] (HUD visible), 9297 [], 8740 [11] (window layout), 8143 [].
  - 1617 with its five books in 1477:171, 8862 [5, 1]; 8862 [w, 0] as in 4.1; tracker 1854 with 8862 [32, 1]; 8310 [32], [1002], [1003].
  - **579 in 1477:43** (control hints), script 14150 [0].
  - Closed with 8862 [w, 0]: skills, backpack, worn, quests, prayer, abilities. Closed: 1420, 786, 798, 1775.
  - Varc 4677 = 0; scripts 648 [50, 1500, 518, 2700] (camera glides to its normal distance), 11692 [], 14150 [3], 7010 [1, -1].
  - Arrow (3798,4259) and trail.
- T128: script 15782 [].

## 5. The steps

"Page" = next page of the conversation named before it. Every step change also does 2.2 and 2.3.

### 5.1 Guide, `tut6_guide@0`

| trigger | tick | server |
|---|---|---|
| talk to 25273 (option 1) | T145; next to him T147 | page #1 with the continue highlight (2.5) |
| resume | T151 | page #2, varbit 45889 = 2 |
| resume | T152 | ->4; arrow off; page #3 |
| resume | T154, T155 | page closed; arrow on the door (3801,4259) |
| door 110897 | T158, opens T161 | ->8; arrow (3807,4250) |

### 5.2 Survival

| trigger | tick | server |
|---|---|---|
| talk to 25274 | T163, T170 | `tut6_survival@8` #1 |
| resume | T173 | ->10; skills window, 8862 [0, 1], 8310 [0]; page |
| resume | T175 | ->12; net 303 in slot 0; 8310 [32]; object page |
| resume | T177, T180, T181 | two pages, then a message page |
| resume | T184 | ->11; backpack, 8862 [2, 1], 8310 [2]; highlight slot 0; arrow off; page closed |
| net to the belt | T189 | ->12; 2.9; page `@12`; arrow (3808,4242) |
| fishing spot 25285 | T196, there T201 | T202 animation 24930 |
| | T208 | ->14; shrimp 42298 in slot 0; fishing +10; sound 41096 (volume 100); object page `@14#1`; arrow off |
| resume | T210 | page; arrow (3807,4250) |
| talk | T216, T219 | `@14.2`; T225 hatchet 1351 in slot 1 with object page |
| resume | T227 | ->16; page |
| resume | T229 | closed; arrow on the tree (3803,4250) |
| hatchet to the belt | T233 | 2.9 |
| tree 110929 | T235 | T238 animation 21191 |
| | T244 | ->18; sound 2871 at the tree (range 5, volume 180); logs 42297 in slot 1; woodcutting +25; tree to stump; object page `@18#1`; T246 page, arrow on survival |
| talk | T250 | `@18.2`; T253 tinderbox 590 in slot 2 with object page |
| resume | T255 | ->20; page; T256 message page; T258 closed, highlight slot 1 (the logs) |
| tinderbox to the belt | T262 | 2.9; the logs stay highlighted until T266 |
| logs, option 2 | T264 | T265 logs leave slot 1 and lie at (3806,4250); animation 25600; the player steps west |
| | T266 | ->22; ground logs gone, fire 110942; sound 9759 (volume 130); firemaking +40; object page `@22#1` |
| resume | T269 | ->26; page; T271 page; T273 closed, highlight slot 0 |
| shrimp used on the fire | T277 | animation 35803; sound 10070 (delay 15) |
| | T280 | ->28; slot 0 = 315; cooking +50; object page `@28#1`; T282 page, arrow on survival |
| resume | T285 | ->30; page; T288 closed, arrow on the gate (3793,4244) |
| gate 110907, 110908 | T293, opens T298 | ->32; 579 closed, script 14150 [0]; minimap again; skills and backpack again; panel 2522; arrow (3779,4236) |

### 5.3 Chef

| trigger | tick | server |
|---|---|---|
| talk to 25275 | T322 | `tut6_chef@32` |
| resume (3rd) | T329 | ->34; water 42302 in slot 1, flour 42300 in slot 2; sound 9704; page with two objects; arrow off |
| resume | T331; T332 | minimap panel closed, page; T333 closed, highlights slots 1 and 2 |
| flour used on water | T336 | objective 3918; slots 1..3 = 42303 bucket, 42301 pot, 2307 dough; object page `@34#1`; T339 page, arrow (3782,4236) |
| dough used on range 110944 | T345, there T347 | progress window 1251 in 1477:652 (varcs 2227 = 4, 2228 = 1, 2229 = 1, 5831, 6404 = 6800; varps 1168, 7881, 1175, 1176; script 3689); sound 10070 (delay 15); animation 35803 |
| | T348 | ->36; slot 3 = bread 2309; cooking +60, **level 2** (2.9); arrow on the chef |
| | T350 | object page `@36#1`; resume T353 page; T355 1251 closed |
| talk | T357 | `@36.2` |
| resume (2nd) | T363 | ->38; page; T365 closed, arrow (3777,4242) |
| door 110898 | T370, opens T372 | ->40; arrow (3790,4274) |

### 5.4 Quests

| trigger | tick | server |
|---|---|---|
| talk to 25276 | T397 | `tut6_quest@40` |
| resume | T400 | ->42; varbit 19020 = 0 (quest tab unlocked); 190, 8862 [31, 1], 8310 [31]; panel 5627 page 5628; arrow off |
| ok | T403 | page 5629 |
| ok | T407 | ->43; panel closed; `@43` page; T409 page |
| quest list 190:7 **sub 373**, option 1 | T414 | ->44; sound 36961; journal (below); 8310 [32]; arrow (3790,4274) |
| 1500:19 (start) | T418 | a game message only (also script 17050 [message, 1]) |
| close 1477:752 sub 1 | T425 | journal closed |
| talk | T426 | `@44` |
| resume | T428 | ->46; page; T430 closed, arrow (3792,4271) |
| cave entrance 110945 | T432, T435 | ->48; 2.8 to (3672,4327); T441 dark border, arrow (3664,4314) |

Clicking the quest at T405, before the second ok, did nothing.

Journal: varps 3936 = 373, varbits 14868 = 1 and 18994 = 17; 1477:750 shown; events 1477:749 and :760 0..24, :752 and :763 1, :751 and :762 0..1 (OP1); varc 2911 = 17; 1477:746 hidden; 1783 in 1448:3 (events 1783:20 0..375 OP1-3) and 1500 in
1448:5, both layers shown, their blockers 1448:4, :6 and the unused 1448:7..12 hidden; script 187 [0, 1]; 1448:1 hidden; 1500:1 shown, 1500:329 hidden; title script 4021 [title, 1]; lines 1500:25..38 (`interfaceTexts`); script 4017 [14, 0].
Closing: varc 2911 = -1; 1783 and 1500 closed; scripts 187 [17, 1], 8320 [1001], [1056].

### 5.5 Mining and smithing

| trigger | tick | server |
|---|---|---|
| talk to 25277 | T451 | `tut6_mining@48`; T462 pickaxe 1265 in slot 4 with object page |
| resume | T468 | ->50; worn, prayer, abilities closed; page; arrow (3655,4316); T469 closed |
| pickaxe to the belt | T472 | 2.9 |
| tin 141391 | T476 | mining (below): ore 438 at T488 and T504 |
| | T504 | objective 3927; animation -1; object page `text@50`; T506 closed, arrow (3654,4313) |
| copper 141392 | T508 | ore 436 at T538 and T550 |
| | T550 | objective 3928; object page `text@50.2`, T553 the player's own page; arrow on the tutor |
| talk | T555 | `tut6_mining@50` |
| resume (2nd) | T563 | ->52; page |
| resume | T569 | ->54; page; arrow on the furnace; T571 closed |
| furnace 110954 | T574, T575 | smelting window (below), panel 2199, sound 36283 |
| 37:137 | T578 | window and panel closed; sound 36284; animation 32626; progress window 1251 (varc 2228 = 2) |
| | T582, T586 | a copper and a tin become bar 2349 (slots 4, 5), sounds 37140, 37145; smithing +1 in all; T586 ->56 |
| | T587 | object page `@56#1` by itself; resumes T589..T595; T595 hammer 2347 in slot 6 with object page |
| resume | T596 | ->58; page; arrow (3662,4310); T598 closed |
| hammer to the belt | T601 | 2.9 |
| anvil 141396 | T602, T603 | smithing window, panel 2206 (below), sound 36280 |
| 37:137 | T613 | slot 4 = unfinished item 47068; hammering (below) |
| | T648 | slot 4 = dagger 1205; sound 37171; object page `@58#1` |
| resume | T650, T651 | ->62; page; arrow to the gate (3678,4310); T653 closed |
| dagger, option 2 | T655, T656 | worn slot 3 = 1205; sound 7193; varps 717 = 5, 3531, 715 = 41, 4886 = 5 (main hand style, strength, level); script 6992 |
| gate 110911, 110912 | T657, T661 | ->64; arrow (3679,4314) |

**Mining** follows the ordinary rules, also its rockertunities ([mining](../mechanics/mining.md)). Animation 32540 at the click and 1 tick before each swing; a swing every 4 ticks; progress bar 13 is `floor(damage * 255 / 40)`, and 255 on the swing that gives the
ore. What is over 40 stays for the next ore. Marks 243 (critical, always shows 5) and 239 (rockertunity, always 4), graphics 7169 / 7168 (delay 29), ore sounds 37036, 37056, 37058. Varbits 43152 (tin) and 43151 (copper) hold the damage; 43191 and 43189 count the ores.
Rockertunities: graphic 7164, sounds 37129 and 37130; T480, T532; the arrow follows 3 ticks later; used at T488 and T538.

**Smelting window:** 37 in 1477:772 (modal), container 858; varps 8331 = 21485 (material row), 8332 = 21484 (product row), 8333 = 2349, 8334 = 110954, 8335 = tile, 8336 = 2 (amount); scripts 2600 [1], 2586 [21485, 21484]; varcs 2391 (description), 2223, 2224 (prices);
37:138 shown; events 37:172 0..60.

**Smithing window:** the same with 21487, 21486, 1205, 141396, tile, 1; scripts 2600 [0], 2586 [21487, 21486]. Panel pages with spotlight:
page 2207, 37:69 -> T606 both bars move from the backpack to container 858, sound 36270; page 2208, 37:15 sub 1 -> T609 sound 36266, script 2589 [-1, 1205, -1]; page 2209, 37:87 sub 1 -> T611 sound 36295; page 2210, 37:137 -> start.

**Hammering** follows the ordinary rules too ([smithing](../mechanics/smithing.md)): animation 32622 and a blow every 2 ticks, graphics 7170 at high heat, 7171 at low and none without heat, sounds with delay 15. Bar 13 is the work of 200, bar 5 the heat of 306. A blow takes
10 heat and does 10 work, times 1.3, 1.6 or 2 by its heat. The item starts with 10 heat, so T615 does 13 and T617 does 10. The player clicks the forge 141395 (T619): T622 to T627 animation 32627 and 51 heat a tick, sound 36740; the anvil again (T629): 9 blows of 20, T632 to T648.

### 5.6 Combat

| trigger | tick | server |
|---|---|---|
| talk to 25278 | T663, T669 | `tut6_combat@64` |
| resume | T674 | ->66; worn window, 8862 [3, 1] (not flashed); page; arrow (3685,4324); T676 closed |
| rat 25282, option 2 | T686 | 5 blows from T687, dead T700 |
| | T704 | ->68; attack, defence, strength, constitution +45; page `@68`; T706 closed, arrow on the tutor |
| talk | T710 | `@68.2` |
| resume (3rd) | T719 | ->69; bow 841 in slot 4, 50 arrows 882 in slot 5; sound 9704; object page; T721 closed, highlight slot 4 (bow), from T723 slot 5 (arrows) until T725 |
| bow, option 2 | T723 | objective 4523; sound 7172; worn 3 = 841, dagger back in slot 4; varbit 1893 1 -> 2 (ranged action bar) |
| arrows, option 2 | T724, T725 | objective 4524; worn 13 = arrows; page `@69`; arrow (3685,4324) |
| second rat | T726 | 4 shots from T727, dead T738 |
| talk | T741 | `@69.2` |
| resume | T744 | ->70; defence (level 2), constitution, ranged +45; page; T746 closed, level-up (2.9), arrow (3698,4315) |
| ladder 110948 | T752, T757 | animation 18032; ->72; 2.8 to (3815,4267) at T759; 1563 closed, arrow (3826,4273); T761 fade over |

**Fight.** 1490 opens on the target (1488:4, "open sub on active npc"); script 82 [name, level, weakness graphic, 34, 24, 0] (sent again with -1, -1, -1, 1; the script does nothing when one of the three is -1); varc 2059 = target's life points; a blow every 3 ticks. It ends with varc 2059 = 0, script 9945 [], 1490 closed.
No rat or chicken hits back hard enough to matter; xp per blow is small (+1 to +6 in all).

| | dagger | bow | magic |
|---|---|---|---|
| player animation | 37374 | 37462 | 37250 |
| projectiles (start, end, start height, end height, progress) | | 10 and 8977: 48, 60, 144, 128, 46 | 8936: 42, 60, 132, 50, 15 |
| graphic on the target | 3465 | 8978 (delay 60), then 3465 | 8937 (delay 60, height 50), then 3465 |
| hit mark | 133 | 136, critical 137 | 140 (critical) |
| damage | 44 to 53 | 72 to 81 | 50 (all a chicken has) |

Life bar 0 (fill of 255), removed on death. Rat: flinch 33923, death 33929, gone 4 ticks later. Chicken: death 3806, sound 2560. Shot arrows lie under the target (`groundItems`).

### 5.7 Finance

| trigger | tick | server |
|---|---|---|
| talk to 25279 | T773 | `tut6_finance@72`, six pages |
| resume (6th) | T784 | ->74; prayer and abilities closed; panel 5615 on loc 110956; 8310 [2]; arrow (3825,4274) |
| booth 110956, option 2 | T787, T788 | panel closed; bank 517 in 1477:728; container 95 = 25 coins (995); varbits 1721, 45141, 45142 = 1, varp 8971 = 1; 517:314 hidden; scripts 14150 [6], 8862 [2, 0], [3, 0], [12, 0], 187 [17, 1], 8320 |
| close 517:317 | T792 | ->76; bank closed, script 9299; 8862 [2, 1], [3, 1], [12, 1]; page `@76`; arrow (3833,4276) |
| door 110899 | T797, opens T803 | ->78; arrow (3827,4259) |

### 5.8 Prayer

| trigger | tick | server |
|---|---|---|
| talk to 25280 | T818, T819 | `tut6_prayer@78` |
| resume (2nd) | T824 | ->80, ->82; 1458, 8862 [4, 1], 8310 [4]; panel 5623 page 5624; page closed; arrow off |
| ok | T827 | page 5625 |
| ok | T829 | ->83; panel closed; page `@83#1` |
| resume | T832 | ->85; page; T834 closed, arrow (3825,4258) |
| altar 110959 | T836, T838 | varbit 16736 = 100; sound 10423 (delay 30); animation 22755; messages |
| | T844 | ->86, ->88; page `@88#1` by itself; arrow (3826,4254) |
| resume | T847 | ->90; page; 8310 [32] |
| door 110900 | T851, opens T855 | ->92; arrow (3845,4241) |

Optional: the ironman tutor 31407 (T866 to T897) has choice menus, `group_ironman_tutor_tutorial@92` and `@92.2`. All explanations are in the json; the branch that changes the game mode was not taken.

### 5.9 Magic

| trigger | tick | server |
|---|---|---|
| talk to 25281 | T906 | `tut6_magic@92` |
| resume (2nd) | T909 | ->94, ->95; 1617 with its books, varbit 27697 = 2 (magic page), 8862 [5, 1], 8310 [5]; page; arrow off |
| resume | T912, T915 | pages |
| resume | T916 | ->96; staff 1379 in slot 5, 10 air runes 556 in slot 6; sound 9704; object page; T918 closed, highlight slot 5 |
| staff, option 2 | T921 | objective 4528; sound 7199; worn 3 = 1379, bow in slot 5; varbit 1893 = 3; page `@96#1`; 8310 [5] |
| 1461:1 **sub 14**, option 2 (auto-cast) | T924 | objective 4529; varbit 43 = 14; game message; page `@96#2`; 8310 [32]; arrow (3845,4246) |
| chicken 25283, option 2 | T927 | spell T930, dead T932; magic, defence, constitution +1 |
| | T936 | ->97; page `@97#1`; arrow off |
| resume | T939, T940 | page, then the cutscene; T967 page `@97.2` by itself |
| resume | T971 | 89 closed; varbits 49126 and 207 = 0; 1656 opened with its texts; arrow (3845,4241) |
| talk | T976 | `@97.3`, eight pages |
| resume | T1000 | ->98, section 5.11 |

### 5.10 The dragon cutscene

Camera tiles are converted to normal coordinates (live value / 512, minus 8672 for x, plus 1632 for y). Heights are raw model units.

| tick | server |
|---|---|
| T940 | preload sounds 16469 and 2901; varbit 207 = 1; music 2167 (silence, volume 150); page closed; fade to black, varc 3694 = -7 |
| T942 | varbits 21222, 3029, 3028, 3030, 42128, 53026 = 1 (cutscene; hide HUD and chat); varp 1114 = 2; varp 9778 = 0; all big windows locked; **all windows closed** with 8862 [w, 0]; 1477:835 and 1213:1 hidden; scripts 14227 [], 187 [17, 1], 8320 [1001], [1056], 2917 [1], 1014 [0]; varc 2234 = false; minimap state 2. The recorded player has the modern layout: in the Classic one (varbit 27169 = 1) the same script 7997 hides the windows only with varc 3693 = 1 [C] |
| T942 | spline camera on; camera at (3823.5, 4244.5) height 9500, looking at (3837.5, 4242.5) height 7800; settings 4 = (900, 10000), 5 = field of view (1.4532847, 0.9272952); player animation 33507; sound 16469 (volume 254, delay 50); fade back, varc 3694 = 7 |
| T944 | NPC 33010 added at (3845,4239) facing west; its own start animation flies it through the picture |
| T948 | all nine chickens say the same line (json, `ticks`: the `say` packets of T948) |
| T954 | the camera goes to (3807.5, 4240.5) height 9500 with values 4e-4, 4e-4, looking at (3837.5, 4234.5) height 8200 with 0.0025, 0.003 |
| T963 | NPC removed; fade to black, -7 |
| T965 | the variables of T942 back; varps 3711 = 64, 4334 and 12431 = 0; music 33928; spline camera off, camera reset; script 14707 [0]; 1477:835 and 1213:1 shown; **all** windows opened with 8862 [w, 1] (2.6); script 21138; minimap state 0; fade back 7 |
| T967 | page `tut6_magic@97.2` |

### 5.11 Home teleport

| trigger | tick | server |
|---|---|---|
| resume | T1000 | ->98; varbit 35 = 1 (Lumbridge lodestone); varp 7122 = 5; telemetry closed, 8862 [28, 0]; panel 5617 page 5618 with spotlight on 1465:34; page closed; arrow off. T1001 script 382 [] |
| 1465:34 | T1003 | page 5619 (ok); varbit 18530 = 1; spotlight closed; lodestone map 1092 in 1477:772, events 1092:17, :37, :38, :40 OP1, OP2; 1092:38, :39, :40 hidden, :37 shown |
| ok | T1006 | page 5620 with spotlight on 1092:17 |
| 1092:17 | T1011 | panel, spotlight and 1092 closed; script 8840 [30, 0]; graphic 3017 and animation 16385 |
| | T1027 | music 2167; fade to black, -3 |
| | T1030 | section 6 |

## 6. Lumbridge

**T1030, teleport to (3233,3222)** with graphic 3018 and animation 16386:

- Varbits = 1: 20945, 60098, 27943, 49669, 50243, 49346, 49444, 20898, 20939; 49044 = 100; 987 = 0; 41 = 10; 29138 = 7. Varps 7123, 7124, 8729, 6901 = 0; 13846 = 1, 13848 = 17525, 13849 = 1, 12351 = 1;
  8732 = 8585396, 8733 = 2045441504, 8734 = 1865043829, 8735 = 1073733619, 8736 = 495.
- Music 36067 (volume 130), unlocked with a game message. Player options 0..7 set.
- Backpack: slot 1 = 1925 and slot 2 = 1931 (the normal bucket and pot), slot 4 (dagger) emptied. The rest stays.
- 499 in 1477:870 (loading cover), scripts 14150 [3], 13880 []; camera reset; varc 1969 = true; scripts 21734, 15784 [] (tutorial ribbon off), 16020, 8310 [2], 21744.
- All windows opened with 8862 [w, 1]; scripts 21138, 8310 [32], 9902, 12428 [18]; camera pitch 59, yaw 154; scripts 7012 [1, 1], 2119; 1656 with its texts; 21472, 21695, 8310 [1032]; minimap state 0.

T1031: button 1433:63 -> varbit 9679 = 1 (layout chosen). T1032: 499 closed, fade back 3, graphic 3018 and animation 16386 again, camera again. T1036: animation 16393. Varps 13848 and 13849 (the action bar that fits the weapon) are not kept by the game: they come again at every login. 13848 is the number of a config enum with the bar's 14 ability structs; 13849 only goes up, and the bar's scripts (6994) listen to it, not to 13848.

**T1037, quest complete:** jingle 8695 (volume 160); game message; sound 3550; varp 9612 = 5119; the player steps to (3233,3221); 1244 in 1477:772: :21 shown (the Fifth Age), :25 and :27 text, :24 object 315, :20 graphic 31962, :29 graphic 37043, varc 2554 = reward text; script 4039 [1783:20, 373, 0].
T1038: sound 48145, 512 in 1477:657 with script 14708 (closed again at T1045).

**T1043, 1244:23:** 1244 closed; NPC **15648 gielinor_guide at (3238,3223)** turns to the player; arrow **slot 1** on it with trail; page `gielinor_guide@98`; T1046 resume closes it. T1050: on
arrival next to the NPC the conversation `@98.2` starts by itself and the arrow goes.

**Adventure guide introduction** (varbit 14906). The recorded account has the round minimap with the button 1319:46. With the
square one the same step goes through the ribbon's cog (1431:0 child 5) and the Options Menu's button (1433:6 child 0):

| trigger | tick | 14906 | server |
|---|---|---|---|
| last resume | T1058 | 1 | varbit 18998 = 1; scripts 187 [17, 1], 8320; T1059 panel 21488 page 21489, highlight 1319:46 |
| 1319:46 | T1062 | | parent window 1477:761, varc 2911 = 3; 870 in 1448:3 with 1245 in 870:31; varbits 14889 = 255, 14891 = 1; scripts 21394, 187; events 870:8, :37, :2, :25, :22, :27; T1063 panel 21493 page 21494 |
| ok | T1067 | 2; T1070: 3 | script 21384; panel 21495 page 21496, spotlight 870:16 |
| ok | T1076 | 4 | panel 21497 page 21498 at 870:37 child 4103 |
| 870:37 sub 4106 | T1079 | T1080: 5 | varbit 14889 = 1; panel 21499 page 21500 at 870:25 child 2 |
| 870:25 sub 2 | T1082 | T1083: 6 | varp 13774 = 13340; sound 31030; message and script 17050 [message, 1]; arrow slot 1 (3244,3198) with trail; panel and window closed. **Finished** |

## 7. Scripts the server runs

| script | what it does [S] |
|---|---|
| 8310 [window] | bring a window to the front and flash it |
| 8862 [window, available] | cover a window as unavailable, or uncover it |
| 8320 [window] | hide a window |
| 187 [parent, tab] | the big parent window's tab: clean up the old one |
| 8840 [key set, 0] | release the key bindings of a closed window |
| 8178 [] | refresh after a dialogue page |
| 14150 [n] | an overlay layer changed: 0 hints, 1 border, 2 fade, 3 full screen, 6 bank |
| 815 [], 11692 [], 13880 [] | allow the game view again (13880: after the loading cover) |
| 4008 [on, skip button] | cutscene mode: hide the HUD |
| 648, 179 | camera distance: glide, set |
| 2852 [0, graphic] | dark border of caves |
| 15782 [], 15784 [] | redraw the tutorial ribbon; end it |
| 21739 [0] | minimap buttons |
| 9289 [component, child] | the spotlight follows this component |
| 948 [text, component, slot, 0] | small info box on an item slot |
| 5589 [title, count, options] | choices |
| 2600, 2586, 2589 | smelting/smithing window: title, fill, redraw |
| 82 [name, level, weakness, ...] | target window; 9945 [] clears it |
| 7936, 7901, 7868 | creation: layout, body, mark the chosen entries |
| 1300, 1302, 15551, 3945, 1246, 15557 | creation: lock, unlock, show name entry, ask the client for the name, result, suggestions |
| 14708 | information popup |
| 21394, 21384 | adventure guide: open, next page |
| 4021, 4017 | quest journal: title, line count |

**Not part of the tutorial; leave out:** script 372 (statistics for Jagex), the timers of world events (varps 3913..3915, 4876), clocks (1752, 6154, 10437, 12863, 10647, 11489), polls, farming, league
(123xx, 124xx) and `task_*` varps (1262, 1271), grand exchange slots, membership fields, clicks on 634:6 (a hidden pop-up of the client).

## 8. Not captured

- What a tutor, door or object answers at the wrong step, and what a tutor says when spoken to again.
- The female body, skin colours, preset outfits.
- The other two answers of 1775. They may change what the tutors say: every text was seen once, in one play-through.
- Changing the game mode at the ironman tutor, or playing as ironman. We open the window of the creation screen (798) again.
- Dying, losing an item, a full backpack, logging out halfway. On a login halfway we send the open windows of 2.6, the objective and the arrow of the step [G].
- Doors outside the tutorial: nothing shows that they close by themselves, so ours stay as they are.

## 9. What our protocol has no packet for

| needed for | live packet |
|---|---|
| the camera of the cutscene (5.10) | `cam2_enable`, `camera_update`: a place and a target, each with two speeds; then `cam_reset` |
| panel 5615 on the bank booth, target window 1490 on an NPC | `if_opensub_active_loc`, `if_opensub_active_npc`: `if_open` that also tells which loc or NPC the interface's scripts mean (their `get_loc_...` / `get_entity_...` commands ask for its place on the screen) |
| the heat and progress of the unfinished dagger 47068 | variables on an item. Only its tooltip needs them |
