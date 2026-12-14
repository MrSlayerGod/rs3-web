import { ALIVE_MS, clientPackets, serverPackets, CloseCode, LoginReason, PROTOCOL_VERSION, type ClientPacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";

const RETRY_MS = 2000;
/** So many times in a row nothing was heard when the server should have said that it is there. */
const MOST_SILENT = 3;

/** Who to enter as. With a `password`, also an empty one, the server is asked to check that; with null a token will do, or the name alone where that is enough. */
export interface Who {
  name: string;
  token: string;
  password: string | null;
  isNew: boolean;
  /** asks for a token that enters the next time */
  remember: boolean;
  /** go on trying while the server does not answer, as nobody is there to press the button again */
  insist: boolean;
}

export interface ConnectionEvents {
  packet(packet: ServerPacket): void;
  /** Not in yet: what the server wants or why it refuses. {@link Connection.enter} tries again. */
  refused(reason: number, message: string): void;
  kept(token: string): void;
  /** The connection ended; `code` is a CloseCode when the server meant to. */
  lost(code: number, reason: string): void;
}

/** The game connection: logs in, hands over packets, and tries again when the server goes away. */
export class Connection {
  private socket: WebSocket | null = null;
  private who!: Who;
  /** what the server has not asked for yet */
  private password: string | null = null;
  private entered = false;
  private silent = 0;
  private readonly url: string;
  private readonly cache: number;
  private readonly events: ConnectionEvents;

  constructor(url: string, cache: number, events: ConnectionEvents) {
    this.url = url; this.cache = cache; this.events = events;
    // counts turns and not time: a page that stood still for a while has not listened to what came meanwhile
    setInterval(() => { if (this.socket?.readyState === WebSocket.OPEN && ++this.silent > MOST_SILENT) this.end(this.socket); }, ALIVE_MS);
  }

  enter(who: Who) {
    this.who = who;
    if (this.socket?.readyState === WebSocket.OPEN) this.hello(); else this.open();
  }
  leave() { const { socket } = this; this.socket = null; socket?.close(); }

  /** For the game: nothing happens before the player is in the world. */
  send(packet: ClientPacket) { if (this.entered) this.transmit(packet); }

  private transmit(packet: ClientPacket) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(clientPackets.encode(packet) as Uint8Array<ArrayBuffer>); }

  private hello() {
    const { name, token, password } = this.who;
    this.password = password;
    this.transmit({ type: "hello", protocol: PROTOCOL_VERSION, cache: this.cache, name, token, withPassword: password !== null });
  }

  private open() {
    const socket = this.socket = new WebSocket(this.url);
    this.silent = 0;
    socket.binaryType = "arraybuffer";
    socket.onopen = () => { if (this.entered) location.reload(); /* what the page knows of the game is outdated */ else if (socket === this.socket) this.hello(); };
    socket.onmessage = (ev) => {
      if (socket !== this.socket) return;
      this.silent = 0;
      this.hear(serverPackets.decode(new Uint8Array(ev.data as ArrayBuffer)));
    };
    socket.onclose = (ev) => this.end(socket, ev.code, ev.reason);
  }

  private hear(packet: ServerPacket) {
    switch (packet.type) {
      case "alive": return;
      case "login_kept": this.events.kept(packet.token); return;
      case "login_needed": {
        const { password, who: { isNew, remember } } = this;
        this.password = null;
        if (packet.reason === LoginReason.Password && password !== null) this.transmit({ type: "login", password, isNew, remember });
        else this.events.refused(packet.reason, packet.message);
        return;
      }
      case "welcome": this.entered = true;
    }
    this.events.packet(packet);
  }

  /** One that went silent may take minutes to notice that it is closed, so nobody waits for that. */
  private end(socket: WebSocket, code = 0, reason = "") {
    if (socket !== this.socket) return;
    this.leave();
    this.events.lost(code, reason);
    const final = (Object.values(CloseCode) as number[]).includes(code);
    if (!final && (this.entered || this.who.insist)) setTimeout(() => this.open(), RETRY_MS);
  }
}
