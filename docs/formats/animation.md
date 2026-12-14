# RS3 (NXT, build 950) model animation: sequences, classic frames, skeletal animations

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892), but it contains no RSMV code.
Paths are relative to `upstream/rsmv/src/`. Tags follow `npcs.md` / `models.md`:

- **[V file:line]**: verified; RSMV's code or opcode data does this at that location.
- **[C]**: checked against the pinned build-950 cache with our own decoder (see §9, Evidence). Numbers quoted with [C] are from that run.
- **[I]**: inferred. Reasoning, outside knowledge, or a consequence of the code, not something one line states.
- **[U]**: unknown.

Primitive types are the ones in `npcs.md` §1 (all big-endian). Extra ones used here:

| Name | Encoding |
|---|---|
| f32 | IEEE float, **big-endian**. RSMV's scalar `float` and every element of `["array", n, "float"]` (element-wise reads) [V parser/opcode_reader.ts:1634-1636,792-807] |
| biassmart | byte `b0`. If `b0 < 0x80`: value = `b0 − 0x40` (−64..63). Else value = `(((b0 & 0x7F) << 8) | b1) − 0x4000` (−16384..16383). RSMV `readShortSmartBias` / `varushortbias` [V utils.ts:257-264; parser/opcode_reader.ts:1425-1434] |
| varu16 | as `npcs.md` (1 byte if < 0x80, else 15-bit in 2 bytes) [V utils.ts:239-246] |

**Column-major ("chunked") arrays.** RSMV's `chunkedarray` reads a count, then, **for each listed chunk in order, the chunk's fields for all `n` entries**
before the next chunk [V parser/opcode_reader.ts:515-553]. When all fields are inside one chunk, it degenerates to ordinary row-major records.
Both forms occur below; each table says which.

---

## 1. Overview: indexes and the decision rule

| What | Index | Group / file | Count at 950 [C] | Source |
|---|---|---|---|---|
| Sequence ("seq", animation config) | **20** | group `id >> 7`, file `id & 127` | 298 groups, 38,084 sequences (ids 0..38083) | [V constants.ts:13; cache/index.ts:218,237-247; parser/jsondecoders.ts:234] |
| Classic frame ("frames") | **48** | group = frame-group id from the sequence, file = frame id within that group | 33,534 groups (max id 33543) | [V constants.ts:25; parser/jsondecoders.ts:282; 3d/anims/animationframes.ts:96-100] |
| Framemap / framebase ("bases", "skeleton") | **1** | group = framemap id, file 0 (only file) | 5,321 groups (ids 0..5320) | [V constants.ts:2; jsondecoders.ts:225; cache/index.ts:244 (no entry → 1 file per group)] |
| Skeletal animation | **56** | group = skeletal anim id, file 0 (no archive) | 2,936 groups | [V constants.ts:30; jsondecoders.ts:285; parser/filelookup.ts:232-244] |
| Bas / animgroup (idle, walk, run sets) | 2 | group 32 | 4,916 entries | `npcs.md` §4.9 |

`FILES_PER_GROUP[20] = 128` in `packages/rs3-formats/src/archive.ts` already matches.

**Classic or skeletal.** A sequence is skeletal if it has op 25 (`skeletal_animation`), otherwise it is classic if it has op 1 (`frames`).
RSMV checks op 25 first [V 3d/scene/model.ts:141-158] and throws if neither is present [V :159-160].
In the 950 cache the two are mutually exclusive and every sequence has exactly one of them: 34,621 classic, 3,463 skeletal, 0 both, 0 neither [C].

Data flow:

```
classic : seq(20) --op1--> (frameGroup, frameId)[] --> frame(48) --framemap id--> framemap(1).steps --labels--> model vertex bone ids
skeletal: seq(20) --op25--> skeletal anim(56) --framemap id--> framemap(1).skeleton --bone index--> model skin ids/weights
```

---

## 2. Sequence config (index 20)

`[u8 opcode][payload]` records ending with opcode 0, as for other configs. All 38,084 records decode with exactly zero bytes left using this table [C].
Line numbers are in `opcodes/sequences.jsonc`. Meanings beyond RSMV's field name are [I] unless stated.

