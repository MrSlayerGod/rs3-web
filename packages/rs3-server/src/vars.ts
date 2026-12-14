import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { shownId, type Morph } from "../../rs3-formats/src/morph.ts";
import type { GameData } from "./gameData.ts";

/** A player's variables, which the interface's scripts read. Only changes are sent. */
export class Vars {
  private readonly values = new Map<number, number>();
  /** the client variables that are kept for the next visit */
  private readonly client = new Map<number, number>();
  private readonly data: GameData;
  private readonly send: (packet: ServerPacket) => void;
  /** before this the player is not in the world yet */
  private sent = false;

  constructor(data: GameData, send: (packet: ServerPacket) => void) { this.data = data; this.send = send; }

  get(varp: number) { return this.values.get(varp) ?? this.data.varp(varp).start; }
  set(varp: number, value: number) { this.setAll({ [varp]: value }); }
  setAll(values: Record<number, number>) {
    const changed = Object.entries(values).map(([id, value]) => ({ id: Number(id), value: value | 0 })).filter(({ id, value }) => this.get(id) !== value || !this.sent);
    for (const { id, value } of changed) this.values.set(id, value);
    if (this.sent && changed.length) this.send({ type: "varps", values: changed });
  }

  /** Sends a variable that may be the same as before: some windows draw themselves anew when one comes. */
  resend(varp: number) { this.send({ type: "varps", values: [{ id: varp, value: this.get(varp) }] }); }

  /** A varbit: a few bits of a variable, as the cache defines it. */
  bit(id: number) {
    const { varp, from, mask } = this.varbit(id);
    return (this.get(varp) >>> from) & mask;
  }
  /** What something that changes with the variables shows this player; -1 for nothing. */
  shown(morph: Morph) { return shownId(morph, { varp: (id) => this.get(id), varbit: (id) => this.bit(id) }); }
  setBit(id: number, value: number) {
    const { varp, from, mask } = this.varbit(id);
    if (value < 0 || value > mask >>> 0) throw new Error(`varbit ${id} can't hold ${value}`);
    this.set(varp, (this.get(varp) & ~(mask << from)) | (value << from));
  }

  /** Client variables: the scripts' own. */
  setClient(id: number, value: number | string) {
    if (typeof value === "number") this.keepClient([{ id, value }]);
    this.send({ type: "varcs", numbers: typeof value === "number" ? [{ id, value }] : [], texts: typeof value === "string" ? [{ id, value }] : [] });
  }

  /** Scripts changed client variables; remembers those that the cache marks for it. */
  keepClient(values: readonly { id: number; value: number }[]) { for (const { id, value } of values) if (this.data.keepsClient(id)) this.client.set(id, value); }

  sendAll() {
    this.sent = true;
    this.send({ type: "varps", values: [...this.values].sort(([a], [b]) => a - b).map(([id, value]) => ({ id, value })) });
    if (this.client.size) this.send({ type: "varcs", numbers: [...this.client].map(([id, value]) => ({ id, value })), texts: [] });
  }

  /** The variables the game remembers. */
  get saved(): Record<number, number> { return Object.fromEntries([...this.values].filter(([id]) => this.data.varp(id).saved)); }

  get savedClient(): Record<number, number> { return Object.fromEntries(this.client); }

  private varbit(id: number) {
    const bits = this.data.varbit(id);
    if (!bits) throw new Error(`there is no varbit ${id} for players`);
    const { varp, from, to } = bits;
    return { varp, from, mask: to - from === 31 ? -1 : (1 << (to - from + 1)) - 1 };
  }
}
