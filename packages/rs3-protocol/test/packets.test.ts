import { test } from "node:test";
import assert from "node:assert/strict";
import { clientPackets, EXAMINE, EXAMINE_PLAYER, isPlayerName, LoginReason, MessageKind, NO_CHILD, serverPackets, walkTargetOf, WalkTargetKind, WireError, type ClientPacket, type ServerPacket } from "../src/index.ts";

test("every packet survives a round trip", () => {
  const client: ClientPacket[] = [{ type: "hello", protocol: 1, cache: 4_000_000_000, name: "Zoë", token: "", withPassword: true }, { type: "login", password: "påss", isNew: false, remember: true }, { type: "forget_login" }, { type: "walk", x: 3222, y: 3400 }, { type: "if_button", component: 1465 << 16 | 15, child: 0xffff, item: -1, option: 1 }, { type: "chat", text: "hi" },
    { type: "use_loc", id: 139247, x: 3207, y: 9616, level: 3, shape: 10, option: 4 },
    { type: "use_npc", index: 34203, option: 0 }, { type: "use_on_interface", component: 1, child: 2, item: 42300, on: { component: 1, child: 1, item: 42302 } },
    { type: "use_on_loc", component: 1, child: 0, item: 42298, on: { id: 110942, x: 3806, y: 4250, level: 0, shape: 10 } }, { type: "use_on_npc", component: 1, child: 0, item: -1, index: 5 },
    { type: "use_ground_item", id: 882, x: 3682, y: 4322, plane: 0, option: 2 }, { type: "resume", component: 1184 << 16 | 15, child: NO_CHILD }, { type: "resume_text", text: "Zoë" }, { type: "resume_number", value: -5 }, { type: "resume_abort" },
    { type: "drag", component: 1473 << 16 | 5, child: 0, item: 882, on: { component: 1473 << 16 | 5, child: 3, item: -1 } }, { type: "close_modal", groups: [1244] }, { type: "ready" }, { type: "arrived", x: 3214, y: 3377, plane: 0 }, { type: "song_end", id: 36067 }, { type: "film_end", id: 2 }];
  const server: ServerPacket[] = [{ type: "welcome", protocol: 1, index: 2047, tickMs: 600 }, { type: "login_needed", reason: LoginReason.Wait, seconds: 300, message: "Wait." }, { type: "login_kept", account: "Zo", token: "abc" }, { type: "alive" }, { type: "place", x: 3222, y: 16383, plane: 3 },
    { type: "players", moved: [] }, { type: "players", moved: [{ index: 1, steps: [3, 7] }, { index: 2047, steps: [0] }] },
    { type: "locs", reset: true, removed: [{ id: 36999, x: 3239, y: 3210, level: 0, shape: 0 }], added: [{ id: 37000, x: 3240, y: 3210, level: 0, shape: 0, rotation: 1 }] },
    { type: "map_flag", to: [] }, { type: "map_flag", to: [{ x: 3249, y: 3226, plane: 0, target: { kind: WalkTargetKind.Loc, id: 139247, x: 3250, y: 3226 } }] },
    { type: "message", kind: MessageKind.TradeRequest, name: "Zo", text: "wishes to trade with you." }, { type: "long_varps", values: [0n, -1n, 4_294_967_296n, 2n ** 63n - 1n, -(2n ** 63n)].map((value, id) => ({ id, value })) }, { type: "varps", values: [{ id: 463, value: 1 }, { id: 1264, value: -2147483648 }] }, { type: "chat", index: 2, name: "Zo", text: "hi" },
    { type: "npcs", removed: [4], added: [{ index: 34, id: 25273, x: 3798, y: 4259, plane: 0, angle: 16383 }], moved: [{ index: 34203, pace: 2, steps: [1, 1] }] },
    { type: "players_near", removed: [2], added: [{ index: 3, x: 3222, y: 3218, plane: 0, angle: 4096 }] },
    { type: "face", who: { npc: true, index: 34 }, to: [{ npc: false, index: 1 }] }, { type: "face", who: { npc: false, index: 1 }, to: [] }, { type: "npc_life", index: 34, now: 197, most: 250 }, { type: "stance", who: { npc: false, index: 1 }, stance: -1 }, { type: "varc_longs", values: [{ id: 4829, value: 2147483647 }] },
    { type: "script", id: 8178, args: [] }, { type: "script", id: 1264, args: ["", -1, "text", 0] }, { type: "if_events", component: 1466 << 16 | 7, from: -1, to: 29, events: 0xffffffff },
    { type: "hint", slot: 3, npc: [], tile: [{ x: 3798, y: 4259, plane: 0 }], height: 60, sprite: 0, graphic: 92026 },
    { type: "cutscene_camera", place: { from: { x: 1958144, y: 2173184, height: 9500 }, to: { x: 1949952, y: 2171136, height: -5 }, speed: 26, accel: 0 }, target: { from: { x: 1, y: 2, height: 3 }, to: { x: 4, y: 5, height: 6 }, speed: 10, accel: 10 }, fov: 2418 }, { type: "camera_return" }, { type: "film_play", id: 2 },
    { type: "items", container: 93, other: true, reset: true, slots: [{ slot: 0, item: 47068, amount: 1, vars: [0, 851969, 281, -1] }, { slot: 1, item: -1, amount: 0, vars: [] }] }];
  for (const p of client) assert.deepEqual(clientPackets.decode(clientPackets.encode(p)), p);
  for (const p of server) assert.deepEqual(serverPackets.decode(serverPackets.encode(p)), p);
});

