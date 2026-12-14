import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { WebSocketServer, type WebSocket } from "ws";
import { ALIVE_MS, clientPackets, serverPackets, isPlayerName, CloseCode, PROTOCOL_VERSION, WireError, type ClientPacket, type GamePacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import type { Answer, Logins, Visitor } from "./logins.ts";
import { Rate, Turns } from "./turns.ts";
import type { Session } from "./world.ts";

const HELLO_TIMEOUT_MS = 10_000, LOGIN_TIMEOUT_MS = 120_000;
/** Who doesn't answer pings this long is gone, e.g. a laptop that went to sleep: TCP alone would take minutes to notice. */
const SILENT_MS = 3 * ALIVE_MS;
const MAX_PACKET_BYTES = 4096, MAX_PACKETS_PER_SECOND = 200;
/** Who doesn't take in what we send would fill up our memory. */
const MAX_WAITING_BYTES = 16 << 20;
const MAX_CONNECTIONS = 200, MAX_GAMES_PER_ADDRESS = 16, MAX_NOT_ENTERED = 20;
/** Two a try. Nobody types that fast, and each has a password or a token checked. */
const MAX_LOGIN_PACKETS = 20, LOGIN_PACKETS_WITHIN_MS = 10_000;
/** Answers with the game's files that go out to one address at once: those of two browsers, which each ask for six. The others wait. */
const MAX_DOWNLOADS = 12, MAX_DOWNLOADS_WAITING = 200;
const IDLE_MS = 60_000;
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const gzip = promisify(zlib.gzip);

const PAGES: Record<string, { file: string; type: string }> = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/client.js": { file: "client.js", type: "text/javascript; charset=utf-8" },
  "/cs2-opcodes.json": { file: "cs2-opcodes.json", type: "application/json" },
  "/world-worker.js": { file: "world-worker.js", type: "text/javascript; charset=utf-8" },
};

/** What connections talk to: the world, or a recording (tools/replay-capture.ts). */
export interface Game {
  enter(name: string, session: Session): void;
  leave(session: Session): void;
  receive(session: Session, packet: GamePacket): void;
}

export interface NetworkOptions {
  port: number;
  /** The addresses to listen on. */
  hosts: readonly string[];
  /** Names, besides those addresses and localhost, by which a browser may call this server. */
  hostNames?: readonly string[];
  /** Whom to talk to at all, by address; everyone when missing. */
  admits?: (address: string) => boolean;
  clientDir: string;
  cacheId: number;
  /** "anyone" lets every name in without a password: for tests and recordings. */
  login: Logins | "anyone";
  /** answers requests for the game's cache, /js5/...; returns whether it did, once the answer is out */
  serveCache?: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<boolean>;
}

