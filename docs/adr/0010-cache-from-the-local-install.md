# ADR-0010: Take the cache from the local RuneScape install

Date: 2026-12-12 · Status: accepted (project owner decision) · Replaces decisions 1 and 2 of ADR-0007

## Context

Our captures are recorded with the owner's own RuneScape install. OpenRS2's copy of the same build (2787) was made days earlier, and the game changes content within a build: between the two, 53 scripts, 23 map squares, 3 interfaces and 28 models were added or changed, the new tutorial island among them. The install has exactly what the captures were made with.

## Decision

1. The pin is a **snapshot** of the install's cache, named after its day: 20261212, build 952.1. A snapshot is the set of reference tables of that day with a master index we make for it. It never changes.
2. The install is only read, never written.
3. Groups are checked against the snapshot's tables. A game update therefore cannot mix newer content in: a changed group no longer fits and is looked for elsewhere.
4. What the install does not have is fetched from OpenRS2, under the same checks (2787 at first; since 2026-12-14 2798, whose tables are the same as the snapshot's).
5. `mirror.ts` copies what we use into `.local/cache`, so that an update cannot take it away.

## Consequences

- The client and server work without a download, except for a few sounds and music tracks.
- The install stores groups in its own arrangement, which we turn back into the normal one ([CACHE.md](../CACHE.md#the-installs-own-format)).
- Someone without this install downloads OpenRS2's 2798 as a whole (since 2026-12-14, [ADR-0011](0011-whole-cache-in-one-download.md)).