| Op | Hex | RSMV name | Payload | Seen at 950 [C] | Line | Meaning |
|---|---|---|---|---|---|---|
| 1 | 01 | frames | u16 `n`; then column-major: `n × u16 duration`, `n × u16 frameId`, `n × u16 frameGroup` | 34,621 | 2-11 | classic frame list, §2.1 |
| 2 | 02 | unknown_02 | u16 | 9,785 | 12 | loop offset ("frame step") [I], §2.2 |
| 3 | 03 | unknown_03 | u8 `n`; `n × u8` | 0 | 13 | interleave / label mask [I] |
| 4 | 04 | unknown_04 | flag (true) | 0 | 14 | – |
| 5 | 05 | unknown_05 | u8 | 7,477 | 15 | priority [I] |
| 6 | 06 | equip | u16 (obj) | 5,305 | 16 | held item override, hand 1; 65535 = none [I] |
| 7 | 07 | equip2 | u16 (obj) | 5,510 | 17 | held item override, hand 2; 65535 = none [I] |
| 8 | 08 | unknown_08 | u8 | 1,150 | 18 | max loop count [I] (values 1..255) |
| 9 | 09 | unknown_09 | u8 | 2,898 | 19 | precedence while moving [I] (values 0..3) |
| 10 | 0A | unknown_0A | u8 | 4,372 | 20 | walk-interrupt mode [I] (values 0..2) |
| 11 | 0B | unknown_0B | u8 | 2,637 | 21 | replay mode [I] (values 0..1) |
| 12 | 0C | unknown_0C | u8 `n`; column-major `n × u16`, `n × u16` | 0 | 22-25 | second frame list (chathead?) [I] |
| 13 | 0D | sounds | u16 `n`; `n ×` { u8 `k`; if `k ≠ 0`: u16 default sound, u8 unk, `(k − 1) × u16` variant sounds } | 13,222 | 26-31 | sounds by frame, or by time when skeletal: [audio.md](audio.md) §3. `n` is **not** the frame count in general (equal in only 167 of 11,120 classic cases) [C] |
| 14 | 0E | unknown_0E | flag | 243 | 32 | [U] |
| 15 | 0F | unknown_0F | flag | 26,977 | 33 | [U] (on 808, 819, 824, ...) |
| 16 | 10 | unknown_10 | flag | 6 | 34 | [U] |
| 17 | 11 | unknown_11 | u8 | 0 | 35 | [U] |
| 18 | 12 | unknown_12 | flag | 11,977 | 36 | [U] |
| 19 | 13 | unknown_13 | u16 | 0 | 37 | [U] |
| 20 | 14 | unknown_14 | bytes(5) | 0 | 38 | [U] |
| 22 | 16 | unknown_16 | u8 | 1,112 | 39 | [U] |
| 24 | 18 | unknown_18 | u16 | 3,141 | 40 | [U] |
| 25 | 19 | skeletal_animation | u16 skeletal anim id (index 56) | 3,463 | 41 | §5 |
| 26 | 1A | skeletal_range | u16 start, u16 end | 3,463 | 42 | play range in skeletal time units; `[0, endtime]` in 3,462 of 3,463 [C] |
| 27 | 1B | unknown_1B | u8 | 590 | 43 | [U] (values 254, 255) |
| 112 | 70 | unknown_70 | u16 `n`; column-major `n × u16`, `n × u16` | 8 | 45-47 | [U] |
| 119 | 77 | sound volume | u16 index, u8 volume; once per sound | 8,646 | 48 | [audio.md](audio.md) §3 |
| 120 | 78 | sound rate | u16 index, u16 lowest, u16 highest; once per sound | 8,653 | 49 | [audio.md](audio.md) §3 |
| 249 | F9 | extra | params (`npcs.md` §1) | 728 | 51 | – |

Op 21, 23 and 28-111 do not exist in RSMV's table; an unknown opcode is a decode error [V parser/opcode_reader.ts:117-133].

### 2.1 Frame list (op 1)

For entry `i`: `duration[i]` is the display time of the frame in **20 ms units** (§7), `frameGroup[i]` is the index-48 group and `frameId[i]` the file id inside that group
[V sequences.jsonc:2-11; 3d/anims/animationframes.ts:96-118]. Frame ids are file ids, not positions: groups usually number files from 1 (sometimes 2) [C].

- One sequence may draw frames from **several** frame groups (353 classic sequences at 950, e.g. 2704 uses groups 16657 and 16656) [C].
  RSMV only loads the group of the **first** entry and logs "missing frame" for the rest [V animationframes.ts:96,111-117]. Our decoder must load every distinct group.
