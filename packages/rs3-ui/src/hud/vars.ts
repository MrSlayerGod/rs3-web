import { ByteReader } from "../../../rs3-formats/src/bytes.ts";
import type { SyncCache } from "../scriptConfig.ts";
import { Changes } from "./changes.ts";

/** Who keeps a variable: the server sends player variables, scripts keep client variables. */
export const PLAYER = 0, CLIENT = 2;
/** Config groups (index 2): variables of domain d are in 60 + d. */
const FIRST_VAR_GROUP = 60, VARBIT_GROUP = 69;
export const VAR_GROUPS = [FIRST_VAR_GROUP + PLAYER, FIRST_VAR_GROUP + CLIENT, VARBIT_GROUP];
const INT = 0, BOOLEAN = 1, STRING = 36, LONG = 110;
/** Fields of a client variable: who remembers it, with the values for this computer and for the server, and one that has it start at 0 and not at "none". */
const KEPT = 4, HERE = 1, BY_SERVER = 2, FROM_ZERO = 7;

const key = (domain: number, id: number) => (domain << 24) | (id << 8);

/** Player and client variables: numbers, texts and 64-bit numbers. */
export class Vars {
  private readonly values = new Map<number, number>();
  private readonly longs = new Map<number, bigint>();
  private readonly strings = new Map<number, string>();
  private readonly types = new Map<number, { type: number; keptBy: number; first: number }>();
  /** client variables the server keeps for the next visit, changed by scripts since it was last told */
  private readonly untold = new Set<number>();
  /** told of every client variable that this computer remembers when it changes */
  onKept: () => void = () => {};
  private readonly varbits = new Map<number, { parent: number; start: number; mask: number }>();
  private readonly cache: SyncCache;
  /** what listeners are told about: player variables, and client variables that are numbers and texts */
  readonly changes = { player: new Changes(), client: new Changes(), clientText: new Changes() };

  constructor(cache: SyncCache) { this.cache = cache; }

  get(domain: number, id: number) { return this.getVar(key(domain, id)); }
  set(domain: number, id: number, value: number) { this.setVar(key(domain, id), value); }
  getString(domain: number, id: number) { return this.strings.get(key(domain, id)) ?? ""; }
  setString(domain: number, id: number, value: string) {
    if (value === this.getString(domain, id)) return;
    this.strings.set(key(domain, id), value);
    this.mark(key(domain, id));
    if (domain === CLIENT && this.config(CLIENT, id).keptBy === HERE) this.onKept();
  }

  getVar(operand: number) {
    // a variable that refers to something (an item, a component…) starts as "none"
    const at = operand & ~0xff, value = this.values.get(at);
    if (value !== undefined) return value;
    return this.config(at >>> 24, (at >>> 8) & 0xffff).first;
  }
  isString(domain: number, id: number) { return this.config(domain, id).type === STRING; }
  isLong(domain: number, id: number) { return this.config(domain, id).type === LONG; }
  getLong(domain: number, id: number) { return this.longs.get(key(domain, id)) ?? -1n; }
  setLong(domain: number, id: number, value: bigint) {
    if (this.getLong(domain, id) === value) return;
    this.longs.set(key(domain, id), value);
    this.mark(key(domain, id));
  }
  setVar(operand: number, value: number) {
    const at = operand & ~0xff;
    if (this.getVar(at) === value) return;
    this.values.set(at, value);
    this.mark(at);
    const id = (at >>> 8) & 0xffff;
    if (at >>> 24 !== CLIENT) return;
    const { keptBy } = this.config(CLIENT, id);
    if (keptBy === BY_SERVER) this.untold.add(id); else if (keptBy === HERE) this.onKept();
  }
  /** The client variables that this computer remembers, for the next visit. */
  get kept(): [id: number, value: number | string][] {
    return [...this.values, ...this.strings].filter(([at]) => at >>> 24 === CLIENT && this.config(CLIENT, (at >>> 8) & 0xffff).keptBy === HERE).map(([at, value]) => [(at >>> 8) & 0xffff, value]);
  }
  remember(kept: [id: number, value: number | string][]) {
    for (const [id, value] of kept) if (typeof value === "string") this.strings.set(key(CLIENT, id), value); else this.values.set(key(CLIENT, id), value);
  }
  /** A client variable from the server, which then knows it. */
  hearClient(id: number, value: number) { this.set(CLIENT, id, value); this.untold.delete(id); }
  /** What the server has to keep and was not told yet. */
  takeUntold() {
    const told = [...this.untold].map((id) => ({ id, value: this.get(CLIENT, id) }));
    this.untold.clear();
    return told;
  }
  /** A player variable from the server. Who listens is told even when it is the same: the server sends one again to have a window drawn anew. */
  hear(id: number, value: number) {
    this.values.set(key(PLAYER, id), value);
    this.mark(key(PLAYER, id));
  }
  getBit(id: number) {
    const { parent, start, mask } = this.bits(id);
    return (this.getVar(parent) >>> start) & mask;
  }
  /** The same, of variables kept somewhere else, e.g. on an item: `values` by number. */
  bitOf(id: number, values: readonly number[]) {
    const { parent, start, mask } = this.bits(id);
    return ((values[(parent >>> 8) & 0xffff] ?? 0) >>> start) & mask;
  }
  setBit(id: number, value: number) {
    const { parent, start, mask } = this.bits(id);
    this.setVar(parent, (this.getVar(parent) & ~(mask << start)) | ((value & mask) << start));
  }

  private mark(at: number) {
    const domain = at >>> 24, id = (at >>> 8) & 0xffff;
    if (domain === PLAYER) this.changes.player.mark(id);
    else if (domain === CLIENT) (this.isString(domain, id) ? this.changes.clientText : this.changes.client).mark(id);
  }

  private config(domain: number, id: number) {
    const at = key(domain, id);
    let config = this.types.get(at);
    if (!config) {
      const data = this.cache.file(2, FIRST_VAR_GROUP + domain, id), typed = data?.[0] === 3, type = typed ? data[1] : INT, keptBy = typed && data[2] === KEPT ? data[3] : 0;
      // seen in the client's own file for the ones it remembers; that others without the field start at 0 is how it was, and no script minds
      const none = type !== INT && type !== BOOLEAN || type === INT && domain === CLIENT && keptBy === HERE && data![4] !== FROM_ZERO;
      this.types.set(at, (config = { type, keptBy, first: none ? -1 : 0 }));
    }
    return config;
  }

  private bits(id: number) {
    let bits = this.varbits.get(id);
    if (!bits) {
      const data = this.cache.file(2, VARBIT_GROUP, id);
      if (!data) throw new Error(`missing varbit ${id}`);
      const r = new ByteReader(data);
      bits = { parent: 0, start: 0, mask: 0 };
      for (let op; (op = r.u8()) !== 0;) {
        if (op === 1) bits.parent = key(r.u8(), r.u16());
        else if (op === 2) { bits.start = r.u8(); bits.mask = (2 ** (r.u8() - bits.start + 1) - 1) | 0; }
        else if (op !== 16) throw new Error(`varbit ${id}: unknown field ${op}`);
      }
      this.varbits.set(id, bits);
    }
    return bits;
  }
}
