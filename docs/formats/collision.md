# RS3 collision for the TSPS server

How the pinned RS3 cache becomes TSPS collision flags. The implementation is `packages/rs3-collision` (provider) plus `patches/tsps/0002` (`RegionManager.applyRs3Region`).
Labels: **V** = verified (in code, data or a live test), **I** = inferred.

## Inputs per 64×64 region (TSPS region id = `regionX << 8 | regionY`, RS3 square = the same x, y)

| Input | Source | Notes |
|---|---|---|
| Tile flags, 4 levels | map square file 5 (NXT tiles), [terrain.md](terrain.md) §1.2 | 66×66 grid; only the inner 64×64 is used |
| Placements | map square file 0, [locs.md](locs.md) §1 | — |
| Loc configs | index 16, **raw** (not morphed) config | as in the OSRS client and RSMV (locs.md §3.5) |

## Tile flags → TSPS

| RS3 NXT flag | TSPS | Rule |
|---|---|---|
| 2 blocking | `BLOCKED_TILE` 0x200000 | plane = level − 1 if level-1 bridge flag (4) is set on that column, dropped if < 0 (same as the OSRS settings path) **V** (code) |
| 4 bridge (level 1) | plane shift for tiles and locs | **V** (code) |
| 8 roofed | `Region.roofTiles` bit `(z<<12)\|(x<<6)\|y` | stored per level, not shifted (as TSPS does) **V** (code) |
| 16 water (level 0) | `Region.waterTiles` bit `x<<6\|y` | TSPS uses OSRS overlay ids for this; RS3 has an explicit flag **V** (code) |

## Loc configs → TSPS clipping

TSPS's OSRS semantics (`ObjectDefinition`: `clipType`, `blocksProjectile`) map one to one onto the same RS3 opcodes:

| RS3 | Meaning | TSPS equivalent |
|---|---|---|
| op 17 (walkable) | no movement or projectile blocking | `clipType = 0` → `solid = false`, `impenetrable = false` **I** (same opcode in OSRS) |
| op 18 | does not block line of sight | `impenetrable = false` **I** |
| op 27 | ground decoration blocks | `clipType = 1` → `clippedDecoration` **I** |
| op 14/15 | width/length | `sizeX/sizeY`, swapped by TSPS on odd rotations **V** |

Applied exactly like `RegionManager.addObjectClipping`:
- type 22 → 0x40000 if `clippedDecoration`;
- types 9–11 → `addClippingForSolidObject(x, y, plane, w, l, impenetrable)`;
- types 0–3 → `addClippingForVariableObject(x, y, plane, type, rotation, impenetrable)`;
- types 4–8 (wall decoration) and 12–21 (roofs) → nothing.

Rotation and type numbering are the same as OSRS (locs.md §2.3). **V**: the barrel/wall/railing positions in the test match the rendered RS3 scene.

## Host integration

- The provider is synchronous: it reads the local mirror (CRC-checked, master-index sha256 pinned). If the mirror lacks groups, `region()` returns `undefined`. TSPS then uses OSRS data for that region while the provider prefetches the groups through `GroupStore`, after which TSPS reloads the region (`RegionManager.reloadRegion`).
- `null` means RS3 has no such square; TSPS keeps OSRS data there. A region without an OSRS map file is never created by TSPS (its `Region` objects come from `CacheMaps`), so RS3-only areas are not loaded yet.
- OSRS `MapObject`s are **not** created in RS3-clipped regions: their ids are OSRS ids, and content plugins key on them. Doors, trees, banks and other OSRS content are therefore absent there. Runtime objects spawned by plugins still clip.

## Evidence (2026-12-07)

The headless walk suite (of the fork, no longer here) ran on the same server build with and without `RS3_COLLISION_MODULE`:

| Case | OSRS collision | RS3 collision |
|---|---|---|
| (3222,3218) → barrel tile (3228,3216) | 3228,3217 | 3228,3215 |
| (3222,3218) → barrel tile (3226,3212) | 3226,3211 | 3225,3212 |
| (3222,3218) → castle interior (3212,3218) | 3213,3218 | 3213,3218 |
| (3222,3218) → river (3250,3218) | 3248,3217 | 3250,3217 (on the RS3 bridge deck between railing walls) |
| (3222,3218) → courtyard (3222,3230) | 3222,3230 | 3222,3230 |

Live check: in the browser client (`?rs3=1`), a click at RS3 tile (3243,3216) moved the player server-side to exactly (3243,3216).
