/** Thrown inside a script whose player did something else. Don't catch it; use `finally` to clean up. */
export class Cancelled extends Error {
  constructor() { super("the player did something else"); }
}

/**
 * Runs what happens to one player as an ordinary async function, e.g. a dialogue. The function waits for game ticks
 * and clicks; starting another one, walking off or leaving the game cancels it. The next one begins once the one before
 * has cleaned up, or that would undo what the new one sets up.
 */
export class Scripts {
  private waiting: { poll(): void; reject(reason: Error): void } | null = null;
  private current: object | null = null;
  /** a function that has not returned yet, also one that was cancelled */
  private busy = false;
  private next: (() => unknown) | null = null;
  private readonly ended: () => void;
  /** what the running script has set up and must be undone when it ends, the last one first */
  private readonly undoing = new Set<() => void>();

  /** `ended` is called when a script is over, however that came. */
  constructor(ended: () => void) { this.ended = ended; }

  start(script: () => unknown) {
    this.cancel();
    if (this.busy) this.next = script; else this.run(script);
  }

  private run(script: () => unknown) {
    const run = {};
    this.current = run;
    this.busy = true;
    (async () => script())()
      .catch((e) => { if (!(e instanceof Cancelled)) console.error("[server] script failed:", e); })
      .then(() => {
        if (this.current === run) { this.current = null; this.ended(); }
        const { next } = this;
        this.busy = false;
        this.next = null;
        if (next) this.run(next);
      });
  }

  get running() { return this.current !== null || this.next !== null; }

  cancel() {
    const { waiting, running } = this;
    this.waiting = this.current = this.next = null;
    for (const undo of [...this.undoing].reverse()) undo();
    waiting?.reject(new Cancelled());
    if (running) this.ended();
  }

  /**
   * Runs a part of a script and then `undo`, however it ends. When something else cancels it that is at once; a `finally`
   * would come after the first steps of the next script, and take away the window that one has just opened.
   */
  async tidyAfter<T>(part: () => Promise<T>, undo: () => void): Promise<T> {
    const once = () => { if (this.undoing.delete(once)) undo(); };
    this.undoing.add(once);
    try { return await part(); } finally { once(); }
  }

  /** Lets the script go on as soon as `ready` has a value; it is asked once every tick. */
  async wait<T>(ready: () => T | undefined): Promise<T> {
    const run = this.current;
    if (!run) throw new Cancelled();
    const value = await this.waitFor(ready);
    if (this.current !== run) throw new Cancelled(); // cancelled later in the tick it was to go on
    return value;
  }

  tick() { this.waiting?.poll(); }

  private waitFor<T>(ready: () => T | undefined): Promise<T> {
    return new Promise((resolve, reject) => {
      if (this.waiting) { reject(new Error("a script can wait for one thing at a time: is an await missing?")); return; }
      const poll = () => {
        const value = ready();
        if (value === undefined) return;
        this.waiting = null;
        resolve(value);
      };
      this.waiting = { poll, reject };
    });
  }
}
