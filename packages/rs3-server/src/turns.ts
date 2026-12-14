/** Lets `most` things of each key run at once. More wait in line, first come, first served; when `longest` wait already, `run` refuses. */
export class Turns {
  private readonly lines = new Map<string, { running: number; waiting: (() => void)[] }>();
  private readonly most: number;
  private readonly longest: number;
  constructor(most: number, longest: number) { this.most = most; this.longest = longest; }

  /** The result of `act`, or undefined when the line is too long. */
  async run<T>(key: string, act: () => Promise<T>): Promise<T | undefined> {
    let line = this.lines.get(key);
    if (!line) this.lines.set(key, line = { running: 0, waiting: [] });
    if (line.running < this.most) line.running++;
    else if (line.waiting.length < this.longest) await new Promise<void>((go) => line.waiting.push(go)); // who ends hands over the place
    else return undefined;
    try { return await act(); } finally {
      const next = line.waiting.shift();
      if (next) next(); else if (!--line.running) this.lines.delete(key);
    }
  }
}

/** Counts how often something happens within a time, anew when that is over. */
export class Rate {
  private since = -Infinity;
  private count = 0;
  private readonly most: number;
  private readonly withinMs: number;
  constructor(most: number, withinMs: number) { this.most = most; this.withinMs = withinMs; }

  /** Once more: whether that is too often. */
  over(now = Date.now()) {
    if (now - this.since >= this.withinMs) { this.since = now; this.count = 0; }
    return ++this.count > this.most;
  }
}