/** Serves the client page and accepts game connections on the same port. Returns the port in use and a stop function. */
export async function startNetwork(world: Game, o: NetworkOptions) {
  const pages = pagesIn(o.clientDir), downloads = new Turns(MAX_DOWNLOADS, MAX_DOWNLOADS_WAITING);
  const known = new Set([...LOOPBACK_HOSTS, ...o.hosts, ...o.hostNames ?? []].map((name) => name.toLowerCase()));
  /** Another website can give its own name our address; the browser then takes its page for ours, but still says that name. */
  const calledRightly = (req: http.IncomingMessage) => known.has(hostName(req));

  const answer = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("cross-origin-resource-policy", "same-origin");
    if (!calledRightly(req)) { refuse(res, 403, "unknown host name"); return; }
    if (req.method !== "GET" && req.method !== "HEAD") { refuse(res, 405, "only GET"); return; }
    const { pathname } = new URL(req.url ?? "/", "http://x"), { serveCache } = o;
    if (serveCache && pathname.startsWith("/js5/")) {
      res.setTimeout(0); // in the line nothing moves
      const done = await downloads.run(plain(req.socket.remoteAddress), async () => {
        if (res.destroyed) return true; // gone meanwhile
        res.setTimeout(IDLE_MS);
        return serveCache(req, res);
      });
      if (done) return;
      if (done === undefined) { refuse(res, 503, "too many downloads"); return; }
    }
    const page = Object.hasOwn(PAGES, pathname) && await pages(PAGES[pathname].file);
    if (!page) { refuse(res, 404, "not found"); return; }
    res.setHeader("content-type", PAGES[pathname].type);
    res.setHeader("content-security-policy", `default-src 'self'; connect-src 'self' ws://${req.headers.host}; img-src 'self' blob: data:; font-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`);
    res.setHeader("cache-control", "no-cache");
    res.setHeader("etag", page.etag);
    if (req.headers["if-none-match"] === page.etag) { res.statusCode = 304; res.end(); return; }
    const packs = /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    if (packs) res.setHeader("content-encoding", "gzip");
    res.end(packs ? page.packed : page.body);
  };

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_PACKET_BYTES, perMessageDeflate: false });
  const games = new Map<WebSocket, GameConnection>();
  const upgrade = (req: http.IncomingMessage, stream: Duplex, head: Buffer) => {
    stream.on("error", () => stream.destroy());
    const { origin, host } = req.headers, address = plain(req.socket.remoteAddress), all = [...games.values()];
    // only our own page may connect from a browser, not other sites the player has open
    if (!calledRightly(req) || (origin && origin !== `http://${host}`)) { stream.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); return; }
    // who has not entered yet counts apart on this computer, so that nobody in the network can keep its owner out
    const here = isLoopback(address), notEntered = all.filter((g) => !g.entered && isLoopback(g.visitor.address) === here).length;
    if (all.filter((g) => g.visitor.address === address).length >= MAX_GAMES_PER_ADDRESS || notEntered >= MAX_NOT_ENTERED) {
      stream.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(req, stream, head, (socket) => {
      games.set(socket, new GameConnection(socket, world, o, { address, local: here && LOOPBACK_HOSTS.includes(hostName(req)), port: req.socket.localPort! }));
      socket.on("close", () => games.delete(socket));
    });
  };

  const servers = o.hosts.map(() => {
    const server = http.createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
      answer(req, res).catch(() => { if (res.headersSent) res.destroy(); else refuse(res, 400, "bad request"); }); // e.g. an address that is none
    });
    server.maxConnections = MAX_CONNECTIONS;
    server.setTimeout(IDLE_MS);
    server.on("connection", (socket) => { if (o.admits && !o.admits(plain(socket.remoteAddress))) socket.destroy(); });
    server.on("upgrade", (req, stream, head) => {
      try { upgrade(req, stream, head); } catch (e) { console.error("[server] connection failed:", e); stream.destroy(); }
    });
    return server;
  });
  const stop = async () => {
    clearInterval(heart);
    for (const s of games.keys()) s.terminate();
    sockets.close();
    await Promise.all(servers.map((server) => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); })));
  };
  const heart = setInterval(() => { for (const game of games.values()) game.beat(); }, ALIVE_MS);
  let { port } = o;
  try {
    for (const [i, server] of servers.entries()) {
      await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(port, o.hosts[i], resolve); });
      ({ port } = server.address() as AddressInfo); // 0 asks for any free one, the same for all
    }
  } catch (e) { await stop(); throw e; }
  return { port, stop };
}

/** The address of someone, without the IPv6 form of an IPv4 one. */
const plain = (address = "") => address.replace(/^::ffff:/, "");
const isLoopback = (address: string) => address === "::1" || address.startsWith("127.");
/** The name by which the browser called us, without the port. */
const hostName = (req: http.IncomingMessage) => (req.headers.host ?? "").replace(/:\d*$/, "").toLowerCase();

function refuse(res: http.ServerResponse, status: number, why: string) {
  res.statusCode = status;
  res.setHeader("connection", "close"); // also ends a body that is still coming
  res.end(why);
}

/** Reads the client's files, packed for the way; again when they were built anew meanwhile. */
function pagesIn(dir: string) {
  const kept = new Map<string, { changed: number; body: Buffer; packed: Buffer; etag: string }>();
  return async (name: string) => {
    const file = path.join(dir, name), changed = (await fs.stat(file).catch(() => null))?.mtimeMs;
    if (changed === undefined) return null;
    const before = kept.get(name);
    if (before?.changed === changed) return before;
    const body = await fs.readFile(file), page = { changed, body, packed: await gzip(body), etag: `"${createHash("sha256").update(body).digest("base64url")}"` };
    kept.set(name, page);
    return page;
  };
}

/** One connection: says who it is, logs in if it has to, and is then the end of a player in the world. */
class GameConnection implements Session {
  entered = false;
  readonly visitor: Visitor;
  private readonly socket: WebSocket;
  private readonly world: Game;
  private readonly options: NetworkOptions;
  /** what it said in `hello`, until then null */
  private name: string | null = null;
  private account = "";
  private token = "";
  /** a password is being checked, which takes a moment */
  private busy = false;
  private timer: NodeJS.Timeout;
  private heard = Date.now();
  private readonly packets = new Rate(MAX_PACKETS_PER_SECOND, 1000);
  private readonly loginPackets = new Rate(MAX_LOGIN_PACKETS, LOGIN_PACKETS_WITHIN_MS);

