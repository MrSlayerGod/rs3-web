import { execFileSync } from "node:child_process";
import net from "node:net";

/** The program that listens on a port of this computer: its number and, where it can be told, its name. */
export interface Holder { pid?: number; program?: string }

/** Whether something listens on the port already, asked by trying to: nothing is connected to. */
export function isTaken(port: number, host = "127.0.0.1"): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const trial = net.createServer();
    trial.once("error", (e: NodeJS.ErrnoException) => (e.code === "EADDRINUSE" ? resolve(true) : reject(e)));
    trial.listen({ port, host, exclusive: true }, () => trial.close(() => resolve(false)));
  });
}

/** Out of what `netstat -ano -p TCP` prints. Its word for listening is in the language of Windows, so it is told by the far end, which is none. */
export function listenerIn(netstat: string, port: number): number | undefined {
  for (const line of netstat.split(/\r?\n/)) {
    const [kind, here, there, ...rest] = line.trim().split(/\s+/);
    if (kind === "TCP" && here?.endsWith(`:${port}`) && there?.endsWith(":0")) return Number(rest.at(-1)) || undefined;
  }
  return undefined;
}

/** Only on Windows; elsewhere, and when it can't be found, nothing is known of it. */
export function holderOf(port: number): Holder {
  if (process.platform !== "win32") return {};
  const run = (file: string, ...args: string[]) => execFileSync(file, args, { encoding: "utf8", windowsHide: true, timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] });
  try {
    const pid = listenerIn(run("netstat", "-ano", "-p", "TCP"), port);
    if (!pid) return {};
    return { pid, program: /^"([^"]+)"/.exec(run("tasklist", "/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH").trim())?.[1] };
  } catch { return {}; }
}

/** What to do about it. The game may run without a window, e.g. when something else than a person started it. */
export function takenMessage(port: number, { pid, program }: Holder): string {
  const stop = pid ? `Stop-Process -Id ${pid}` : `Stop-Process -Id (Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess`;
  return [
    `[server] Port ${port} is taken${pid ? ` by process ${pid}${program ? ` (${program})` : ""}` : ""}: the game is probably running already. Nothing was changed.`,
    "[server] To stop that one: first close the page of the game in every browser, which saves the characters, and wait a few seconds.",
    "[server] Then press Ctrl+C in its window. If it has no window, type this in PowerShell:",
    `[server]     ${stop}`,
    "[server] Or choose another port with RS3_PORT.",
  ].join("\n");
}
