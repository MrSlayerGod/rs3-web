/** A headless browser with a real graphics card, for looking at the client and playing it with real mouse and keyboard events. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";

const BROWSERS = [process.env.RS3_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"];
const KEY_CODES: Record<string, number> = { Enter: 13, Escape: 27, Backspace: 8, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
/** Which key of the keyboard it is, for the keys that are not named after it. */
const codeOf = (key: string) => (key === " " ? "Space" : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key);
/** Long enough for the game to see the mouse in each place. */
const HOLD_MS = 60;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PROFILE = "rs3-shot-", TURN = path.join(os.tmpdir(), "rs3-shot-turn");
const isGone = (pid: number) => { try { process.kill(pid, 0); return false; } catch (e) { return (e as NodeJS.ErrnoException).code === "ESRCH"; } };
const remove = (folder: string) => { try { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 }); } catch { /* still held: the next start removes it */ } };

/** A browser with the whole world takes a lot of memory, so only one runs at a time; the others wait their turn. */
async function takeTurn() {
  const STALE_MS = 6 * 60_000, owner = path.join(TURN, "pid");
  for (;;) {
    try { fs.mkdirSync(TURN); break; } catch {
      const pid = fs.existsSync(owner) ? Number(fs.readFileSync(owner, "utf8")) : 0;
      if (pid ? isGone(pid) : Date.now() - (fs.statSync(TURN, { throwIfNoEntry: false })?.mtimeMs ?? 0) > STALE_MS) remove(TURN);
      else await sleep(1000);
    }
  }
  fs.writeFileSync(owner, String(process.pid));
}

