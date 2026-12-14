import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { WebSocket } from "ws";
import { ALIVE_MS, clientPackets, CloseCode, LoginReason, PROTOCOL_VERSION, serverPackets, type ClientPacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import { accountsIn, hashPassword } from "../src/accounts.ts";
import { Logins } from "../src/logins.ts";
import { startNetwork, type Game, type NetworkOptions } from "../src/network.ts";
import type { Session } from "../src/world.ts";

const CACHE = 2787, HOME = { host: "192.168.1.50" };
const until = async (done: () => unknown) => { for (let i = 0; !done(); i++) { assert.ok(i < 1000, "took too long"); await new Promise((r) => setTimeout(r, 5)); } };

/** A server whose world only writes down what reaches it. The home address is one of its names, so that tests can come as if from the network. */
async function serve(t: TestContext, o: Partial<NetworkOptions> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-network-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const accounts = accountsIn(path.join(dir, "accounts")), characters = [{ account: "Ann", name: "Zoe" }], inside = new Map<Session, string>(), seen: string[] = [];
  const world: Game = { enter: (name, session) => { inside.set(session, name); seen.push(name); session.send({ type: "welcome", protocol: PROTOCOL_VERSION, index: 1, tickMs: 600 }); }, leave: (session) => { inside.delete(session); }, receive: (_, packet) => { seen.push(packet.type); } };
  fs.writeFileSync(path.join(dir, "client.js"), "play()".repeat(100));
  const { port, stop } = await startNetwork(world, { port: 0, hosts: ["127.0.0.1"], hostNames: ["192.168.1.50"], clientDir: dir, cacheId: CACHE, login: new Logins(accounts, () => [...characters, ...accounts.names().map((account) => ({ account, name: account }))]), ...o });
  t.after(stop);

  async function connect(headers: Record<string, string> = {}, hello: Partial<Extract<ClientPacket, { type: "hello" }>> = {}) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`, { headers }), got: ServerPacket[] = [];
    socket.on("message", (d: Buffer) => got.push(serverPackets.decode(d)));
    await once(socket, "open");
    const send = (...packets: ClientPacket[]) => { for (const p of packets) socket.send(clientPackets.encode(p)); };
    /** The next packet that comes. */
    const next = async () => { await until(() => got.length); return got.shift()!; };
    send({ type: "hello", protocol: PROTOCOL_VERSION, cache: CACHE, name: "Ann", token: "", withPassword: false, ...hello });
    return { socket, send, next, got };
  }
  const ask = (method: string, at: string, headers: Record<string, string> = {}) => new Promise<{ status: number; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
    http.request({ host: "127.0.0.1", port, method, path: at, headers }, (res) => { res.resume(); resolve({ status: res.statusCode!, headers: res.headers }); }).on("error", reject).end();
  });
  return { port, dir, accounts, inside, seen, connect, ask };
}
const password = () => randomBytes(9).toString("base64url");
const login = (typed: string, o = {}): ClientPacket => ({ type: "login", password: typed, isNew: false, remember: false, ...o });

test("from this computer a name without a password enters at once; by the home address it is asked, and refused", async (t) => {
  const { connect, inside, port } = await serve(t), here = await connect();
  assert.equal((await here.next()).type, "welcome");
  const there = await connect(HOME);
  assert.deepEqual(await there.next(), { type: "login_needed", reason: LoginReason.Password, seconds: 0, message: "" });
  there.send(login(password()));
  const answer = await there.next();
  assert.ok(answer.type === "login_needed" && answer.reason === LoginReason.Refused && answer.message.includes(`http://localhost:${port} `));
  assert.deepEqual([...inside.values()], ["Ann"]);
});

test("a wrong password, then the right one on the same connection; the token enters by itself until it is forgotten", async (t) => {
  const { connect, accounts, seen } = await serve(t), right = password();
  accounts.make("Ann", await hashPassword(right));
  const a = await connect(HOME, { name: "zoe" });
  await a.next();
  a.send(login(password()));
  const wrong = await a.next();
  assert.ok(wrong.type === "login_needed" && wrong.reason === LoginReason.Wrong);
  a.send(login(right, { remember: true }), login(right)); // the second click is ignored
  const kept = await a.next();
  assert.ok(kept.type === "login_kept" && kept.account === "Ann");
  assert.equal((await a.next()).type, "welcome");
  const { token } = kept, b = await connect(HOME, { token });
  assert.equal((await b.next()).type, "welcome");
  b.send({ type: "ready" }, { type: "forget_login" });
  await until(() => !accounts.checkToken("Ann", token));
  assert.equal((await (await connect(HOME, { token })).next()).type, "login_needed");
  assert.deepEqual(seen, ["Ann", "Ann", "ready"], "nothing of the login reaches the world");
});

