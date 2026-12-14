import type { HitmarkType } from "../../../rs3-formats/src/hitmarkType.ts";
import type { HeadbarType } from "../../../rs3-formats/src/headbarType.ts";
import type { Configs } from "./configs.ts";

/** Where each hit mark goes, in pixels from the middle of whoever was hit (defaults of the cache, group 3). */
const PLACES = [[0, -20], [0, 0], [0, 20], [0, 40], [0, 60], [0, 80]];
const MOST_BARS = 4;
/** How long words stay above a head, in cycles of 20 ms. */
const WORDS_CYCLES = 200;

interface Hit { mark: number; amount: number; start: number; end: number }
interface Bar { id: number; fill: number; start: number }
export interface DrawnHit { mark: number; amount: number; x: number; y: number; opacity: number }
export interface DrawnBar { type: HeadbarType; /** 0 to 255 */ fill: number; opacity: number }

/** What shows above someone: hit marks, bars and words. Times are in cycles of 20 ms since the page opened. */
export class Overhead {
  words: { text: string; until: number } | null = null;
  private readonly configs: Configs;
  private readonly hits: (Hit | null)[] = PLACES.map(() => null);
  private next = 0;
  private bars: Bar[] = [];

  constructor(configs: Configs) { this.configs = configs; }

  say(text: string, now: number) { this.words = { text, until: now + WORDS_CYCLES }; }

  /** A new hit takes the next free place, going round; it starts over when all are free. */
  async hit(mark: number, amount: number, start: number, now: number) {
    const type = await this.configs.hitmarks.load(mark);
    if (!type) return;
    const free = (at: number) => !this.hits[at] || this.hits[at]!.end <= now, all = PLACES.map((_, i) => i);
    let at: number | undefined;
    if (all.every(free)) this.next = 0;
    for (let tries = 0; tries < PLACES.length && at === undefined; tries++, this.next = (this.next + 1) % PLACES.length) if (free(this.next)) at = this.next;
    if (at === undefined) at = this.pushedOut(type, amount, all);
    if (at !== undefined) this.hits[at] = { mark, amount, start, end: start + type.duration };
  }
  private pushedOut({ replaces }: HitmarkType, amount: number, all: number[]) {
    const least = (value: (hit: Hit) => number) => all.reduce((a, b) => (value(this.hits[b]!) < value(this.hits[a]!) ? b : a));
    if (replaces === 0) return least((hit) => hit.end);
    const smallest = least((hit) => hit.amount);
    return replaces === 1 && this.hits[smallest]!.amount < amount ? smallest : undefined;
  }

  bar(id: number, fill: number, start: number) {
    const bar = { id, fill, start }, at = this.bars.findIndex((b) => b.id === id);
    this.configs.headbars.get(id);
    if (at >= 0) this.bars[at] = bar; else if (this.bars.length < MOST_BARS) this.bars.push(bar);
  }
  removeBar(id: number) { this.bars = this.bars.filter((b) => b.id !== id); }

  drawnHits(now: number): DrawnHit[] {
    return this.hits.flatMap((hit, i) => {
      const type = hit && this.configs.hitmarks.get(hit.mark);
      if (!hit || !type || now < hit.start || now >= hit.end) return [];
      const gone = (now - hit.start) / type.duration;
      return [{ mark: hit.mark, amount: hit.amount, x: PLACES[i][0] + type.driftX * gone, y: PLACES[i][1] - type.driftY * gone, opacity: fading(now - hit.start, type) }];
    });
  }

  /** From the lowest up. */
  drawnBars(now: number): DrawnBar[] {
    const over = (bar: Bar) => { const type = this.configs.headbars.get(bar.id); return type === null || (!!type && now >= bar.start + type.duration); };
    this.bars = this.bars.filter((bar) => !over(bar));
    return this.bars.flatMap((bar) => {
      const type = this.configs.headbars.get(bar.id);
      return type && now >= bar.start ? [{ type, fill: bar.fill, opacity: fading(now - bar.start, type) }] : [];
    });
  }
}

/** Opaque until it starts to fade, then gone at its end. */
const fading = (spent: number, { duration, fadeStart }: { duration: number; fadeStart: number }) => (fadeStart < 0 || spent <= fadeStart ? 1 : Math.max(0, (duration - spent) / (duration - fadeStart)));