- Most common per-frame durations: 3, 4, 2, 5, 1, 6 [C]. Whole-sequence totals range 1..40,079 units [C].
- The order of the list is the play order; ids are not sorted (819 plays 5, 10, 3, 11, ...) [C].

### 2.2 Looping fields [I]

RSMV ignores all of these. The following is the classic client convention, consistent with the observed values:
when the playhead passes the last frame, jump back `op2` frames ("frame step"); stop instead if the result is outside the list or the loop count reaches `op8`.
`op2 ≥ frame count` (3,767 of 9,785 sequences with op 2 [C]) therefore means "do not loop". Without op 2 the client default is to replay from the start [I].
Bas idle/walk sequences such as 808, 819, 18019 carry no op 2 and loop forever [C, I].

---

## 3. Framemap (index 1)

One file per group, group = framemap id. All 5,321 framemaps decode with zero bytes left using this layout [C]. Lines are in `opcodes/framemaps.jsonc`.

| Field | Type | Line | Notes |
|---|---|---|---|
| `count0` | u16 | 2 | if `0xFFFF`, the extended header follows |
| `extHeader` | u8, only if `count0 == 0xFFFF` | 3 | value 5 in all 4 framemaps that use it (incl. framemap 0) [C] |
| `stepCount` | = `count0`, or a following **u16** if `count0 == 0xFFFF` | 4 | |
| steps | column-major × `stepCount`: `u8 type`; `bool unk`; `u16 unkFFFF`; `varu16 labelCount`; then for each step `labelCount × varu16 label` | 4-10 | §3.1. `unk` is 1 in 928 of 423k steps; `unkFFFF` is 0xFFFF in all but one [C] |
| `boneCount` | u16 | 11 | 0 for 5,054 framemaps, > 0 for 267 [C] |
| `skelVersion` | u8 | 12 | 0 without skeleton, 1 for 266, 2 for framemap 0 only [C] |
| skeleton | row-major × `boneCount` records, §3.2 | 13-27 | |
| `boneList` | u16 `n`; `n × u16` | 30 | "most bone ids" per RSMV [V :29]; purpose [U] |
| `foot` | u8 | 32 | always 0 [V :31; C] |

### 3.1 Steps (classic "bases")

Each step is one transform slot with a **type** and a list of **labels**. A label is a vertex-group number: the vertices whose model *vertex bone id* (`models.md` §6.1, flag 0x08) equals the label.

| Type | Name | Values per frame (§4) | RSMV handling |
|---|---|---|---|
| 0 | origin (pivot) | 3 × biassmart (x, y, z offset) | sets the pivot [V animationframes.ts:267-290] |
| 1 | translate | 3 × biassmart | translates labelled vertices [V :291-298] |
| 2 | rotate | 3 × (biassmart, biassmart) | rotates about the pivot [V :299-311] |
| 3 | scale | 3 × biassmart, **128 = 1.0** | scales about the pivot [V :312-322] |
| 5 | alpha: x is how much more transparent, 1/32 of fully (labels are the faces' labels, not the vertices') [I] | 3 × biassmart | ignored by RSMV [V :406-409] |
| 9 | turns billboards: x is 1/16384 of a turn. The labels are billboard groups ([models.md §6.2](models.md)) [I] | 3 × biassmart | ignored |
| 10 | stretches billboards: x width, y height, **128 = 1.0**; labels as for 9 [I] | 3 × biassmart | ignored |
| 4, 6, 8 | [U] | 3 × varu16 | decoded, ignored [V :410-414] |
| 7 | [U] (colour?) [I] | 3 × (varu16, extra value) — see §4.2 | RSMV misreads (one varu16 only) [V :410-414] |