test("another name can be tried on the same connection, and a new one made", async (t) => {
  const { connect, inside } = await serve(t), a = await connect(HOME, { name: "Bob" }), mine = password();
  await a.next();
  a.send(login(mine));
  const unknown = await a.next();
  assert.ok(unknown.type === "login_needed" && unknown.reason === LoginReason.UnknownName);
  a.send({ type: "hello", protocol: PROTOCOL_VERSION, cache: CACHE, name: "Bob Two", token: "", withPassword: true });
  await a.next();
  a.send(login(mine, { isNew: true }));
  assert.equal((await a.next()).type, "welcome");
  assert.deepEqual([...inside.values()], ["Bob Two"]);
});

test("game packets before the login close the connection and don't reach the world", async (t) => {
  const { connect, seen } = await serve(t), a = await connect(HOME);
  a.send({ type: "walk", x: 1, y: 1 });
  const [code, why] = await once(a.socket, "close");
  assert.deepEqual([code, String(why), seen], [CloseCode.BadPacket, "walk before login", []]);
});

test("who goes away while the password is checked never enters", async (t) => {
  const { connect, accounts, seen, inside } = await serve(t), right = password();
  accounts.make("Ann", await hashPassword(right));
  const a = await connect(HOME);
  await a.next();
  a.send(login(right)); a.socket.close();
  await once(a.socket, "close");
  await accounts.check("Ann", right); // waits behind theirs
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([seen, inside.size], [[], 0]);
});

test("a damaged account closes that connection and not the server", async (t) => {
  t.mock.method(console, "error", () => {});
  const { connect, dir } = await serve(t);
  fs.writeFileSync(path.join(dir, "accounts/account-ann.json"), "{");
  const [code] = await once((await connect()).socket, "close");
  assert.equal(code, CloseCode.Refused);
  assert.equal((await (await connect({}, { name: "Bob" })).next()).type, "welcome");
});

test("a website that gives its own name our address gets nothing, nor does one that calls us from elsewhere", async (t) => {
  const { port, ask } = await serve(t);
  const refused = async (headers: Record<string, string>) => {
    const [error] = await once(new WebSocket(`ws://127.0.0.1:${port}`, { headers }), "error").catch((e) => [e]);
    return /403/.test(String(error));
  };
  const evil = `evil.example:${port}`;
  assert.ok(await refused({ host: evil, origin: `http://${evil}` }));
  assert.ok(await refused({ origin: "http://evil.example" }));
  assert.ok(await refused({ host: `localhost:${port}`, origin: `http://192.168.1.50:${port}` }), "not even by another of our names");
  assert.equal((await ask("GET", "/client.js", { host: evil })).status, 403);
  assert.equal((await ask("GET", "/client.js", { host: `LOCALHOST:${port}` })).status, 200);
});

test("pages: only read, packed, and sent again only when they changed", async (t) => {
  const { ask, dir } = await serve(t), first = await ask("GET", "/client.js", { "accept-encoding": "gzip" });
  assert.deepEqual([first.status, first.headers["content-encoding"], first.headers["x-content-type-options"]], [200, "gzip", "nosniff"]);
  const again = () => ask("GET", "/client.js", { "if-none-match": first.headers.etag! });
  assert.equal((await again()).status, 304);
  fs.writeFileSync(path.join(dir, "client.js"), "other"); fs.utimesSync(path.join(dir, "client.js"), 1, 1);
  assert.equal((await again()).status, 200);
  assert.deepEqual([(await ask("POST", "/")).status, (await ask("HEAD", "/client.js")).status, (await ask("GET", "/constructor")).status, (await ask("GET", "/accounts/")).status], [405, 200, 404, 404]);
});

test("addresses that are not admitted are cut off", async (t) => {
  const { ask } = await serve(t, { admits: (address) => address !== "127.0.0.1" });
  await assert.rejects(ask("GET", "/client.js"));
});

