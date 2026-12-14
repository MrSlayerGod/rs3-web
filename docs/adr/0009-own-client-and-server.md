# ADR-0009: Our own small client and server

Date: 2026-12-12 · Status: accepted (project owner decision) · Replaces ADR-0001

## Context

ADR-0001 chose to adapt TSPS. That gave us a working slice quickly, but the fork carries about 517,000 lines of client, 168,000 of server and 719 plugins, nearly all written for OSRS. Every RS3 feature has to work around them. Meanwhile the parts that make this RS3 (cache service, decoders, world renderer, player models, animation, collision data) were written here and do not depend on TSPS.

## Decision

1. The game is built in this repository as `packages/rs3-protocol`, `packages/rs3-server` and `packages/rs3-client`, in the order of the [roadmap](../ROADMAP.md).
2. The shape stays like TSPS: an authoritative server with a 600 ms tick, and our own binary packets over one WebSocket. Each packet is defined once and shared by both sides.
3. There is no lobby or login screen for now. Opening the page enters the world.
4. The TSPS fork stays as a working reference outside this repository. It gets no new features. Self-contained parts may be copied with their BSD-2-Clause notice.

## Consequences

- Walking, then doors, NPCs, quests and saving are rebuilt, with the fork and its documents to check against.
- The renderer is used directly, with its own camera, instead of being placed under TSPS's canvas.
- The fork's protocol applies to the fork only.
