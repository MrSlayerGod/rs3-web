# Particles

Fires, candles, sparks, smoke, magic. Tags: [C] checked on the cache (build 952), [S] compared with how it looks, [I] inferred, [U] not known.
Decoder: `packages/rs3-formats/src/particles.ts`; simulation: `packages/rs3-render/src/particles.ts`; drawing: `packages/rs3-render/src/world/particleLayer.ts`.

## 1. Where they are

| Index | Group | What |
|---|---|---|
| 61 | one per system, file 0 | particle systems, each a set of emitters |
| 27 | 0 | emitters of the older kind, a file each (4,521) |
| 27 | 1 | effectors: things that push particles of the older kind |

Two things give them off:

- a triangle of a model ([models.md §6.2](models.md)), which moves with the model's animation;
- a point of a loc: op 204 of its config, u8 n, then n × 27 bytes, **big**-endian: u16 system, u8 0 or 1 [U], 3 × f32 x, y, z in model units, 3 × f32 [U], 0 in the locs looked at.
  613 locs have it, among them campfires and candles [C].

## 2. Systems (index 61) [C]

Big-endian. Version 8; a file is filled up with zeros to 50,000 bytes. Version, name (a 0 byte, then the text; any other byte: no name), u8 number of times it plays
(0: for as long as its source is there), u8 number of emitters, the emitters. Lengths are model units, 512 to a tile; times are seconds.

An emitter: name; u8 kind (1 is a ribbon, not done); u8 facing (0 the camera, 1 along its movement, 2 and 3 along its movement and flat in the plane or path); u8 blending (0 covers, 1 adds light, 2 distorts
what is behind it, not done); u8 flags (4 moves along with its source, 8 dies with it, 16 starts over); u16 material; u16 most particles at once;
u8 columns and u8 rows of pictures in the texture; 2 × f32 texture speed, 2 × f32 texture start, f32 where the fade of a moving texture starts; u8 [U];
f32 time it has run before it is seen, f32 delay, f32 duration; 3 × f32 offset; 3 × f32 rotation in radians (about y, then x, then z); u8 number of modules, the modules.

| Module | What |
|---|---|
| 0 | spawn: start and target shapes, count per period and per distance moved, life, speed |
| 1 | colour and opacity by age and by a random number per particle |
| 2 | gravity |
| 4 | pull towards a point |
| 5 | turn |
| 6 | size |
| 7 | turbulence |
| 8 | pictures per second |
| 9 | acceleration along its movement |
| 10 | light, 3 bytes, ignored |
| 14 | moving texture, 9 bytes, ignored: the values are those of the emitter |

A curve is u8 number of keys and per key its time, its values and, when there are more, a handle (time and values). Keys go in pairs, each a cubic curve.

Pictures of a texture are counted from right to left [S].

## 3. The older emitters (index 27 group 0) [C]

Opcodes; see `decodeOldEmitter`. Particles come out of the triangle itself, along its normal or inside a cone around it, in steps of 20 ms. Not done: the lowest and highest
floor they may reach (ops 12, 13) and effectors that are on other models (ops 9, 25).

## 4. What our client does

Looked at and left as it is: the white discs of a lodestone teleport (graphics 3017 and 3018). They are no particles but 31 billboards of model 68741 ([models.md §6.2](models.md)), material 3028.
Its glow map is 8/255 everywhere, which makes the colour 2 times as bright, squared 4 times: white, and bright enough to bloom, in the inner half [C]. Whether the live game clips that earlier is not known [U]; it needs a picture of it.

When its model goes, a system stops giving off particles; those that are in the air live out. A system that plays a number of times still finishes its bursts (`once`). Its emitters
without a burst never end by themselves and stop too [I]: 621 of the 1539 systems are like that, e.g. the rings of sonic wave (graphic 9009).

All particles of the world are one mesh and one draw call, sorted from far to near; those that only add light come last. Emitters farther than 32 tiles from the middle of
the view, or out of sight, stand still. Locs that give off particles are drawn as actors, like the animated ones, and not in the batches of their map square.