  constructor(socket: WebSocket, world: Game, options: NetworkOptions, visitor: Visitor) {
    this.socket = socket; this.world = world; this.options = options; this.visitor = visitor;
    this.timer = setTimeout(() => this.refuse("No hello received."), HELLO_TIMEOUT_MS);
    // nothing that someone sends may end the server; the error is ours to find in the log, without what was sent
    socket.on("message", (data: Buffer, isBinary) => {
      this.receive(data, isBinary).catch((e) => {
        if (e instanceof WireError) { socket.close(CloseCode.BadPacket, e.message); return; }
        console.error("[server] connection failed:", e);
        this.refuse("Something went wrong on the server.");
      });
    });
    socket.on("pong", () => { this.heard = Date.now(); });
    socket.on("close", () => { clearTimeout(this.timer); if (this.entered) world.leave(this); });
    socket.on("error", () => socket.terminate());
  }

  send(packet: ServerPacket) {
    if (this.socket.bufferedAmount < MAX_WAITING_BYTES) this.socket.send(serverPackets.encode(packet)); else this.socket.terminate();
  }
  replaced() { this.socket.close(CloseCode.Replaced, "You entered the world from another window."); }
  refuse(reason: string) { this.socket.close(CloseCode.Refused, reason); }
  loggedOut() { this.socket.close(CloseCode.LoggedOut, "You have logged out."); }

  /** Every ALIVE_MS. */
  beat() {
    if (Date.now() - this.heard > SILENT_MS) { this.socket.terminate(); return; }
    this.socket.ping();
    if (this.name !== null) this.send({ type: "alive" });
  }

  private get open() { return this.socket.readyState === this.socket.OPEN; }

  private async receive(data: Buffer, isBinary: boolean) {
    if (!this.open) return; // already closing: ignore what was still on its way
    if (this.packets.over()) throw new WireError("too many packets");
    if (!isBinary) throw new WireError("text message");
    // the version comes first in hello, so a mismatch is explained even when the rest of the packet changed
    if (!this.entered && data.length >= 3 && data[0] === 1 && data.readUInt16BE(1) !== PROTOCOL_VERSION) { this.refuse("The game was updated. Please reload the page."); return; }
    const packet = clientPackets.decode(data), { login } = this.options;
    if (packet.type === "forget_login") { if (this.token && login !== "anyone") login.forget(this.account, this.token); this.token = ""; return; }
    if (packet.type !== "hello" && packet.type !== "login") {
      if (!this.entered) throw new WireError(`${packet.type} before ${this.name === null ? "hello" : "login"}`);
      this.world.receive(this, packet);
      return;
    }
    if (this.entered) throw new WireError(`second ${packet.type}`);
    if (this.loginPackets.over()) { this.refuse("Too many tries. Please wait a moment."); return; }
    if (this.busy) return; // pressed twice
    if (packet.type === "hello") this.hello(packet);
    else if (this.name === null || login === "anyone") throw new WireError("login before hello");
    else {
      this.busy = true;
      try { this.take(await login.login(this.name, packet, this.visitor)); } finally { this.busy = false; }
    }
  }

  /** May come again with another name while there is no login. */
  private hello(packet: Extract<ClientPacket, { type: "hello" }>) {
    const { cacheId, login } = this.options;
    if (packet.cache !== cacheId) { this.refuse(`The client uses cache ${packet.cache}, the server ${cacheId}.`); return; }
    if (!isPlayerName(packet.name)) { this.refuse("That name can't be used."); return; }
    if (this.name === null) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.refuse("You waited too long. Please log in again."), LOGIN_TIMEOUT_MS);
    }
    this.name = packet.name;
    this.take(login === "anyone" ? { enter: packet.name } : login.hello(packet, this.visitor));
  }

  private take(answer: Answer) {
    if (!this.open) return; // gone while the password was checked
    if ("ask" in answer) { this.send({ type: "login_needed", reason: answer.ask, seconds: answer.seconds ?? 0, message: answer.message }); return; }
    clearTimeout(this.timer);
    this.entered = true;
    this.account = answer.enter; this.token = answer.token ?? "";
    if (answer.kept) this.send({ type: "login_kept", account: this.account, token: this.token });
    this.world.enter(this.account, this);
  }
}
