# Sounds and music

How build 952 stores its sounds, and how the live client plays them. Tags: [C] checked on the cache, [L] read in the live client,
[T] measured in the tutorial capture, [I] inferred. Decoder: `packages/rs3-formats/src/sound.ts`; player: `packages/rs3-client/src/audio.ts`.

## 1. Where they are

| Index | What | Groups |
|---|---|---|
| 14 | sound effects | 60,937 |
| 40 | songs and jingles, and the pieces they are made of | 86,467 |

Every group holds one file. The ids in packets, animations, locs and scripts are the group ids: `vorbis_sound` and `sound_area_v2` in
index 14, `midi_song` and `midi_jingle` in index 40. [C, T] (The number of a song in the music tab is something else: an enum leads to the group.)

## 2. A sound [C]

Big-endian.

| Field | Type | Notes |
|---|---|---|
| magic | 4 bytes | `JAGA` |
| version | u32 | 0 |
| samples | u32 | per channel, of all chunks together |
| sample rate | u32 | 22050 or 44100 |
| channels | u32 | 1 or 2 |
| chunk count | u32 | |
| chunks | count × { u32 length, u32 group } | group 0: the bytes are in this file. Otherwise they are that whole group of the same index |
| data | | the chunks of group 0, one after the other |

**Every chunk is a complete Ogg Vorbis file**, with its own three headers, page checksums and end flag. Nothing has to be put together before
decoding, and there are no shared setup headers; group 0 of both indexes is a placeholder of 4 bytes.

- Effects have all chunks inside, nearly always one. Music has the first inside and the others in groups of their own.
- All chunks but the last are equally long: 172,800 samples in music (3.9 s at 44100 Hz).
- Decoded, the chunks join without a gap or overlap: the step from one to the next is as small as any other.
  This only holds at the file's own sample rate. Converting each chunk to another rate by itself makes the length a fraction and bends the ends.
- A few files at 44100 Hz give a sample count for 48000 Hz. Count decoded samples instead.

## 3. Who has sounds

**Animations** (index 20) [C]:

| Op | Content |
|---|---|
| 13 | by index: u16 sound, u8 `loops << 5 \| range in tiles`, further u16 sounds. One of them is picked at random |
| 119 | u16 index, u8 volume; 255 without it. Once per sound |
| 120 | u16 index, u16 lowest, u16 highest rate; 256 without it. Once per sound |

The index is the frame of a classic animation (in 11,188 of 11,193), and the time in units of 20 ms of a skeletal one.
The player's own sounds are heard everywhere. Others' are heard within the range, on the same floor. [L]

**Locs** (index 16) [C, L]:

| Op | Content |
|---|---|
| 78 | u16 sound, u8 range: plays without end while the player is in range |
| 79 | u16 shortest, u16 longest pause in units of 20 ms, u8 range, sounds: one of them after each pause. 2901 is silence |
| 104 | u8 volume, otherwise 255 |
| 173 | u16 lowest, u16 highest rate |
| 178 | u8 distance in tiles up to which the volume is full |

The tutorial island lives by these: wind, water, insects and birds are some 80 locs without a model.

**NPCs** (index 18): op 134 walk, crawl, idle and run sound (65535 for none) and a range, op 140 their volume. [I] Not played yet.

**Scripts**: `sound_synth(id, loops, delay)`, `sound_vorbis_volume(…, volume)`, `sound_vorbis_rate(…, volume, rate)`;
`random_sound_pitch(lower, higher)` is a rate of 256 moved by up to that many hundredths of an octave. [L]
`sound_vorbis_volume_rate_group(…, rate, group)` puts a sound in a group; `sound_group_start(group)` plays what waits there, and `sound_group_stop(group)` ends what waits or plays [I: from the names and their use in scripts 19982, 19735 and 7881].

## 4. How the live client plays them [L]

- Volume is 0 to 255, linear. Rate 256 is normal speed. Delays count cycles of 20 ms. Loops 0 and 1 play once, -1 without end.
- At most 64 sounds at once. One that is out of reach when it starts is not started.
- **Distance**: full volume up to the inner distance, then linear down to nothing at the range. Other floors are silent.
- **Direction**: `p = ½ + s · asin(sin θ) / π`, where θ is the direction seen from the camera and `s` grows from ½ at the player to 1 at 8 tiles.
  Pan is `√(2p) − √(2(1 − p))`, from -1 (left) to 1.
- **Songs**: the song that already plays goes on. Another one starts 0.5 s later and fades in over 1.5 s while the old one fades out over 1.2 s.
  With none playing it starts at once. A negative id stops the song.
- **Jingles**: the song stands still and goes on from there afterwards [L]; in the capture a song of 243.8 s with a jingle of 4.4 s in between
  took 250 s [T]. The same jingle again changes nothing.
  Two can come in one tick: 8695 and 21096 at the end of The Restless Ghost, 71383 and 8614 for a level that raises the combat level too [C, R13 T605, T630]. UNRESOLVED: how the live client plays those.
  Ours plays one after the other when the first was not heard yet, and otherwise only the newer one.
- At its end the client tells the server (`song_end`), which sends the next one: the same again where a place has one song, else the silent piece 2167 at volume 255, a minute long, and then one of the songs [C]. Only the login screen's song repeats by itself.
- The volume settings are client options (`detail_soundvol`, `detail_musicvol`, `detail_bgsoundvol`…), not player variables.

**Which song** is the server's choice (`packages/rs3-server/src/songs.ts`). Enum 1345 has the names by number, 1351 the group in index 40, 9923 the volume where it is not 150 [C]. A place has some songs; one tick
after the first step into it the locked ones are unlocked (a bit each, script 837) and the last of them plays, or any one where all are known [I]; if one of them plays already it goes on [C]. Some places have one
to themselves: varbit 204 says so and 205 names it [C]. Varbit 202 is the current song, and while 207 is 1, in films, nothing begins or is unlocked [C]. The cache does not say which songs a place has: `data/rs3/mechanics/songs.json`
has those that were recorded, and a new recording can add to it. One recording is against "at once" [C]: in R11 the fort's varbits changed on entering it (T54) and at its side gate (T331), but no song was sent
there nor after the teleport (T29); track 17480 went on to its end and 32130 came at T375. R12 changed at once everywhere, also to songs known before. Why is UNRESOLVED; ours always changes at once. UNRESOLVED too: every other place, where the song goes on, and the buttons of the music window.

## 5. Our player

- Music has its own audio clock, which is stopped during a jingle. Its chunks are fetched and decoded 8 s ahead and dropped after use.
- Both clocks run at 44100 Hz, so nearly all music comes out sample for sample as it was made.
- Decoded effects are kept up to 32 MB, least recently used first to go. Locs may take half of the 64 places.
- Animation sounds follow what is drawn: everyone's animation, spot animations on them, and animated locs, play the sounds they pass between two frames.
- Browsers are silent until the first click or key. The song is ready by then and starts from its beginning; effects until then are left out.
- What the cache does not have is told on the console and stays silent.

Not done: settings for the volumes, NPC sounds (ops 134, 140), locs whose sound depends on a variable (their own ops are used, not those of what
they turn into; on the tutorial island none do), speech.