test("what a packet makes the player walk to; looking at something is no walk", () => {
  assert.deepEqual(walkTargetOf({ type: "walk", x: 3222, y: 3400 }), { kind: WalkTargetKind.Tile, id: 0, x: 3222, y: 3400 });
  assert.deepEqual(walkTargetOf({ type: "use_npc", index: 12, option: 0 }), { kind: WalkTargetKind.Npc, id: 12, x: 0, y: 0 });
  assert.deepEqual(walkTargetOf({ type: "use_on_loc", component: 1, child: 0, item: 5, on: { id: 7, x: 10, y: 11, level: 1, shape: 10 } }), { kind: WalkTargetKind.Loc, id: 7, x: 10, y: 11 });
  assert.deepEqual([walkTargetOf({ type: "use_npc", index: 12, option: EXAMINE }), walkTargetOf({ type: "use_player", index: 1, option: EXAMINE_PLAYER }), walkTargetOf({ type: "ready" })], [null, null, null]);
  assert.equal(walkTargetOf({ type: "use_player", index: 1, option: EXAMINE })?.kind, WalkTargetKind.Player); // "Req Assist"
});

test("the byte layout is the documented one", () => {
  assert.deepEqual([...serverPackets.encode({ type: "place", x: 3222, y: 3218, plane: 1 })], [2, 0x0c, 0x96, 0x0c, 0x92, 1]);
});

test("malformed packets are refused", () => {
  const hello = clientPackets.encode({ type: "hello", protocol: 1, cache: 2787, name: "abc", token: "", withPassword: false });
  const bad = { empty: [], "unknown id": [250], "too short": hello.subarray(0, -1), "trailing bytes": [...hello, 0], "bad UTF-8": [...hello.subarray(0, -4), 0xff, ...hello.subarray(-3)] };
  for (const [why, data] of Object.entries(bad)) assert.throws(() => clientPackets.decode(Uint8Array.from(data)), WireError, why);
  assert.throws(() => serverPackets.encode({ type: "place", x: -1, y: 0, plane: 0 }), WireError);
  assert.throws(() => serverPackets.encode({ type: "place", x: 70000, y: 0, plane: 0 }), WireError);
  assert.throws(() => serverPackets.encode({ type: "long_varps", values: [{ id: 1, value: 2n ** 63n }] }), WireError);
});

test("player names", () => {
  for (const ok of ["a", "Test One", "x_1-y", "123456789012"]) assert.ok(isPlayerName(ok), ok);
  for (const bad of ["", " a", "a ", "1234567890123", "<b>", "a\nb", "a\n"]) assert.ok(!isPlayerName(bad), JSON.stringify(bad));
});
