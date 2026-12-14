# ADR-0011: The whole cache in one download

Date: 2026-12-14 · Status: accepted (asked for by OpenRS2) · Changes decision 4 of [ADR-0010](0010-cache-from-the-local-install.md)

## Context

Without a RuneScape install the first start asked the OpenRS2 archive for some 27,000 small files, and for more while playing. Asked whether that is all right for a public project, the people of the archive answered: simply download the full cache in one go.

## Decision

1. Without an install `npm start` asks for nothing. It names the two ways, install RuneScape or `npm run cache`, and stops.
2. `npm run cache` streams OpenRS2's `flat-file.tar.gz` of cache 2798 once, checks each group as always and keeps what we read. The tarball itself is never on the disk. It also takes a tarball that somebody has already.
3. Single groups are asked for only to fill gaps, beside an install or after a whole download, and at most 2,000 in a run. If more are missing nothing is asked for, and it points to `npm run cache`.
4. A whole download is kept in **packs**: for each index one file of groups and one that says where they are. Groups from the install or asked for one by one stay files of their own, and go first. A mirror from before works as it did.

## Consequences

- A player without RuneScape downloads 25.9 GB to use a part of it, and needs 17 GB of room. That is the archive's wish, and the reason to advise an installed RuneScape.
- The archive can't resume a download. What came before it broke is kept, but the next one starts at the beginning.
- `RS3_OPENRS2_URL` with another host (a stand-in, for tests) has no limit and needs no install.

Numbers and format: [CACHE.md](../CACHE.md#without-a-runescape-install-npm-run-cache).
