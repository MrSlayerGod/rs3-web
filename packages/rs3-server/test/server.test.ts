import { test, type TestContext } from "node:test";
import "./noMistakes.ts";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import net from "node:net";
import { WebSocket } from "ws";
import { clientPackets, serverPackets, CloseCode, PROTOCOL_VERSION, RUN, RUN_BUTTON, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import { WalkMap } from "../../rs3-collision/src/walkMap.ts";
import { startNetwork } from "../src/network.ts";
import { NEW_PLAYER } from "../src/interface.ts";
import { SPAWN, World, type Session } from "../src/world.ts";
import { press, say } from "./packets.ts";

const CACHE = 2787;
const ground = { map: new WalkMap(), loadAround() {}, ready: () => true, config: () => undefined };

function fakeSession() {
  const log: (ServerPacket | string)[] = [];
  const session: Session = { send: (p) => log.push(p), replaced: () => log.push("replaced"), refuse: (r) => log.push(r), loggedOut: () => log.push("logged out") };
  return { session, log };
}

test("a player enters on the next tick and is told where they stand", () => {
  const world = new World(ground), a = fakeSession();
  world.enter("Ann", a.session);
  assert.deepEqual(a.log, []);
  world.tick();
  assert.deepEqual(a.log, [{ type: "welcome", protocol: PROTOCOL_VERSION, index: 1, tickMs: 600 }, { type: "varps", values: [{ id: RUN, value: 0 }, ...Object.entries(NEW_PLAYER).map(([id, value]) => ({ id: Number(id), value }))] }, { type: "place", ...SPAWN }, { type: "locs", reset: true, removed: [], added: [] }]);
});

test("players leave, free their index, and a repeated name replaces the older session", () => {
  const world = new World(ground), a = fakeSession(), b = fakeSession(), again = fakeSession();
  world.enter("Ann", a.session); world.enter("Bob", b.session); world.tick();
  world.enter("ann", again.session); world.tick();
  assert.equal(a.log.at(-1), "replaced");
  world.leave(a.session); world.tick(); // the old socket closing must not remove the new session
  assert.deepEqual(world.online.map((p) => [p.index, p.name]), [[2, "Bob"], [1, "ann"]]);
  world.leave(b.session); world.tick();
  assert.deepEqual(world.online.map((p) => p.name), ["ann"]);
});

test("chat reaches players nearby, the speaker included, at the tick and only as plain short text", () => {
  const world = new World(ground), a = fakeSession(), b = fakeSession();
  world.enter("Ann", a.session); world.enter("Bob", b.session); world.tick();
  a.log.length = b.log.length = 0;
  world.receive(a.session, say("Hello")); world.receive(a.session, say("   "));
  assert.deepEqual(b.log, []);
  world.tick();
  const said = { type: "chat", index: 1, name: "Ann", text: "Hello" };
  assert.deepEqual([a.log.filter((p) => (p as ServerPacket).type === "chat"), b.log.filter((p) => (p as ServerPacket).type === "chat")], [[said], [said]]);
});

test("the run button switches running and tells only that player; unknown buttons do nothing", () => {
  const world = new World(ground), a = fakeSession(), b = fakeSession();
  world.enter("Ann", a.session); world.enter("Bob", b.session); world.tick();
  a.log.length = b.log.length = 0;
  world.receive(a.session, press(12345)); world.receive(a.session, press(RUN_BUTTON)); world.tick();
  const varps = (log: unknown[]) => log.filter((p) => (p as ServerPacket).type === "varps");
  assert.deepEqual([varps(a.log), varps(b.log)], [[{ type: "varps", values: [{ id: RUN, value: 1 }] }], []]);
});

test("a connection that closes before its tick never enters", () => {
  const world = new World(ground), a = fakeSession();
  world.enter("Ann", a.session); world.leave(a.session); world.tick();
  assert.deepEqual([world.online.length, a.log.length], [0, 0]);
});

async function serve(t: TestContext) {
  const world = new World(ground);
  const net = await startNetwork(world, { port: 0, hosts: ["127.0.0.1"], clientDir: import.meta.dirname, cacheId: CACHE, login: "anyone" });
  t.after(() => net.stop());
  return { world, url: `ws://127.0.0.1:${net.port}`, port: net.port };
}
const hello = (patch = {}) => clientPackets.encode({ type: "hello", protocol: PROTOCOL_VERSION, cache: CACHE, name: "Ann", token: "", withPassword: false, ...patch });

test("over a real socket: hello, then welcome and place", async (t) => {
  const { world, url } = await serve(t);
  const socket = new WebSocket(url);
  const got: ServerPacket[] = [];
  const both = new Promise<void>((resolve) => socket.on("message", (d: Buffer) => { got.push(serverPackets.decode(d)); if (got.length === 3) resolve(); }));
  await once(socket, "open");
  socket.send(hello());
  const ticking = setInterval(() => world.tick(), 5);
  t.after(() => clearInterval(ticking));
  await both;
  assert.deepEqual(got.map((p) => p.type), ["welcome", "varps", "place", "locs"]);
  socket.close();
  while (world.online.length) await new Promise((r) => setTimeout(r, 5));
});

test("bad connections are closed with a reason", async (t) => {
  const { url } = await serve(t);
  const cases: [string, Uint8Array | string, number, RegExp][] = [
    ["old protocol", hello({ protocol: PROTOCOL_VERSION + 1 }), CloseCode.Refused, /reload/],
    ["other cache", hello({ cache: 1 }), CloseCode.Refused, /cache 1/],
    ["bad name", hello({ name: "<b>" }), CloseCode.Refused, /name/],
    ["garbage", Uint8Array.of(99), CloseCode.BadPacket, /unknown packet/],
    ["walk first", clientPackets.encode({ type: "walk", x: 1, y: 1 }), CloseCode.BadPacket, /before hello/],
    ["text", "hi", CloseCode.BadPacket, /text/],
  ];
  for (const [what, data, code, reason] of cases) {
    const socket = new WebSocket(url);
    await once(socket, "open");
    socket.send(data);
    const [gotCode, gotReason] = await once(socket, "close");
    assert.equal(gotCode, code, what);
    assert.match(String(gotReason), reason, what);
  }
});

test("another website cannot connect", async (t) => {
  const { url, port } = await serve(t);
  const foreign = new WebSocket(url, { origin: "https://example.com" });
  const [error] = await once(foreign, "error").catch((e) => [e]);
  assert.match(String(error), /403/);
  const own = new WebSocket(url, { origin: `http://127.0.0.1:${port}` });
  await once(own, "open");
  own.close();
});

test("addresses that are none and random bytes stop nobody else", async (t) => {
  const { url, port } = await serve(t);
  for (const address of ["//", "http://[", "/%", "/..%2f..", "*"]) {
    const socket = net.connect(port, "127.0.0.1");
    socket.end(`GET ${address} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`);
    const [answer] = await once(socket, "data");
    assert.match(String(answer), /^HTTP\/1.1 40[04]/, address);
  }
  for (let i = 0; i < 40; i++) {
    const socket = new WebSocket(url);
    await once(socket, "open");
    if (i % 2) socket.send(hello({ name: `Ann${i}` }));
    socket.send(randomBytes(i));
    socket.send("text"); // always closes it: one time in twenty some of the random bytes are a packet
    await once(socket, "close");
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/nothing`)).status, 404);
});
