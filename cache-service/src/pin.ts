/**
 * The single RS3 cache this project develops against (docs/CACHE.md, ADR-0010): the cache of the owner's own
 * RuneScape install as it was on one day. Changing it is a deliberate, documented step; nothing follows game updates.
 */
export const PINNED_CACHE = {
  source: "jagex-install",
  /** the day of the snapshot: names its folder under .local/cache and travels in `hello` */
  id: 20261212,
  scope: "runescape",
  language: "en",
  build: { major: 952, minor: 1 },
  /** newest reference table in it */
  timestamp: "2026-12-10T16:54:42Z",
  indexes: 41,
  groups: 535233,
  /** sha256 of the master index we make for a snapshot (snapshot.ts) */
  masterIndexSha256: "4f93ff8b0de615c2ab7b177f092628bc4587875f06330ba454e8b87625b92647",
  /** OpenRS2 cache asked for what the install does not have, and for everything without an install: its reference tables are the same 41 as ours */
  openrs2Fallback: 2798,
  /** the 41 indexes: OpenRS2's cache has tables of others too, which an install does not have */
  tables: [1, 2, 3, 5, 8, 10, 12, 13, 14, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 27, 28, 29, 40, 41, 42, 47, 48, 49, 52, 54, 55, 56, 57, 58, 59, 60, 61, 62, 65, 66, 67],
} as const;

/** Of these 41, what nothing here ever reads (docs/CACHE.md): the textures as phones want them, twice. A download leaves them out. */
export const UNUSED_INDEXES: readonly number[] = [54, 55];
/** The fallback in one file, and how much of it is ours to keep, as the tables say. */
export const WHOLE_CACHE = { file: "flat-file.tar.gz", bytes: 25_884_412_463, keptGroups: 453_982, keptBytes: 16_098_127_543 } as const;

const ARCHIVE = "https://archive.openrs2.org";
/** `RS3_OPENRS2_URL` names another server with the same addresses, e.g. one for tests. */
export const OPENRS2_ENDPOINT = process.env.RS3_OPENRS2_URL ?? ARCHIVE;
/**
 * How many single groups one run may ask for. The people of the archive want the whole cache to be fetched in one go
 * (asked in December 2026), so this is for gaps. A stand-in of one's own has no limit.
 */
export const MOST_SINGLE_GROUPS = 2000;
export const isStandIn = new URL(OPENRS2_ENDPOINT).hostname !== new URL(ARCHIVE).hostname;