/** Profiles of runs that were killed, hundreds of megabytes each. A browser that still runs holds the lockfile in its own. */
function removeLeftOvers() {
  for (const name of fs.readdirSync(os.tmpdir())) {
    const profile = path.join(os.tmpdir(), name);
    if (!name.startsWith(PROFILE) || profile === TURN || fs.existsSync(path.join(profile, "lockfile"))) continue;
    if (Date.now() - (fs.statSync(profile, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) > 60_000) remove(profile); // else it may be about to start
  }
}

export type Button = "left" | "right" | "middle";
export type Page = Awaited<ReturnType<typeof openPage>>;

/** Opens the page in a browser of its own, whose throw-away profile is gone after `close`. `log` hears its console errors and warnings, and those of WebGL. */
export async function openPage(url: string, { width, height }: { width: number; height: number }, log: (line: string) => void) {
  const browser = BROWSERS.find((b) => b && fs.existsSync(b));
  if (!browser) throw new Error("needs Chrome or Edge");
  await takeTurn();
  removeLeftOvers();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE));
  // spoken to through pipes: when this process dies, however that happens, they close and the browser ends as well
  const child = spawn(browser, ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, `--window-size=${width},${height}`, "--no-first-run", "--mute-audio", "--ignore-gpu-blocklist", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const cleanUp = () => { child.kill(); remove(profile); remove(TURN); }, stopped = () => process.exit(1), signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  process.once("exit", cleanUp);
  for (const signal of signals) process.once(signal, stopped); // which by themselves skip "exit"
  const commands = child.stdio[3] as Writable, answers = child.stdio[4] as Readable;
  const pending = new Map<number, { resolve(v: any): void; reject(e: Error): void }>();
  let next = 1, session: string | undefined;
  const send = (method: string, params: object = {}) => new Promise<any>((resolve, reject) => {
    if (child.exitCode !== null) throw new Error("the browser stopped");
    pending.set(next, { resolve, reject });
    commands.write(`${JSON.stringify({ id: next++, method, params, sessionId: session })}\0`);
  });
  child.on("exit", () => { for (const p of pending.values()) p.reject(new Error("the browser stopped")); });
  for (const pipe of [commands, answers]) pipe.on("error", () => {}); // it stopped, which is told above

  const picture = async (file: string) => {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, Buffer.from(data, "base64"));
  };
  /** Looks something up in the page: the expression may use `await` and `shot("name.png")`. */
  const run = async (expression: string) => {
    const r = await send("Runtime.evaluate", { expression: `(async () => JSON.stringify(await (async () => (${expression}))()))()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
  };

  const mouse = (type: string, x: number, y: number, more: object = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...more });
  const move = (x: number, y: number) => mouse("mouseMoved", x, y);
  const click = async (x: number, y: number, button: Button = "left") => {
    await move(x, y);
    await sleep(HOLD_MS);
    await mouse("mousePressed", x, y, { button, clickCount: 1 });
    await sleep(HOLD_MS);
    await mouse("mouseReleased", x, y, { button, clickCount: 1 });
    await sleep(HOLD_MS);
  };
  const drag = async (x: number, y: number, toX: number, toY: number, button: Button = "left") => {
    const buttons = { left: 1, right: 2, middle: 4 }[button], steps = 12;
    await move(x, y);
    await sleep(HOLD_MS);
    await mouse("mousePressed", x, y, { button, clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
      await sleep(HOLD_MS);
      await mouse("mouseMoved", x + (toX - x) * i / steps, y + (toY - y) * i / steps, { button, buttons });
    }
    await sleep(HOLD_MS);
    await mouse("mouseReleased", toX, toY, { button, clickCount: 1 });
  };
  const wheel = (x: number, y: number, deltaY: number) => mouse("mouseWheel", x, y, { deltaX: 0, deltaY });
  /** One key, held for `ms`: a character, or a name such as "Enter". */
  const press = async (key: string, ms = 30) => {
    const text = key.length === 1 ? key : key === "Enter" ? "\r" : undefined;
    const params = { key, windowsVirtualKeyCode: KEY_CODES[key] ?? key.toUpperCase().charCodeAt(0), code: codeOf(key) };
    await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...params, text });
    await sleep(ms);
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
  };
  const type = async (text: string) => { for (const key of text) await press(key); };

  const hear = async (m: any) => {
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p?.reject(new Error(m.error.message)); else p?.resolve(m.result); }
    else if (m.method === "Runtime.consoleAPICalled" && /^(error|warning)$/.test(m.params.type)) log(`[${m.params.type}] ${m.params.args.map((a: any) => a.value ?? a.description).join(" ")}`);
    else if (m.method === "Log.entryAdded" && m.params.entry.source === "rendering") log(`[${m.params.entry.level}] ${m.params.entry.text}`);
    else if (m.method === "Runtime.exceptionThrown") log(`[exception] ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
    else if (m.method === "Runtime.bindingCalled") { await picture(m.params.payload); await send("Runtime.evaluate", { expression: "window.__shotDone?.()" }); }
  };
  let rest = "";
  answers.setEncoding("utf8").on("data", (text: string) => {
    const messages = (rest + text).split("\0");
    rest = messages.pop()!;
    for (const m of messages) void hear(JSON.parse(m));
  });
  const { targetInfos } = await send("Target.getTargets");
  ({ sessionId: session } = await send("Target.attachToTarget", { targetId: targetInfos.find((t: any) => t.type === "page").targetId, flatten: true }));
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Runtime.addBinding", { name: "__shot" });
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.shot = (file) => new Promise((done) => { window.__shotDone = done; window.__shot(file); }); window.sleep = (ms) => new Promise((r) => setTimeout(r, ms));" });
  const go = (to: string) => send("Page.navigate", { url: to });
  await go(url);

  const close = async () => {
    const ended = new Promise((resolve) => { child.once("exit", resolve); });
    await send("Browser.close").catch(() => undefined);
    await Promise.race([ended, sleep(3000)]);
    process.off("exit", cleanUp);
    for (const signal of signals) process.off(signal, stopped);
    cleanUp();
  };
  return { run, picture, go, move, click, drag, wheel, press, type, close };
}
