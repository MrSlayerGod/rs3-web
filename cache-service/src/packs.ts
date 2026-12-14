import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const readAt = promisify(fs.read);
/** An entry of `<index>.index`: group (u32), length (u32), two bytes nobody uses, position in `<index>.pack` (u48). */
const ENTRY = 16;
/** What the writer holds of an index before it goes to the disk. */
const HELD_BYTES = 8 << 20;
/** So often at most it is looked whether a pack has grown, in ms. */
const LOOK_EVERY = 1000;
/** Says that the whole download is here, but for some groups at most. */
const COMPLETE = "complete";

interface Pack { entries: Map<number, [length: number, at: number]>; read: number; looked: number; fd?: number }

/**
 * The groups of a whole download (download.ts), in `<cache>/packs`: for each index one file with the groups one after
 * another as they came and one that says where each is. Half a million files of their own take minutes and much more
 * room on NTFS (docs/CACHE.md has the numbers). Both files only grow and a later entry goes before an earlier one, so
 * a writer that is cut off breaks nothing: whoever reads checks each group anyway, and takes a damaged one for missing.
 */
export class GroupPacks {
  readonly dir: string;
  private readonly packs = new Map<number, Pack>();
  constructor(cacheDir: string) { this.dir = path.join(cacheDir, "packs"); }

  get complete() { return fs.existsSync(path.join(this.dir, COMPLETE)); }
  has(major: number, minor: number) { return this.find(major, minor) !== undefined; }
  /** The groups of an index that are in here. */
  groups(major: number) { this.find(major, -1); return [...this.packs.get(major)!.entries.keys()]; }

  async read(major: number, minor: number): Promise<Buffer | undefined> {
    const at = this.find(major, minor);
    return at && whole(await readAt(this.open(major), Buffer.allocUnsafe(at[0]), 0, at[0], at[1]));
  }
  readSync(major: number, minor: number): Buffer | undefined {
    const at = this.find(major, minor), buffer = at && Buffer.allocUnsafe(at[0]);
    return at && whole({ buffer: buffer!, bytesRead: fs.readSync(this.open(major), buffer!, 0, at[0], at[1]) });
  }

  private open(major: number) { return this.packs.get(major)!.fd ??= fs.openSync(path.join(this.dir, `${major}.pack`), "r"); }
  private find(major: number, minor: number) {
    let pack = this.packs.get(major);
    if (!pack) this.packs.set(major, pack = { entries: new Map(), read: 0, looked: -Infinity });
    const found = pack.entries.get(minor);
    if (found || performance.now() - pack.looked < LOOK_EVERY) return found;
    pack.looked = performance.now(); // a download may be adding to it meanwhile
    pack.read += readEntries(path.join(this.dir, `${major}.index`), pack.read, pack.entries);
    return pack.entries.get(minor);
  }
}

const whole = ({ buffer, bytesRead }: { buffer: Buffer; bytesRead: number }) => (bytesRead === buffer.length ? buffer : undefined);

/** Reads the entries from a position on; gives how many bytes of the file that were. */
function readEntries(file: string, from: number, into: Pack["entries"]): number {
  const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0, length = Math.max(0, Math.floor((size - from) / ENTRY) * ENTRY);
  if (!length) return 0;
  const data = Buffer.alloc(length), fd = fs.openSync(file, "r");
  try { if (fs.readSync(fd, data, 0, length, from) !== length) return 0; } finally { fs.closeSync(fd); }
  for (let p = 0; p < length; p += ENTRY) into.set(data.readUInt32BE(p), [data.readUInt32BE(p + 4), data.readUIntBE(p + 10, 6)]);
  return length;
}

interface Writing { major: number; pack: number; index: number; at: number; held: Buffer[]; heldBytes: number; entries: Buffer[] }

/** Adds to the packs; one at a time, for as long as `lock` is there. */
export class PackWriter {
  readonly dir: string;
  /** What was added and could not be written, as "index/group". */
  readonly lost: string[] = [];
  private readonly writing = new Map<number, Writing>();
  private last?: Writing;

  constructor(cacheDir: string) {
    this.dir = path.join(cacheDir, "packs");
    fs.mkdirSync(this.dir, { recursive: true });
    const lock = path.join(this.dir, "lock"), holder = Number(fs.existsSync(lock) && fs.readFileSync(lock, "utf8"));
    if (holder && holder !== process.pid && runs(holder)) throw new Error(`another download into this folder is running (process ${holder}). If that is not so, delete ${lock}`);
    fs.writeFileSync(lock, String(process.pid));
  }

  add(major: number, minor: number, data: Buffer) {
    const w = this.writing.get(major) ?? this.begin(major), entry = Buffer.alloc(ENTRY);
    entry.writeUInt32BE(minor); entry.writeUInt32BE(data.length, 4); entry.writeUIntBE(w.at + w.heldBytes, 10, 6);
    if (this.last !== w && this.last?.held.length) this.flush(this.last); // an index comes in one piece: that one is whole
    this.last = w;
    w.held.push(data); w.entries.push(entry);
    if ((w.heldBytes += data.length) >= HELD_BYTES) this.flush(w);
  }
  private begin(major: number) {
    const file = (kind: string) => path.join(this.dir, `${major}.${kind}`), entries: Pack["entries"] = new Map(), size = readEntries(file("index"), 0, entries);
    if (size) fs.truncateSync(file("index"), size); // half an entry, of a writer that was cut off
    const w: Writing = { major, pack: fs.openSync(file("pack"), fs.existsSync(file("pack")) ? "r+" : "w"), index: fs.openSync(file("index"), "a"), at: 0, held: [], heldBytes: 0, entries: [] };
    w.at = fs.fstatSync(w.pack).size;
    for (const [length, at] of entries.values()) w.at = Math.max(w.at, at + length); // more than there is, after a power cut
    this.writing.set(major, w);
    return w;
  }
  /** The groups first, then where they are: an entry never names what is not there. */
  private flush(w: Writing) {
    const { held, entries, heldBytes } = w;
    w.held = []; w.entries = []; w.heldBytes = 0;
    try {
      write(w.pack, Buffer.concat(held), w.at);
      w.at += heldBytes;
      write(w.index, Buffer.concat(entries), null);
    } catch (e) { for (const entry of entries) this.lost.push(`${w.major}/${entry.readUInt32BE(0)}`); throw e; }
  }
  /** `complete`: from now on single groups may be asked for where one is missing. */
  close(complete = false) {
    try {
      for (const w of this.writing.values()) if (w.held.length) this.flush(w);
      if (!complete) return;
      for (const w of this.writing.values()) { fs.fsyncSync(w.pack); fs.fsyncSync(w.index); } // a power cut after this must not take what is said to be here
      fs.writeFileSync(path.join(this.dir, COMPLETE), "");
    }
    finally {
      for (const w of this.writing.values()) { fs.closeSync(w.pack); fs.closeSync(w.index); }
      this.writing.clear();
      fs.rmSync(path.join(this.dir, "lock"), { force: true });
    }
  }
}

function write(fd: number, data: Buffer, at: number | null) {
  for (let done = 0; done < data.length;) done += fs.writeSync(fd, data, done, data.length - done, at === null ? null : at + done);
}
function runs(pid: number) { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } }
