# Live-game captures (RSProx) as a data source

The project owner records their own RS3 sessions with RSProx. A capture is evidence of what the live server sends at
one build; we turn it into facts (here: NPC spawns) in our own format. Tags as elsewhere: **[C]** checked against a
capture, **[I]** inferred, **[U]** unknown.

Recordings are called R01, R02 and so on in this repository, the oldest first; they are not in it.

## 1. Rules

- Captures and their transcripts stay on the owner's machine (`~/.rsprox/binary/RuneScape 3/`). They hold account
  data (name, stats, settings); none of it may enter the repository. Only derived facts do, labelled with the capture's
  file stem (a timestamp and a short hash).
- A capture is read against the cache build it was made on. The pin follows the live build for this reason (ADR-0007);
  the spawn builder warns when a capture's build differs from the pin and checks every id against the pinned cache.
- RSProx is not part of this repository. `tools/rsprox/Transcribe.java` only calls the RS3 transcriber of the RSProx
  installed for this user (its `tostring` CLI handles OSRS recordings only).

## 2. Workflow

```sh
sh tools/rsprox/transcribe.sh          # .bin -> .txt for new captures, then rebuild where all NPCs stand (§4)
```

Then restart the server, which reads the spawns when it starts.

## 3. What a transcript shows [C, first capture R01, build 952.1, 135 ticks]

- Header: game, `version: 952.1`, world, `local player index`.
- One block per server tick (`[n]`), packets indented by 4, entries in them by 8.
- `player_info` gives the local player's tile each tick (`coord`, plus `newcoord` for a step).
- `npc_info_v2` entries: `add` (with `spawnangle`, optionally `teleport=true`), `del`, `walk`, `run`, `crawl`, each
  as `npc=(index=I, id=<name> (<id>), coord=(x, y, plane))`.
- NPCs are added at Chebyshev distance up to **32** from the player (median 31–32 for NPCs entering view), on **all
  planes** (plane 1 and 2 NPCs are added while the player is on plane 0), though not everyone on the other planes (§4).
- Indices: world NPCs come in blocks as areas load (8,430…, 21,430…, 22,766…24,246); temporary NPCs (pets, followers,
  Christmas-event imps, the login guide) are at 34,203 and above. We treat index ≥ 32,768 as temporary [I] and warn
  when an index is within 1,024 of that.

## 4. Where all NPCs stand (`tools/build-spawns.ts`)

`node tools/build-spawns.ts` (9 seconds; needs all maps of the cache, and fetches once what is not here yet, which takes some minutes) writes one file for each source, one line for each NPC
(`[id, x, y, plane, walk, face, name, note]`), so that a source can be taken out by deleting its file. The server reads
them in `packages/rs3-server/src/spawns.ts`. Each source adds only who the better ones above it don't have: the same name
within 3 tiles (who stands still), 8 (who walks) or 12 (who can be attacked), one plane off at most.

| Source, the best first | File in `data/rs3/` | NPCs | What counts and what does not |
|---|---|---|---|
| The owner's recordings, 17 of 8 to 14 December 2026 | `spawns/captures.json` | 765 | On the tiles they saw nothing else counts, as far as their world proves it (below) |
| File 2 of 33 map squares of the pinned cache | `spawns/cache.json` | 1,189 | All the people of those squares, but not the creatures: one recording at Varrock showed 27 of 31 in the same place, and ducks, rats and a dog besides ([npcs.md](npcs.md) §6.8) |
| The list of [ValthyronRS3/952](https://github.com/ValthyronRS3/952) for the City of Um, Anachronia, Menaphos and the dig sites (`modern-area-npcs-950.tsv`, here `.local/spawns/modern-areas.txt`) | `wiki/spawns-modern-areas.json` | 646 | It names the children; shells stand there instead where that decides who sees them (`tools/spawns/modernAreas.ts`) |
| VirtueRS3 (MIT, build 865) | `spawns/virtue.json` | 3,452 | The same, and stricter: out when the wiki has the NPC more than 16 tiles away, and a banker or shopkeeper when the list has others of that name on the same map square but none within 8 tiles: the old stalls at the fountains of the Grand Exchange |
| The wiki's maps (`tools/fetch-wiki-npc-pins.ts` keeps them in `wiki/npc-pins.json`) | `wiki/spawns-pins.json` | 10,947 | Creatures everywhere; people only on map squares where the others have less than half of them, and then nobody whose page is about a quest; who has a shop or bank everywhere, unless one of that name is within 24 tiles. Of several kinds of creature on one tile only the first: they are there by turns |

The tool needs recordings, and stops without any: the files in `data/rs3/` are complete, so only who has recordings of their own runs it. It also works without the two lists in `.local` and without VirtueRS3 (`upstream/VirtueRS3`, or `$RS3_VIRTUE`), with a warning, and then writes their files empty, or for the owner's list none: keep them. `RS3_SPAWNS_OUT` writes to another folder.

**What is left out**, counted by each run: ids that belong to somebody else since the list was made, markers (5077, 5078),
ids or map squares that are not in the cache, who is in a wall or has no floor, who the wiki says is out of the game or lives elsewhere
(64 tiles and more), places of private servers and events, whom the cache's own names call a holiday's, a pet or a disguise, one person twice. Of the wiki's pins also those on maps it
draws at tiles of its own (squares at the edge of the world, the islands in the east, some caves): a square off the
mainland counts when another source has the same NPC there, or when its pins miss the walls more often than chance.

**In a wall** is who has no free tile within 1, or within 3 for people to talk or trade with: clerks stand amid blocked tiles. The
run names people left out this way whom two sources have. Creatures that walk need room for all the tiles they cover and a way to go: if not, they
stand on the nearest tile that has it (559, note `tile: no room at x,y`), at most one more than their size away, or are left out.

**The wiki's planes**: it puts everyone of some places on plane 0 though they are one or two higher: all of Prifddinas, the Heart of Gielinor
(z 6848 to 7103), the Runespan and others. Where most of the pins of a map square that a list has too are higher there, all pins of its ground floor are put there, and creatures whose name the list has there are left out.

**From the recordings** (`tools/spawns/captures.ts`, `packages/rs3-captures`):

1. For each in time order: the tiles within 32 of the player's path (path points joined) are **covered**, on the planes the
   player walked on. NPCs of other planes do come [C], but not all of them: ten recordings beside Lumbridge Castle never
   showed its duke. Older spawns on covered tiles are removed, and the recording's static NPCs added. Whoever is seen
   again takes the place of the older one, also when that was outside the view or on a tile that proves nothing: **it is the same one by its index** [C] (on build 952.1
   the same NPC in all recordings of members' worlds, and another one on all free ones), else [I] the nearest of its kind, as far off as both walk, and of those outside the view only for one at its edge. The tutorial island and the snow piles of Christmas
   2026 are left out (`isTutorial`, `SEASONAL`).
   Two of a kind on one tile are two, not one read twice, when their indexes differ [C]: in R13 the ducks 5942 and 5945, the ducklings 5455 and 5452, the chickens 6023 and 6021, and the ducks 6039 and 6035.
   **A copy of the map** looks like the map in a transcript, with the people of a quest on its tiles. The ticks that were in one are in `COPIES`,
   by recording; a dungeon that a group has to itself is in `isPrivate`, for all of them. What is left of a recording counts as several, one after the other (`partsOf`):
   the game sends everybody anew on the way out. **Look for jumps of the path before building with a new recording**: R15 (Edgeville, the Grand Exchange) isn't looked through yet
   and not in the files; a run without directories takes it too.
2. Spawn tile [C]: where the NPC came back from death: added looking south, amid tiles that had been in view for 5 ticks.
   It is the same tile every time (14 of 14), so one capture's tile holds for the others. Otherwise [I]: where it stood,
   if it never moved; else the tile it was seen on nearest to the centre of the box of all positions (a duck's is then
   always water).
   **A free world proves little** [C]: its players are not even sent who is for members, shells that show nobody included. The same account got
   Chief Thief Robin on world 56 and never on 81, and the whole of Fort Forinthry is empty on 81. So a recording of a world in `FREE_WORLDS` (81 [C], 19 [I])
   adds whom it shows, but takes away only who was seen on a free world, or whom the wiki has there (`free` in `wiki/npc-pins.json`). **Put a new
   free world in that list before building**, or it empties the world of everyone who is for members.
   **A moment proves little either** [I]: who walks stays unless all of their range was in view at once, so that the five giant spiders beside Lumbridge Swamp are still five after a walk
   past them. A fishing spot, which goes to and fro between tiles, stays unless somebody was near for 250 ticks, on one of its tiles that was out of view or is free.
3. `walk` = half the widest box among all NPCs of that name in all captures (at least 2; goblins 8, ducks 16), 0 for who
   has no bit 2 in op 119 ([npcs.md](npcs.md)) or was never seen to move, nor who was watched for 250 ticks in all and never took a step: the guards at the gates of Fort Forinthry share their name with those who walk its walls. Fishing spots count as movers when they relocate.
4. `face` = the add's `spawnangle`. The note is the recording.

**In the other sources** a walker stands where it was when somebody wrote the list; where the wiki has a pin for it
nearby, it got that tile. They walk as far as their kind does in the recordings, or as VirtueRS3 says, or else 5 tiles
(creatures) and 3 (people) [I]. They look where op 125 says, or as the list says.

**Planes**: who is recorded on the ground floor is not the one of that name upstairs; the men and guards above Varrock's streets were lost that way. The
live game sends five NPCs to players on other planes (`SEEN_FROM_BELOW` in `view.ts`); nothing in their configs tells which.

**Rounds**: guards who walk a fixed way have it in `content/patrols.ts`, read from the recordings tick by tick.

Multi-NPCs (op 106/118) are named after their static child (`npcMorphChild`: value-0 child, else default, else first real
child) [I]; the server spawns the base id, and each player sees the one that their variables give, or nobody: about 600 NPCs
are there for nobody who has not done anything yet. The levels at which people come to the City of Um are in
`content/npcs/cityOfUm.ts`; its first people come with the end of Necromancy!. The 21 spots of its ritual site are such shells too, by the varbits 53899 to 53919.

## 5. The other packets (`src/packets.ts`, `src/tutorial.ts`)

`readCapture` turns a whole transcript into our own `ServerPacket`s, tick by tick (`tools/replay-capture.ts` plays them in our
client). `readTutorial` on top of it makes the data of the [tutorial island](tutorial.md) (`tools/build-tutorial.ts`).

In an **instance** the transcript prints the tiles of the original zones. Exceptions: values of varps and varcs, camera packets, and
the `del` lines of NPCs after the scene changed; these hold the instance's own coordinates. `parseTranscript` therefore ignores the position in `del`.

`readCapture` brings **cameras** back to the original zones, with the way that most zones of the last `rebuild_region` went; `rebuild_normal` ends that. Those two
lines also have the corner (`basetile`) that the tiles of `cam_moveto` count from. RSProx leaves both out by default; `Transcribe.java` turns them on, in a set of
filters of its own. In a transcript from before that, spline cameras are moved as the tutorial's was, which is wrong for any other copy, and cameras by tile
are left out: transcribe a copy of its `.bin` again. But for the cameras, the readers give the same for both (four recordings compared). Cameras by tile are in `onGround` of
a tick, not in `server`: their heights count from the ground, which is only in the cache. `tools/replay-capture.ts` adds that and what `leaning` does.

Packets that need a word, most of them without a counterpart of ours; `readCapture` counts those in `skipped`:

| packet | what it is for |
|---|---|
| `varp_long`, `client_setvarc_long` | variables of 64 bits (times, large counters). None seen in the tutorial matters to it |
| `cam2_enable` | the spline camera is on or off. `camera_update` has its points and speeds ([tutorial.md](tutorial.md) §5.10) and is our `cutscene_camera`; its setting 5 is the view in radians, across and from top to bottom, and holds until the next one |
| `cam_moveto`, `cam_lookat` | the older camera of cutscenes: one tile to stand on and one to look at. A point is the middle of the tile, at its ground height + 4 × `height` (512 to a tile) [B 0x192e70, build 878]. `accel` from 100 on: at once. Otherwise, once per drawn picture and along each axis by itself: nearer by `speed` + `accel` / 1000 of what is left [B 0x2d5e50]. 10 and 10 are 15 tiles in 3.6 s at 60 pictures a second, which is when the tomb of The Blood Pact breaks [C]. `cam_lookat` turns the same way but by angles [B 0x174930]; no recording has one that really turns slowly. Ours: `look(player, from, to, { place: 10, target: 10, accel: 10 })`. It never looks down less than 22.5 or more than 67.5 degrees, whatever was sent [B, build 878]: `leaning(shot)` |
| `cam_smoothreset` | our `camera_return`: gives the camera back: it glides there in two seconds, and what is left of the way goes with the third power of the time left [B, build 878]. Ours: `player.cameraReturns()` |
| `environment_override` | another sky, fog and light than the map's. In the tutorial only its reset |
| `pointlight_enabled`, `pointlight_colour`, `pointlight_intensityscale` | change one light of the map by its id; a flickering lamp in Lumbridge |
| `vorbis_preload_sounds`, `vorbis_sound_group_stop`, `sound_songend` | load sounds before a cutscene; stop a group; the client tells that a track ended |
| `set_npc_attack_priority`, `set_player_attack_priority` | when "Attack" is the left-click option |
| `set_moveaction` | text and cursor of "Walk here" |
| `update_inv_stop_transmit` | the client may forget a container |
| `reset_client_varcache`, `store_serverperm_varcs_ack` | client variables that the server keeps: clear, received |
| `setdraworder` | who is drawn on top on one tile |
| `last_login_info`, `lobby_transfer`, `update_reboot_timer`, `update_stockmarket_slot_v2` | account and world service: not for us |
| NPC `varnpc_delta`, `varnpc_full` | variables on the NPC, which choose its child type and its health bar |
| NPC `npc_stats` | current and full life points |
| NPC `body_customisation` | other models or colours on one NPC |
| player `varp_delta` | variables on a player, seen by others |
| player `head_icons`, `attachments`, `player_status`, `clan_member` | prayer and skull icons, models tied to the body, small states |

## 6. Player looks

RSProx decodes the appearance of players but leaves its contents out, because the property filters `PLAYER_APPEARANCE*` are off by default. With them on, the transcript has
`details`, `identkit`, `colours` and `equipment` below each `[appearance]`, and `readCapture` makes our `look` packet from the capturing player's. To turn them on, add a line to the set that
`tools/rsprox/Transcribe.java` makes, which is not that of the RSProx window:

```java
for (var filter : PropertyFilter.values()) if (filter.name().startsWith("PLAYER_APPEARANCE")) set.set(filter, true);
```

Call it with an absolute path of the `.bin`. The text is written next to it, so copy the `.bin` first. Switching on **every** filter also works, but then loc and
ground item packets are nested in their zones, which our readers do not expect.
