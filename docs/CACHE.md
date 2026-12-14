# RS3 cache

## Pinned revision

| Field | Value |
|---|---|
| Source | the owner's RuneScape install, `C:\ProgramData\Jagex\RuneScape` (elsewhere: env `RS3_JAGEX_DIR`), as it was on 2026-12-12 ([ADR-0010](adr/0010-cache-from-the-local-install.md)) |
| Pin id | **20261212**, the day of the snapshot |
| Build | **952.1**, live, language en; newest table of 2026-12-10 |
| Size | 41 indexes, 535,233 groups |
| Master index | made by us for the snapshot; its sha256 is enforced by `GroupStore` |
| Fallback | OpenRS2 `runescape` **2798**: its 41 tables are the same, so it has every group of the pin. For all of it in one download (`npm run cache`), and for single groups that an install lacks ([ADR-0011](adr/0011-whole-cache-in-one-download.md)). Env `RS3_OPENRS2_URL`: another address than archive.openrs2.org, for tests |
| Earlier pins | OpenRS2 2787 until 2026-12-12, 2691 (build 950.1) until 2026-12-08 |

Pinned in code: [`cache-service/src/pin.ts`](../cache-service/src/pin.ts). Not in the install: PNG textures (53, not used by us), mobile textures (54, 55), and the parts of sounds (14) and music (40) that were never played.

### With a RuneScape of another day

The first start gets the 41 tables from OpenRS2, checks each against the pin, takes every group that is still the same from the install, and asks OpenRS2 for the rest one by one. Measured on 2026-12-14 with an install that had updated since the pin: 319 requests, 8.5 MB, 26 seconds. 117 of the 2,658 groups in `NEEDED` (`gameData.ts`) were missing or newer, and some 160 of the interfaces and scripts that the first page needs. That install had every model, texture, map and animation, but only 2.5% of the sounds (14) and the music (40): those come while playing.

A run asks for at most 2,000 single groups (`MOST_SINGLE_GROUPS` in `pin.ts`). If more are missing at the start, nothing is asked for and it points to `npm run cache`. If the 2,000 are used up while playing, it says so once; what is missing then is not drawn or heard until the next start. Music uses them up: a track has some 32 pieces, so about 60 new tracks. `npm run cache` gets all of it.

### Without a RuneScape install: npm run cache

`npm start` asks for nothing then: it says what the two ways are and stops. `npm run cache` (`cache-service/src/download.ts`) fetches all of OpenRS2's cache 2798 in one go, as the people of the archive asked. `npm run cache -- <path>` takes a tarball that is already here, gzipped or not.

| | |
|---|---|
| Address | `/caches/runescape/2798/flat-file.tar.gz`, the only form of the whole that the archive has for it |
| Content | 575,963 groups, 25,884,412,463 bytes; the file itself has 25,721,819,506 |
| Kept | 39 of our 41 tables: 453,982 groups, 16.1 GB. It asks for 17.1 GB of free room |
| Passed over | 54 (5.6 GB) and 55 (1.8 GB), the textures as phones want them, and the archives that are not in the pin, such as 53 (PNG textures). No code of ours reads them: the only textures asked for are index 52 (`Index.TexturesDds`, in `squareData.ts`). They cross the network all the same |
| Time | 35 minutes at 100 Mbit/s. In a look at the real thing on 2026-12-14 (95 MB, then stopped) it gave 5.3 MB/s, which makes 80 minutes |

[C] The format, from those 95 MB: plain ustar with short names, `cache/<archive>/<group>.dat`, each with its two byte version behind it. First `cache/255/`, the reference tables, then the archives and groups in order of number; a folder has an entry too. No length is announced and it can't be resumed. Later the whole file was read through by `npm run cache -- <path>`: all 453,982 groups that we keep are in it and had the right checksum. That took some 80 seconds and at most 570 MB of memory.

Because the tables come first, each group can be checked as it comes. A connection that breaks, Ctrl+C or a killed process leaves what came: the next run reads what is here (about as fast as the disk), adds only what is missing, and replaces what is damaged. When 2,000 groups or fewer are missing it asks for those one by one instead of for everything again. Damaged or missing tables (`255/`), as a power cut can leave them, are taken from the front of the given file, or asked for as 41 small files; `npm start` does the latter too when the download had got to its end. When the disk gets full, what could not be written counts as missing. The small indexes that the server needs come last, so a download that broke off is mostly no good for playing; then `npm start` says that it has to be run again.

**Packs.** The download goes into `.local/cache/<pin id>/packs`: `<index>.pack` has the groups one after another, `<index>.index` 16 bytes for each: group, length, two unused bytes, position (u48). Both only grow; a later entry goes before an earlier one. The file `complete` says that a download got to its end. Measured with 45,000 groups (models, scripts, animations; 288 MB) on NTFS:

| | a file each | packs |
|---|---|---|
| writing | 27 s as `GroupStore` does it, 10 s at best | 0.2 s |
| reading all, in any order | 19 to 21 s; 6 to 7 s with 32 at once | 0.5 s |
| room | 412 MB in blocks of 4 KB, and about 45 MB for the file table | 289 MB |

### Moving the pin

1. Let the game update itself, play what you want to capture, then close it.
2. Set the new day as `id` in `pin.ts` (and the build, if it changed). `readSnapshot` in `cache-service/src/snapshot.ts` gives the master index's sha256 and the tables to count. Put the sha256 of each table in `tables`, and as `openrs2Fallback` an archive of OpenRS2 with the same ones (newer ones have more of them). With the new sha256 in place, the next start writes the snapshot.
3. `node cache-service/src/mirror.ts <old id>` copies the small indexes, the pictures and sounds of the films of pictures, and everything the old mirror had been used for. It ends with what is not available.
4. `npm test`. Content counts in the tests that change are content changes: check each one, update it, and note it below.

### The install's own format

[C] All of this is checked by `cache-service/test/jagexCache.test.ts` and by mirroring 58,884 groups.

- One SQLite file per index, `js5-<index>.jcache`. Table `cache` has a row per group (`KEY`, `DATA`, `VERSION`, `CRC`), table `cache_index` the reference table.
- `DATA` is packed again as `ZLB`, so the CRC of the original container cannot be checked. The reference table's CRC of the unpacked content can, and that is what we check. The stored `CRC` column is the real one plus 1.
- Groups with several files are rearranged: a byte 1, a u32 offset for each file and one for the end, then the files. `toJs5Layout` puts them back in the JS5 arrangement, after which the CRC fits. Animation frames (index 48) were split into three chunks, which the tables do not tell: the first 5 bytes, then as many as the u16 at offset 3 says, then the rest.

## Service

The game server serves the cache to the client itself, so `npm start` is all the game needs. `npm run cache:serve` starts the same service on its own at http://127.0.0.1:8190 (env: `RS3_CACHE_PORT`, `RS3_CACHE_DIR`, `RS3_CACHE_OFFLINE=1`).

- `GET /js5/meta` returns the pin and the store stats.
- `GET /js5/{major}/{minor}?decoded=1&pin={id}` returns the decompressed group (gzip on the wire). Each group is
  decompressed once and kept as `.local/cache/<pin>/decoded/<major>/<minor>.gz`. The first time costs little: only models
  are LZMA, and our own decoder (`lzma.ts`) takes about 0.8 ms for one. `node cache-service/src/warmDecoded.ts` decodes the
  whole mirrored working set ahead of time.
- `GET /js5/{major}/{minor},{minor},..?decoded=1` returns up to 200 groups in one answer, arranged as for `all` below.
  `CacheClient` asks that way for everything wanted at about the same time: a map square needs some 1,200 groups, and a request
  for each took most of the loading time. On the same machine such an answer is not packed, as that takes longer than sending it.
- Answers are read as they go out: about 1 MB of groups while the MB before is on its way, and a whole index from its file. 200
  big textures are 211 MB; twelve such answers to someone who reads nothing cost 3.9 GB before and cost 90 MB now, at the same speed.
- Responses whose URL names the current pin are cached by the browser as immutable; others are `no-cache`.
- In a browser on another computer, `CacheClient` also keeps every group it read in IndexedDB (`groupCache.ts`), checked
  against the reference table and shared by the page and its workers: what is asked for together differs each time, so the
  browser's own cache hardly helps. A first visit to Lumbridge takes about 180 MB, a later one almost nothing. The groups
  of another pin are deleted. On the computer the game runs on it would gain nothing and is off.
- `GET /js5/{major}/{minor}` returns the raw JS5 container, CRC-verified and `immutable`-cacheable.
- `GET /js5/{major}/{minor}?decoded=1` returns the decompressed group payload, still the RS3 native archive bytes, gzip on the wire. This is what browsers use, so they need no bzip2 or LZMA (ADR-0004).
- `GET /js5/{major}/all?decoded=1` returns all groups of a small index in one answer: per group its id and length (u32 each), then its data. The interface reads its scripts and settings that way instead of with thousands of requests. The server makes these answers when it starts for the first time with a cache, which takes a few seconds.

`GroupStore` (`cache-service/src/store.ts`) checks a bounded in-memory LRU (64 MB), then the disk mirror `.local/cache/<pin id>/{major}/{minor}.dat`, then the packs of a whole download, then the install, then, for gaps only, OpenRS2 `…/archives/{major}/groups/{minor}.dat`. Remote fetches run at most 6 at a time with 4 attempts and exponential backoff. Concurrent requests for one group are deduplicated. Every disk or network read is checked:
- 255.255 against the pinned sha256;
- 255.x against the master index CRC;
- each group against its reference-table CRC. The CRC covers the container, without the optional 2-byte version trailer. Groups from the install are checked by the CRC of their content.
A corrupt mirror entry is deleted and fetched again; one in a pack counts as missing, and at the start the server checks those that it needs itself. A damaged table makes it write all tables anew. When nothing may be asked for (see above) it is a `NeedsFilesError` (HTTP 503). An upstream mismatch is an `IntegrityError` (HTTP 502). Missing data is a `CacheNotFoundError` (HTTP 404). Nothing is guessed.

Browsers never download the whole cache. Rendering Lumbridge square 50,50 needed 1,257 groups (37.5 MB), and the disk mirror stayed at 39 MB.

## Formats verified so far (950.1; all decoders re-checked on 952.1)

| Item | Finding | Label |
|---|---|---|
| Master index 255.255 | bzip2 container. Payload: u8 count (67), then 80-byte entries: crc u32, version u32, group count u32, size u32, whirlpool[64]. Followed by an RSA-signed trailer, which is not parsed. | verified (CRCs of 255.x match) |
| Reference tables 255.x | format 7, flags 0x0C (lengths + uncompressed CRCs), smart32 counts. Our parser consumes them exactly. 255.47 (models) is LZMA. | verified (archives 2, 5, 18, 26, 47) |
| Containers | types 0–3 plus `ZLB\x01` zlib. JS5 LZMA = 5 props + raw stream; uncompressed size comes from the container header. | verified for bzip2, gzip, lzma; ZLB untested |
| Group counts | 950.1: configs(2): 39, mapsquares(5): 8,675, npcs(18): 257, materials(26): 1, models(47): 145,735. 952.1: models(47): 147,590 | verified |
| 950.1 → 952.1 | Every decoder sweep passes unchanged (exact-length NPC, item, loc, sequence, map element, material, model, environment and skybox decodes). Content changes seen in our snapshots: items 63,414 → 64,497; map elements 5,812 → 6,023; bronze armour re-modelled (items.md §7); Lumbridge 50,50 has 14 fewer locs (5,149 → 5,135; 2 fewer blocked level-0 tiles) | verified (tests, 2026-12-08) |
| 2787 → 20261212 (both 952.1) | Content changes in our snapshots: items 64,497 → 64,550; map elements 6,023 → 6,032; interfaces 1,898 → 1,901; models 147,590 → 147,618 | verified (tests, 2026-12-12) |
| Map squares (index 5) | group id = `z * 128 + x` (RSMV `utils.ts:495 packMapsquare`). Files: 0 locations, 3 tiles, 4 water tiles, 5 NXT tiles (build ≥ 861), 6 environment (RSMV `constants.ts:114`). Not XTEA-encrypted. | verified by reading RSMV source; exercised by the experiment (square 50,50 = group 6450) |

## Fixtures

The cache can't be committed, so fixtures are recorded as `(major, minor, crc)` triples plus derived JSON outputs. The tests run against the mirror when it is present and are skipped otherwise. The first fixture is the master index and the 255.47 reference table (`cache-service/test/store.test.ts`). The next ones are map square 50,50 files, a loc, an NPC, an obj, an RT7 model and a material, each compared against RSMV's decoded JSON.

