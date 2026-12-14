import { DIRECTIONS } from "../../rs3-protocol/src/index.ts";
import type { Going } from "./entities/animation.ts";

/** Full turn is 2048; the character turns around in about two thirds of a second, as in the game. */
const TURN = 2048, TURN_PER_MS = 1.6;
/** Wait this long before the first step, so a tick that arrives a little late does not interrupt the walk. */
const START_DELAY_MS = 100;

/** The facing that looks along a line. */
export const headingOf = (dx: number, dy: number) => ((Math.atan2(-dx, -dy) / (2 * Math.PI)) * TURN + TURN) % TURN;
/** A turn as -1024 to 1024. */
const shortWay = (turn: number) => ((turn + TURN * 1.5) % TURN) - TURN / 2;

interface Step { dx: number; dy: number; ms: number }

/** Turns the server's whole-tile steps into a smooth position and facing. Positions are tile coordinates. */
export class Movement {
  /** Facing: 0 is south, 512 west, 1024 north, 1536 east. */
  facing = 0;
  running = false;
  /** Where to look whatever way the steps go, as `facing`; null to look ahead. */
  watching: number | null = null;
  private readonly tickMs: number;
  private steps: Step[] = [];
  /** where the current step began */
  private fromX: number;
  private fromY: number;
  /** time spent on the current step; negative while waiting to start */
  private spent = 0;
  private wantedFacing = 0;

  constructor(x: number, y: number, tickMs: number) { this.fromX = x; this.fromY = y; this.tickMs = tickMs; }

  get x() { return this.fromX + (this.steps[0]?.dx ?? 0) * this.progress; }
  get y() { return this.fromY + (this.steps[0]?.dy ?? 0) * this.progress; }
  get moving() { return this.steps.length > 0; }
  /** How long until it has taken all its steps. */
  get remainingMs() { return this.steps.length ? this.steps.reduce((sum, s) => sum + s.ms, 0) - this.spent : 0; }
  /** Which way it goes, seen from where it looks. */
  get going(): Going {
    const step = this.steps[0];
    if (!step || this.spent < 0) return Math.abs(shortWay(this.wantedFacing - this.facing)) > 1 ? "turning" : "still";
    const aside = shortWay(headingOf(step.dx, step.dy) - this.wantedFacing);
    return Math.abs(aside) <= TURN / 8 ? "forward" : Math.abs(aside) >= (TURN * 3) / 8 ? "back" : aside > 0 ? "right" : "left";
  }
  private get progress() { return this.steps.length ? Math.max(0, this.spent) / this.steps[0].ms : 0; }

  /** Stand somewhere else at once. */
  place(x: number, y: number) { this.fromX = x; this.fromY = y; this.steps = []; this.spent = 0; }
  /** Look somewhere at once, or turn there when the steps are done. */
  look(facing: number) { this.facing = this.wantedFacing = facing; }
  turnTo(facing: number) { this.wantedFacing = facing; }

  /** Steps from the server, as indices into DIRECTIONS, and the number of ticks they take together. */
  add(directions: readonly number[], ticks = 1) {
    if (!this.steps.length) this.spent = -START_DELAY_MS;
    for (const d of directions) this.steps.push({ dx: DIRECTIONS[d][0], dy: DIRECTIONS[d][1], ms: (ticks * this.tickMs) / directions.length });
  }

  update(dtMs: number) {
    const backlog = this.steps.reduce((sum, s) => sum + s.ms, 0) - this.spent;
    // far behind (the page was hidden): skip to the latest tick; a little behind: walk slightly faster
    if (backlog > this.tickMs * 4) while (this.steps.reduce((sum, s) => sum + s.ms, 0) > this.tickMs) this.finishStep();
    const expected = Math.max(this.tickMs, this.steps[0]?.ms ?? 0);
    this.spent += backlog > expected + this.tickMs / 2 ? dtMs * 1.25 : dtMs;
    while (this.steps.length && this.spent >= this.steps[0].ms) { const { ms } = this.steps[0]; const rest = this.spent - ms; this.finishStep(); this.spent = rest; }
    const step = this.steps[0];
    if (step && this.spent >= 0) {
      this.running = step.ms < this.tickMs;
      this.wantedFacing = headingOf(step.dx, step.dy);
    }
    if (this.watching !== null) this.wantedFacing = this.watching;
    this.turn(dtMs * TURN_PER_MS);
  }

  private finishStep() {
    const step = this.steps.shift()!;
    this.fromX += step.dx; this.fromY += step.dy;
    this.wantedFacing = headingOf(step.dx, step.dy); // also of steps that no frame saw
    this.spent = 0;
  }

  /** Turn the short way round. */
  private turn(most: number) {
    const gap = shortWay(this.wantedFacing - this.facing);
    this.facing = (this.facing + Math.max(-most, Math.min(most, gap)) + TURN) % TURN;
  }
}
