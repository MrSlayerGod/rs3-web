import { test } from "node:test";
import assert from "node:assert/strict";
import { CacheClient } from "../../rs3-formats/src/client.ts";
import { loadLobbyAssets } from "../src/lobbyAssets.ts";
import { LOBBY_ROOT, placeLobby } from "../src/lobby.ts";

test("the pinned lobby resolves all referenced graphics and fonts", async (t) => {
  const base = process.env.RS3_LOBBY_CACHE_URL;
  if (!base) return t.skip("set RS3_LOBBY_CACHE_URL to run the live cache smoke test");
  const cache = await CacheClient.connect(base);
  assert.equal(cache.cacheId, 20261212);
  const assets = await loadLobbyAssets(cache);
  assert.equal(assets.groups.size, 21);
  assert.deepEqual(assets.missing, []);
  assert.equal(assets.sprites.size, 71);
  assert.equal(assets.fonts.size, 16);

  const placed = placeLobby(assets.groups, { x: 0, y: 0, width: 1082, height: 696 });
  const result = [];
  const queue = [...placed];
  while (queue.length) {
    const node = queue.shift()!;
    result.push(node);
    queue.push(...node.children);
  }
  assert.ok(result.some(node => node.group === LOBBY_ROOT && node.id === 83 && node.box.width > 0));
  assert.ok(result.some(node => node.group === 814 && node.box.width > 0));
  t.diagnostic(`21 groups, ${assets.sprites.size} graphics, ${assets.fonts.size} fonts, ${assets.missing.length} missing`);
});
