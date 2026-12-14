# Architecture

```
page (packages/rs3-client)                             server (packages/rs3-server, 600 ms tick)
  ├─ rs3-render: the world, drawn with three.js  ◄──┐     ├─ world, players, NPCs, combat, saves
  │    └─ world worker: builds map squares          │     ├─ content/: what happens when a player does something
  ├─ rs3-ui: the game's own interface, run by its   │     └─ rs3-collision: where one can walk
  │    own scripts (CS2)                            │                ▲
  └─ connection ◄── rs3-protocol over a WebSocket ──┼────────►       │
                                                    │                │
             groups of the cache over HTTP: /js5/{index}/{group}     │ read from disk
                                  cache-service ◄── .local/cache, the RuneScape install, gaps from OpenRS2
```

Everything the game looks like and says comes from the cache: build 952.1, the snapshot 20261212 of the owner's install ([ADR-0010](adr/0010-cache-from-the-local-install.md), [CACHE.md](CACHE.md)). Page and server both read it with the same decoders.

| Folder | What |
|---|---|
| `cache-service/` | The pinned cache: groups by number, checked, from the mirror, the packs of `npm run cache`, the install or OpenRS2; as files and over HTTP |
| `packages/rs3-formats/` | Decoders of everything in the cache ([formats/](formats)), and `CacheClient`, which fetches groups |
| `packages/rs3-protocol/` | Every packet, defined once ([PROTOCOL.md](PROTOCOL.md)) |
| `packages/rs3-collision/` | Walls and floors from map squares and locs; finding a way |
| `packages/rs3-mechanics/` | The game's formulas (experience, chances, mining, smithing, combat) as plain functions, for server and client ([mechanics/](mechanics/README.md)) |
| `packages/rs3-server/` | Ticks, players and their scripts, NPCs, skills, combat, the interface as the server sees it, saves and backups; who may enter (`network.ts`, `logins.ts`, `accounts.ts`) and from where (`homeNetwork.ts`); `content/` ([CONTENT.md](CONTENT.md)) |
| `packages/rs3-render/` | Terrain, water, locs, actors, light, shadows, sky, particles ([lighting.md](formats/lighting.md)). `world/` streams map squares; `buildSquare.ts` builds them in a worker |
| `packages/rs3-ui/` | The script machine (`cs2vm.ts`, `scriptEngine.ts`), the components it works on, and in `hud/` the commands, mouse, keys and drawing ([UI-GUIDE.md](UI-GUIDE.md)) |
| `packages/rs3-client/` | The page: connection, camera, input, who and what is around, minimap, sound |
| `packages/rs3-captures/` | Reading recordings of the live game ([captures.md](formats/captures.md)) |
| `data/rs3/` | Facts that are not in the cache: where NPCs stand, and from the wiki life points and much else (`wiki/`, its own licence) |
| `tools/`, `scripts/` | Looking things up, playing and taking pictures in a headless browser, building |

Rules:

1. The server decides. The client sends what the player wants and shows what it is told.
2. The interface is the game's own, never an imitation. Where it needs something, its scripts ask for it, and the server answers as the live game does.
3. No cache data in the repository. Facts from outside the cache stay in `data/`, apart from the code.
