# Films of pictures

How build 952 keeps and plays its "2D cutscenes": pictures that move, with one sound and subtitles, over the whole screen. Tags: [C]
checked on the cache, [L] read in the live client's code, [T] in recording R13, [I] inferred. Decoder and everything about
time: `packages/rs3-formats/src/film2d.ts`; player: `packages/rs3-client/src/film2d.ts` and `audio/filmSound.ts`; server: `film(player, id)` in
`content/film.ts`.

## The file

Index 66, group = the film's number, one file, big-endian. A list has a u8 count first, a text is `00`, its letters, `00`. Zeros may follow [C].

| Field | Type | Notes |
|---|---|---|
| version | u8 | 1 |
| width, height | u16, u16 | 1920 × 1080 |
| texts | u16 | the config enum (index 17) with the words of the subtitles [C, L] |
| elements | list | name, f32 start, f32 end, layers, sounds, subtitles |
| · layers | list | name, u16 width, u16 height, u32 sprite (index 8), then four lists of keys: alpha (time, 0 to 1), turn (time, degrees), position (time, x, y), size (time, x, y) |
| · sounds | list | name, u32 group of index 14 |
| · subtitles | list | name, u32 line of the enum, f32 start, f32 end |

Times are seconds: of elements and subtitles since the film began, also below zero; of keys since their element began. The names are
those of the game's makers and say what a picture shows. The words of a subtitle are the enum's: its name is only a working title.

| Film | Seconds | What | Sound |
|---|---|---|---|
| 1 | 10 | a test: one black picture and a line of text | |
| 2 | 78.4 | "Necromancy!": with Hermod to the City of Um | 56084 |
| 3, 4, 5 | 35.5 | the raising of Vorkath; for a duchess, a duke and a dux | 56731, 56732, 56730 |
| 6, 7, 8 | 61 | Zemouregal's speech; the same three | 56728, 56729, 56727 |
| 9 | 98.1 | Havenhythe | 59134 |

## How it is shown [L]

- An element is there from `start` until before `end`. A later element lies over an earlier one, but **of the layers of an element the first lies on top**.
- Between two keys a value goes over evenly; before the first and after the last it is as in that.
- `position` is the middle of the picture, which is as large as `width` × `size`; below zero it is mirrored. It turns clockwise around its middle. Alpha is cut to a 255th.
- The film keeps its shape, as large as it fits, in the middle of black. Where a bar is left, a line of one pixel in 0x222222 lies beside the film.
- Subtitles are in font 217, which script 17562 chooses (`unknown_command_58(language, font)`): white, in the middle, their lower edge 50 pixels of the interface above that of the film, on a box of 40% black that is 30 wider on each side and 20 higher above and below.
- It is over when the last element is. The client looks 2.5 seconds ahead for pictures and sounds, stands still with its sound when one is missing, and lets go of what is past.
- The live client has a setting for the subtitles that is on without being set; ours always shows them.

## What our client does

The sound is the clock: the film goes on by as much as was heard, so the two can't drift apart. Without sound, or before the browser
allows any, it goes by the frames. The pictures are large and not packed once they are in the browser: 255 MB for film 2, of which at
most 90 are there at once; one is unpacked at a time, the one needed first. A picture or sound that the cache does not have is told on the
console and left out. While a film covers the screen the world is not drawn. It loses its window when the server says so, and stops then.

UNRESOLVED: which volume it follows in the live client. It is none of the three that are muted meanwhile [T], so ours takes that of voices [I].

The pictures of all nine and the sound of film 2 are in our mirror of the cache. The other seven sounds are not in the owner's install,
which keeps only what it has played; `cache-service/src/mirror.ts` takes them when they are there.

## What the server does [T]

`film(player, id)` sends, in this order: the three mutes (varbits 38838 to 38840: music, effects, surroundings), each with one that
remembers that it was not the player who muted (53300 to 53302); varp 10954, the film that plays; interface 1197 in 1477:789 and script
14150 with that layer's number, 7; script 17562 with the film and whether a button may skip it, which also takes the keys; and the film.
At the end all of that the other way round, with script 17563 for the keys and -1 in varp 10954, in the tick in which the client says it is over.