Type 5 in the classic client acts on **face** labels (the model's face bone ids, flag 0x04), not vertex labels [I]. Observed type counts at 950: 0 (135k), 2 (109k), 1 (76k), 3 (57k), 5 (38k), 10 (3.4k), 7 (2.2k), 9 (1.7k), 8 (49), 4 (3) [C].

### 3.2 Skeleton records (only when `boneCount > 0`)

Row-major, one record per bone `b` [V framemaps.jsonc:13-27; C (a column-major reading misaligns: the second parent becomes 0x3F80)]:

| Field | Type | Present |
|---|---|---|
| `parent` | u16, `0xFFFF` = root | always |
| `bindLocal` | 16 × f32 (big-endian), column-major 4×4 (three.js `fromArray` order) | always |
| `unk12` | bytes(12) | always |
| `matrix2` | 16 × f32 | `skelVersion == 2` |
| `x0` u8, `x1` f32, `x2` u8, `x3` u16, `x4` u16, `x5` u16 | | `skelVersion == 2` |

`bindLocal` is the bone's bind transform **relative to its parent**: RSMV decomposes it into the bone's local position/rotation/scale and adds the bone to its parent [V 3d/anims/animationskeletal.ts:184-204].
Example: framemap 5018 bone 0 is the identity; parents are `0xFFFF, 0, 1, 2, 3, 4, 5, 6, 7, 3, ...` (a tree) [C]. Bone ids in a skeletal animation index these records directly (§5).
`matrix2`, `unk12` and the `x*` fields are [U] (`matrix2` may be the inverse bind matrix [I]).

A framemap can carry both classic steps and a skeleton. Framemap 0 (the human base) has 350 steps **and** 206 bones (`skelVersion` 2) [C].

---

## 4. Classic frame (index 48)

### 4.1 Layout

| Field | Type | Notes |
|---|---|---|
| `header` | u8 | always 2 [V opcodes/frames.json:2 ("header_always_2"); C, 25,267 frames] |
| `framemap` | u16 | index-1 group id. All frames in one group share one framemap (848 of 848 groups checked) [C] |
| `flagCount` | u16 | |
| `flags` | `flagCount × u8` | one per framemap step, in step order [V frames.json:4; animationframes.ts:349] |
| `data` | rest of the file | values, consumed in step order [V frames.json:5; animationframes.ts:342-414] |

`flagCount` may be smaller than the step count: missing flags are 0 [V animationframes.ts:349] (808 frame 1: 330 flags for 350 steps [C]).
A few frames have more flags than the framemap has steps (80 flags in our sample, frames of group 660 with framemap 3763, which has 2 steps) [C]; treat the extra flags as [U].

Flag bits: `0x1`, `0x2`, `0x4` = the x, y, z component is present. Bits `0x08` and `0x10` occur (≈39k times in the sample) but carry **no bytes**: frames with them still decode exactly [C].
RSMV logs and ignores them [V animationframes.ts:350-352]. Their meaning is [U].

### 4.2 Value decoding

Decode by walking `steps` in order. For step `s` with flag `f`, for each axis `a ∈ {x=0x1, y=0x2, z=0x4}` in that order:

| Step type | Axis present | Axis absent |
|---|---|---|
| 0, 1, 3 | one biassmart | 0 (types 0, 1); **128** (type 3) |
| 2 | two biassmarts `p, q` → angle `atan2(p, q)` radians | angle 0 |
| 9 | one biassmart | 0 |
| 10 | one biassmart | 128 |
| 4, 5, 6, 8 | one varu16 | 0 |
| 7 | one varu16, then **one more biassmart** (always byte 0x40 = 0 in our sample) | 0 |

[V animationframes.ts:354-414] for all rows except type 7. The type-7 row is [C]: reading one value per axis (as RSMV does) leaves bytes in every frame that uses type 7,
and reading two consumes all of them in 1,000 of 1,000 type-7 frames; the second byte was `0x40` in all 5,764 cases. With this rule, frames in a 1/60 group sample decode exactly
except 8 frames (the framemap-3763 oddity above) [C].

Then convert (RSMV's units) [V animationframes.ts:363-403]:

- **Translate (type 1):** `(x, −y, z)` model units. The y component is **negated**, the same y-down → y-up flip as old RT5 vertex data [V :365; 3d/meshes/rt5model.ts:134].
- **Origin (type 0):** `(x, y, z)` as read, **not** negated (RSMV is inconsistent here; values are usually 0, range −1168..8356 in the sample [C]). Negating y is probably correct [I].
- **Rotate (type 2):** angles `(rx, ry, rz)` in radians, each `atan2(p, q)`; `p` acts as the sine-like and `q` as the cosine-like component. Only the direction matters; `hypot(p, q)` ranges up to ~23k [C].
  RSMV builds the rotation as three.js Euler order `"YXZ"`, i.e. matrix `R = Ry(ry) · Rx(rx) · Rz(rz)` (applied to a point: Z first, then X, then Y) [V :394-395].
  No sign change is applied to the angles despite the y flip of translations [V]; whether that is exact for NXT models is [U] (§10).
- **Scale (type 3):** `value / 128` per axis, absent → 1.0 [V :401-403].

### 4.3 Applying a frame (the classic transform)

State: a pivot `P` (starts at (0,0,0) for each frame [V animationframes.ts:263]) and, per label `L`, the current transform of that vertex group.
Walk the framemap steps in order (all steps, also those with flag 0, which then use the "absent" values above):

1. **Origin (type 0):** `P = offset + centroid`, where `centroid` is the weighted mean of the *current* (already transformed in this frame) rest centres of the step's labels.
   If the labels have no vertices, `P = offset`. [V animationframes.ts:267-290]
2. **Translate (type 1):** for each label, add `t` to its translation, in model space [V :291-298].
3. **Rotate (type 2):** for each label, `M_L ← T(P) · R · T(−P) · M_L` [V :299-311].
4. **Scale (type 3):** for each label, `M_L ← T(P) · S · T(−P) · M_L` [V :312-322].
5. Other types: no geometric effect in RSMV.

All of these are left-multiplied, i.e. applied in **model (world) space**, after what earlier steps did. A vertex `v` with label `L` ends at `M_L · v` (each `M_L` starts as the identity) [I, equivalent to RSMV's bake].

**Label → vertex binding.** A step label `L` selects the vertices whose model vertex-bone id is `L` (the raw id from model flag 0x08). RSMV shifts all ids by one (`0xFFFF → 0`, otherwise `id + 1`) to reserve bone 0 as
a static root, and accordingly looks label `L` up as bone `L + 1` [V 3d/meshes/rt7model.ts:68-80; animationframes.ts:272-273,293,306,317]. Vertices with id 0xFFFF never move.
Labels with no vertices in the model are harmless (zero weight) [V :274-280].

**Centroid weighting.** RSMV's "bone centre" for label `L` is the mean position of its vertices, but it iterates over the **index buffer**, so a vertex counts once per triangle corner that uses it
[V rt7model.ts:14-39]. The classic client most likely averages each vertex once [I]; the difference is a small pivot shift.
Because every step is affine, the mean of transformed vertices equals the transformed mean, so tracking only the centres (as RSMV does) is exact [I].

### 4.4 Interpolation and timing

- Frame `i` starts at `sum(duration[0..i−1]) × 20 ms` [V animationframes.ts:110-114].
- RSMV appends a copy of frame 0 at the end time so the loop interpolates back to the start [V :102-123].
- Between keys, RSMV interpolates each label's decomposed matrix: position and scale linearly, rotation by quaternion slerp (three.js defaults for the tracks of §6.1) [V :169-172; I].
  The real client may instead hold each frame or tween only some sequences [I; U].

---

## 5. Skeletal animation (index 56)

One file per group, group = skeletal anim id. All 2,936 decode with zero bytes left [C]. Lines are in `opcodes/skeletalanim.jsonc`.

| Field | Type | Line | Notes |
|---|---|---|---|
| `header` | u8 | 2 | 1 in all 2,936 [C] |
| `framemap` | u16 | 3 | index-1 id; always one **with** a skeleton [C] |
| `endTime` | u32 | 4 | animation length in time units (§7) |
| `unk0` | u8 | 5 | 0 (one file has 1) [C] |
| `trackCount` | u16 | 6 | |
| tracks | `trackCount ×` record below (row-major) | 6-23 | |

Track record:

| Field | Type | Line | Meaning |
|---|---|---|---|
| `unkKind` | u8 | 9 | 1 for 99.9 %; 2, 3, 4 occur (4 together with type 16) [C]. [U] |
| `bone` | biassmart | 10 | index into the framemap skeleton (§3.2). 1,256 tracks name a bone ≥ `boneCount` [C]; RSMV would create a dangling track [I] |
| `type` | u8 | 12 | 1-3 rotate x/y/z, 4-6 translate x/y/z, 7-9 scale x/y/z, 10-16 [U] [V animationskeletal.ts:270-292] |
| `keyCount` | u16 | 13 | |
| `curveKind` | u8 | 16 | 0 with rotation, 1 with translation, 3 with scale (RSMV comment) [V :14-15]; seen 0, 1, 3 [C] |
| `unk16` | u16 | 17 | 0 always [C] |
| `unkBool` | u8 | 18 | 0 or 1 [C]; [U] |
| keys | `keyCount × { u16 time; 5 × f32 v }` | 19-22 | §5.1 |

### 5.1 Keys and curves

Each key is `time` plus five floats `v0..v4`: `v0` = value at `time`; `(v1, v2)` = outgoing handle (Δtime, Δvalue); `(v3, v4)` = incoming handle (Δtime, Δvalue) [V animationskeletal.ts:26-46].
Segment from key `k` (time `t0`, value `x0`) to key `k+1` (`t3`, `x3`) is a cubic Bézier in (time, value):

```
time  control points: t0,  t0 + v1(k),  t3 − v3(·),  t3
value control points: x0,  x0 + v2(k),  x3 − v4(·),  x3
```

To sample at time `t`: solve the time cubic for its parameter `s ∈ [0, 1]`, then evaluate the value cubic at `s` [V :40-42,90-171].
RSMV takes the incoming handle `(v3, v4)` from key `k` (the left key) [V :37-38]; the natural reading is key `k+1`'s own incoming handle [I]. This matters only when they differ.
Handles come in two flavours: long absolute ones (anim 39: `(462, 0)` = the whole segment, flat) and unit-length directions (anim 2184: `(0.998, 0.059)`) [C]. Whether the second kind must be
scaled by the segment length is [U].

**Sentinel keys.** A key with `time = 0xFFFF` occurs as the **first** key of about half of all tracks (1.55 M of 2.92 M), and 231 times elsewhere [C]. It never brackets a sample time in RSMV's search, so RSMV effectively skips it [I].
Treat it as "no key" (or a pre-roll value) [I]. Apart from sentinels, key times are ascending except in 5,638 tracks [C] ([U]).

Rotation values are **radians**; RSMV composes x/y/z of one bone with Euler order `"YXZ"` like classic frames [V :372-377]. Translation is in model units, scale is a plain factor (absent axis → 1) [V :316].
Missing axes default to 0 (rotate, translate) or 1 (scale) [V :316,353-355]. The highest key time equals `endTime` in 2,836 of 2,936 files [C].

### 5.2 Binding to the model

- Skeleton: build bones from the framemap skeleton (§3.2): local bind = `bindLocal`, parent = `parent`. Root bones additionally get a z mirror, `bindLocal · Scale(1, 1, −1)` [V animationskeletal.ts:183-196].
  The inverse bind matrices are computed from this bind pose [V :208-214].
- Vertices: the model **skin** (flag 0x20, up to 4 (bone, weight) pairs per vertex, weight/255) gives the influences. The skin bone id indexes the framemap skeleton bone directly; `0xFFFF → 0`
  [V 3d/meshes/rt7model.ts:131-156,216-235; animationskeletal.ts:218-223]. Whether the id should be offset by one is open (`models.md` §7 item 6).
- Animated tracks **replace** the bone's local translation / rotation / scale (they are absolute local values, not deltas on the bind pose) [V animationskeletal.ts:360-377].
  For bone 0, RSMV negates the z scale to keep the root mirror [V :363-367].
- Track types 10-16 are ignored [V :284-291].

---

## 6. What RSMV builds in three.js (math only)

### 6.1 Classic ("baked")

Skeleton [V animationframes.ts:40-87]: bone 0 is a static root at the origin. For each label bone `i = 1 .. boneCount−1` (`boneCount = max vertex bone id + 2`):
a parent `root_i` placed at the label's rest centre, with a child `bone_i`. Vertices skin to `bone_i` with weight 1 on the single vertex-bone id. Inverse binds come from this rest pose.

Clip [V :130-179,233-326]:

1. For each key frame, run §4.3 and keep, per label bone, the full 4×4 matrix "`M_L` applied to a bone that rests at the centre": `M_L · T(centre_L)`.
2. Decompose each matrix into translation, rotation, scale; write them as `root_i.position/quaternion/scale` tracks. `bone_i.quaternion` stays identity.
   Shear (from non-uniform scale after rotation) is lost in this decomposition [V :182-231].
3. Key times as §4.4. Bone 0 gets no track; label bones beyond the model's bone count are skipped [V :146-154].

`animationframestoskeletal.ts` tries to rebuild a real bone hierarchy from the step graph and is unused by RSMV [V animationframestoskeletal.ts:12-28]. Its header lists why that is not always possible:
global-frame non-uniform scale (skew), pivots offset in global frame, pivots averaged over several parents (a graph, not a tree). 

**What we do.** The worker bakes both kinds like §4.3 into matrices: per keyframe one 3×4 matrix for each label or bone the model uses, then what its labels
fade (`animBake.ts`). They lie in one float picture on the card (`PoseTexture`), and the vertex shader mixes two keyframes and moves the points (`actorGlsl` in `poses.ts`).
So the same model is drawn once for all who wear it, each with its own pose, and the CPU only says where everybody stands. `posePoints` does the same on the CPU,
for what is under the mouse.

### 6.2 Skeletal

Skeleton as §5.2, bones named `bone_<index>`. For each (bone, kind) group of tracks, RSMV samples the three axis curves **every 5 time units** from 0 up to (excluding) the last key time,
at seconds `t × 0.020`, and emits `position` (translate), `scale`, or `quaternion` (rotate, Euler YXZ → quaternion) tracks; three.js then interpolates linearly/slerp between samples
[V animationskeletal.ts:259-383]. A native renderer can evaluate the Bézier directly instead [I].

A model gets either a baked or a skeletal skeleton, never both; RSMV refuses to mix them on one mesh [V 3d/scene/model.ts:145-157].

---

## 7. Time units

- Classic durations: RSMV multiplies by **0.020 s** [V animationframes.ts:113]; one unit is a 20 ms client cycle (50 Hz) [I, outside knowledge].
- Skeletal key times, `endTime` and op 26 are also multiplied by 0.020 s [V animationskeletal.ts:359]. Same unit [I].
- Sanity check [C]: human idle 808 = 120 units = 2.4 s; human walk 819 = 40 units = 0.8 s; player walk 18020 = 48 units = 0.96 s; duck walk (skeletal 2184) = 30 units = 0.6 s (one 600 ms game tick).
  All plausible for 20 ms units; 600 ms game ticks would make walk cycles 24-29 s.

---

## 8. Bas and "no animation"

Bas op 1 holds `idle` and `walk` as `animid` = varu32 [`npcs.md` §4.9]. The value **32767** (0x7FFF, the largest 2-byte varu32) appears where no animation is wanted:
the player bas 2699 idle, Guard/Chicken/Duck/Giant rat idles, and the Chicken **walk** [C]. It is almost certainly the "null" encoding (−1) [I].
Note that sequence 32767 *does* exist (skeletal anim 299, 22 bones, flat 120-unit curves) [C]; resolving 32767 literally would play an unrelated animation.
For bas 2699 the real idle comes from `idleVariations` (op 0x34): 18019 (weight 80) and 196 (weight 20) [C]. RSMV starts the first variation as the default idle
[V 3d/scene/index.ts:253-257] and hard-codes bas 2699 for players [V 3d/scene/avatar.ts:290].

---

## 9. Evidence (build 950 cache, our own decoder)

Decoders written from this spec (scratch scripts, not in the repo) were run against the local cache service.

Whole-cache checks:

| Check | Result |
|---|---|
| Sequences (index 20) decoded with §2 table | 38,084 / 38,084, 0 errors, 0 leftover bytes |
| Classic / skeletal / both / neither | 34,621 / 3,463 / 0 / 0 |
| Framemaps (index 1) with §3 layout | 5,321 / 5,321 exact; 267 with skeleton |
| Skeletal anims (index 56) with §5 layout | 2,936 / 2,936 exact; all point at a skeleton framemap |
| Classic frames, 848 groups (every 40th classic sequence) | header 2 in all 25,267 frames; one framemap per group |
| Same frames, RSMV value rules | 24,660 exact, 607 with leftover bytes; all leftovers involve type 7 (or framemap 3763) |
| Same, with type 7 = two values per axis | all exact except 8 frames of framemap 3763 |
| op 26 vs anim `endTime` | `[0, endTime]` in 3,462 / 3,463 (exception: seq 33631 `[1, 200]` vs endTime 65736) |

Sequences:

| Seq | Used by | Kind | Frames / anim | Frame group(s) | Total | Framemap |
|---|---|---|---|---|---|---|
| 808 | idle of bas 4 (Man 1, Woman 4) and bas 1426 (Hans 0) | classic | 24 frames, each 5 | 9667 (files 1-24) | 120 = 2.4 s | 0 |
| 819 | walk of bas 4 / 1426 | classic | 16 frames (3,2,3,2,...) | 9629 (files 1-16) | 40 = 0.8 s | 0 |
| 824 | (old human run) | classic | 24 frames | 9612 | 36 | 0 |
| 18019 | player bas 2699 idle variation (w 80) | classic | 16 | 11546 | 90 | 0 |
| 196 | player bas 2699 idle variation (w 20) | classic | 16 | 16445 (files 2-17) | 90 | 0 |
| 18020 | player bas 2699 walk | classic | 16 × 3 | 11562 | 48 | 0 |
| 18021 | player bas 2699 run (op 6) | classic | 16 | 11550 | 40 | 0 |
| 18057 | Guard (9) walk, bas 2701 | classic | 16 | 11551 | 48 | – |
| 23781 / 23789 | Banker (44) idle / walk, bas 3180 | classic | 13 / 8 | 24696 / 24698 | 79 / 32 | – |
| 2704 / 2703 | Rat (47) idle / walk, bas 101 | classic | 127 / 6 | 16657 + 16656 / 16659 | 290 / 6 | 326 (69 steps, no skeleton) |
| 6186 / 6187 | Goblin (3264) idle / walk, bas 87 | classic | 70 / 16 | 3384 / 3382 | 280 / 48 | – |
| 171 / 168 | Imp (708), bas 130 | classic | 39 / 18 | 16266 / 16247 | 241 / 32 | – |
| 32197 / 32204 | Cow (81) idle / walk, bas 4289 | skeletal | anim 39 / 42 | – | 462 / 47 | 4956 (68 bones, 273 steps) |
| 36755 | Duck (46) walk, bas 4801 | skeletal | anim 2184 | – | 30 | 5281 (90 bones, 2 steps) |
| 33925 | Giant rat (86) walk, bas 4519 | skeletal | anim 900 | – | – | – |
| 32767 | "null" placeholder (§8) | skeletal | anim 299 | – | 120 | 5018 (22 bones) |

Framemap 0 (human): 350 steps (types 0:109, 1:54, 2:105, 3:32, 5:18, 7:15, 9:8, 10:9), extended header 5, 206 skeleton bones with `skelVersion` 2, 109 entries in `boneList`.
Its first steps: origin over labels {0, 245}; translate and rotate over the same 300+ labels (whole body); origin {3, 2}; rotate over 25 labels; ...

Bas idle kinds over all 4,916 bas entries: 4,207 classic, 709 skeletal (counting 32767 as skeletal; most of those are the placeholder) [C].

---

## 10. Open questions

1. **Type 7 payload** and meaning: two values per axis fits the data; the second has always been 0. Semantics (colour/HSL?) [U]. Types 4, 6, 8 meanings [U]; type 5 is likely face transparency [I].
2. **Flag bits 0x08 / 0x10** in classic frames carry no bytes; meaning [U] (interpolation mode? "absolute" vs "relative"?).
3. **Rotation sign with the y flip.** Translations are y-negated, rotations are not, and the origin offset is not. RSMV's choice is visible-correct for the cases its authors tested; verify on an asymmetric
   animation (e.g. a one-arm wave) before trusting it [U].
4. **Classic interpolation.** Whether the 950 client tweens classic frames and how (per label matrix, per raw value?) [U].
5. **Skeletal handles.** Whether the incoming handle belongs to the right key (RSMV uses the left one) and whether unit-length handles are directions to be scaled [U]. Meaning of track `unkKind`, `unkBool`,
   types 10-16 and of the `0xFFFF` sentinel key [U].
6. **Skin id offset** (+1 or not) for skeletal binding, shared with `models.md` [U].
7. **Framemap fields** `unk` bool, `unkFFFF`, `extHeader`, `unk12`, `matrix2`, `x0..x5`, `boneList` [U].
8. **Sequence ops** 2, 5, 8-11 have only classic-client meanings [I]; 14-27 (except 25, 26) and 112-120 are [U]. Op 13 entry count is not the frame count; its indexing [U].
9. **Frames with more flags than steps** (framemap 3763, group 660): [U].
10. **Bas value 32767** as null is inferred from usage; confirm against the client's varu32 reader [I].