test("too many connections from one address, and too many packets", async (t) => {
  const { connect, port } = await serve(t);
  const games = await Promise.all(Array.from({ length: 16 }, (_, i) => connect({}, { name: `Bob${i}` })));
  const [error] = await once(new WebSocket(`ws://127.0.0.1:${port}`), "error").catch((e) => [e]);
  assert.match(String(error), /503/);
  games[0].send(...Array(450).fill({ type: "ready" })); // more than 200 in one of at most two seconds
  const [code] = await once(games[0].socket, "close");
  assert.equal(code, CloseCode.BadPacket);
  assert.equal((await (await connect({}, { name: "Bob" })).next()).type, "welcome");
});

test("who asks to log in over and over on one connection is cut off, and may come back", async (t) => {
  const { connect, accounts, seen } = await serve(t), right = password();
  accounts.make("Ann", await hashPassword(right));
  const a = await connect(HOME);
  a.send(...Array(20).fill(login(password()))); // with the hello one too many
  const [code, why] = await once(a.socket, "close");
  assert.deepEqual([code, String(why), seen], [CloseCode.Refused, "Too many tries. Please wait a moment.", []]);
  const b = await connect(HOME);
  await b.next();
  b.send(login(right));
  assert.equal((await b.next()).type, "welcome");
});

test("passwords are checked beside the game: its clock goes on", async (t) => {
  const { connect, accounts } = await serve(t);
  accounts.make("Ann", await hashPassword(password()));
  const all = await Promise.all(Array.from({ length: 8 }, () => connect(HOME)));
  for (const c of all) await c.next();
  // in time of the processor, not of the clock, which also counts what other programs do; Node 22 can't tell that of one thread
  const threadUsed = (process as { threadCpuUsage?(): NodeJS.CpuUsage }).threadCpuUsage?.bind(process), sum = ({ user, system }: NodeJS.CpuUsage) => (user + system) / 1000;
  const here = threadUsed && sum(threadUsed()), everywhere = sum(process.cpuUsage());
  for (const c of all) c.send(login(password()));
  for (const c of all) assert.equal((await c.next()).type, "login_needed");
  const spent = threadUsed && sum(threadUsed()) - here!, hashing = sum(process.cpuUsage()) - everywhere;
  if (spent !== undefined) assert.ok(spent < hashing / 2, `${spent | 0} of ${hashing | 0} ms were spent on the game's thread`);
});

test("people in the network who don't log in keep nobody at this computer out", async (t) => {
  const home = Object.values(os.networkInterfaces()).flat().find((i) => i?.family === "IPv4" && !i.internal)?.address;
  if (!home) { t.skip("no network"); return; }
  const { connect, port } = await serve(t, { hosts: ["127.0.0.1", home] }), waiting: WebSocket[] = [];
  t.after(() => waiting.forEach((s) => s.terminate()));
  const open = async (host: string) => { const s = new WebSocket(`ws://${host}:${port}`); waiting.push(s); await Promise.race([once(s, "open"), once(s, "error").then(([e]) => { throw e; })]); };
  for (let i = 0; i < 16; i++) await open(home);
  await assert.rejects(open(home), /503/);
  for (let i = 0; i < 15; i++) await open("127.0.0.1");
  assert.equal((await (await connect()).next()).type, "welcome");
});

test("downloads of one address take turns, and the page itself does not wait for them", async (t) => {
  const going: http.ServerResponse[] = [];
  const { ask, port } = await serve(t, { serveCache: (_, res) => new Promise((done) => { going.push(res); res.on("close", () => done(true)); }) });
  const asked = Array.from({ length: 15 }, () => ask("GET", "/js5/47/1")), gone = http.get({ host: "127.0.0.1", port, path: "/js5/47/2", agent: false }).on("error", () => {});
  await until(() => going.length === 12);
  assert.equal((await ask("GET", "/client.js")).status, 200);
  assert.equal(going.length, 12);
  gone.destroy();
  for (let i = 0; i < 15; i++) { await until(() => going[i]); going[i].end(); }
  assert.ok((await Promise.all(asked)).every((a) => a.status === 200));
});

test("who no longer answers leaves the world after half a minute; others hear that the server is there", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_000_000 });
  const { connect, inside } = await serve(t), awake = await connect(), asleep = await connect({}, { name: "Bob" });
  await awake.next(); await asleep.next();
  (asleep.socket as unknown as { _receiver: { removeAllListeners(event: string): void } })._receiver.removeAllListeners("ping"); // a computer that sleeps answers nothing
  for (let i = 0; i < 4; i++) {
    const pinged = once(awake.socket, "ping");
    t.mock.timers.tick(ALIVE_MS);
    await pinged;
    assert.equal((await awake.next()).type, "alive");
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.deepEqual([...inside.values()], ["Ann"]);
});
