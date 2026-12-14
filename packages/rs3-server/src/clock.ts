/**
 * Call `tick` every `intervalMs`, aimed at fixed times so small delays do not add up. After a long stall
 * (a sleeping laptop, a debugger) it carries on from now instead of rushing through the missed ticks.
 * Returns a function that stops it.
 */
export function startClock(intervalMs: number, tick: () => void): () => void {
  let next = performance.now() + intervalMs;
  let timer: ReturnType<typeof setTimeout>;
  const run = () => {
    try { tick(); } catch (e) { console.error("[server] tick failed:", e); }
    next = Math.max(next + intervalMs, performance.now());
    timer = setTimeout(run, Math.max(0, next - performance.now()));
  };
  timer = setTimeout(run, intervalMs);
  return () => clearTimeout(timer);
}
