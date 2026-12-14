import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { ALIVE_MS, clientPackets, CloseCode, LoginReason, serverPackets, type ClientPacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import { Connection, type Who } from "../src/connection.ts";

/** The browser's, with the test as the server. */
class Socket {
  static readonly OPEN = 1;
  static all: Socket[] = [];
  readyState = 0;
  readonly got: ClientPacket[] = [];
  onopen!: () => void; onmessage!: (ev: { data: Uint8Array }) => void; onclose!: (ev: { code: number; reason: string }) => void;
  constructor() { Socket.all.push(this); }
  send(data: Uint8Array) { this.got.push(clientPackets.decode(data) as ClientPacket); }
  close() { this.readyState = 3; }
  opens() { this.readyState = 1; this.onopen(); }
  says(packet: ServerPacket) { this.onmessage({ data: serverPackets.encode(packet) }); }
  ends(code = 1006, reason = "") { this.readyState = 3; this.onclose({ code, reason }); }
}
const last = () => Socket.all.at(-1)!;
const ann: Who = { name: "ann", token: "", password: null, isNew: false, remember: true, insist: false };
const needed = (reason: number, message = ""): ServerPacket => ({ type: "login_needed", reason, seconds: 0, message });
const welcome: ServerPacket = { type: "welcome", protocol: 8, index: 1, tickMs: 600 };
let reloads = 0;

mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
Object.assign(globalThis, { WebSocket: Socket, location: { reload: () => { reloads++; } } });
function connect() {
  const heard: unknown[][] = [];
  const connection = new Connection("ws://here", 7, {
    packet: (p) => heard.push(["packet", p.type]), refused: (...refusal) => heard.push(["refused", ...refusal]), kept: (token) => heard.push(["kept", token]), lost: (...why) => heard.push(["lost", ...why]),
  });
  return { connection, heard };
}
beforeEach(() => { mock.timers.reset(); mock.timers.enable({ apis: ["setTimeout", "setInterval"] }); Socket.all = []; reloads = 0; });

test("a password is sent when the server asks for it, and once", () => {
  const { connection, heard } = connect(), password = randomBytes(8).toString("hex");
  connection.enter({ ...ann, password });
  last().opens();
  assert.deepEqual(last().got.map((p) => p.type === "hello" && [p.name, p.withPassword]), [["ann", true]]);
  last().says(needed(LoginReason.Password));
  const [, login] = last().got;
  assert.ok(login.type === "login" && login.password === password && !login.isNew && login.remember);
  last().says(needed(LoginReason.Wrong, "No."));
  assert.deepEqual(heard, [["refused", LoginReason.Wrong, "No."]]);
  assert.equal(last().got.length, 2);
  connection.enter({ ...ann, name: "bob" });
  assert.equal(Socket.all.length, 1, "the next try goes over the same connection");
});

test("no password is said so too when the login screen asks, so that the server does not take the name for a new one", () => {
  const { connection } = connect();
  connection.enter({ ...ann, password: "" });
  last().opens(); last().says(needed(LoginReason.Password));
  assert.deepEqual(last().got.map((p) => (p.type === "hello" ? p.withPassword : p.type === "login" && p.password)), [true, ""]);
  connection.enter(ann);
  assert.deepEqual(last().got.slice(2).map((p) => p.type === "hello" && p.withPassword), [false]);
});

test("nothing of the game is sent before the player is in", () => {
  const { connection, heard } = connect();
  connection.enter(ann);
  last().opens();
  connection.send({ type: "ready" });
  assert.equal(last().got.length, 1);
  last().says({ type: "alive" });
  last().says(welcome);
  connection.send({ type: "ready" });
  assert.equal(last().got.length, 2);
  assert.deepEqual(heard, [["packet", "welcome"]]);
});

test("a lost game is looked for until it is there again, a refusal is the end", () => {
  const { connection, heard } = connect();
  connection.enter(ann);
  last().opens(); last().says(welcome);
  last().ends();
  mock.timers.tick(2000);
  assert.equal(Socket.all.length, 2);
  last().ends(); // still away
  mock.timers.tick(2000);
  assert.equal(Socket.all.length, 3);
  last().opens();
  assert.equal(reloads, 1);
  last().ends(CloseCode.Replaced, "Elsewhere.");
  mock.timers.tick(10_000);
  assert.equal(Socket.all.length, 3);
  assert.deepEqual(heard.at(-1), ["lost", CloseCode.Replaced, "Elsewhere."]);
});

test("from the login screen one try is made", () => {
  const { connection, heard } = connect();
  connection.enter(ann);
  last().ends();
  mock.timers.tick(10_000);
  assert.equal(Socket.all.length, 1);
  assert.equal(heard.length, 1);
});

test("a server that says nothing for long is gone", () => {
  const { connection, heard } = connect();
  connection.enter(ann);
  const silent = last();
  silent.opens(); silent.says(welcome);
  for (let i = 0; i < 6; i++) { mock.timers.tick(ALIVE_MS); silent.says({ type: "alive" }); }
  assert.equal(Socket.all.length, 1);
  for (let i = 0; i < 4; i++) mock.timers.tick(ALIVE_MS);
  mock.timers.tick(2000);
  assert.equal(Socket.all.length, 2);
  silent.ends(); // what it says now matters to nobody
  assert.equal(heard.filter(([what]) => what === "lost").length, 1);
});
