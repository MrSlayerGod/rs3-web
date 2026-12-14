/**
 * Plays the game in a headless browser by the numbers of the interface, with real mouse and keyboard events, and takes pictures.
 *   node tools/use-ui.ts <url> <folder for pictures> [--size 1600x900] "<step>" ...
 * click|rclick|hover|wait <component>[,<child>]   waits until it is on the screen, as 1431:0,6
 * at|rat|move <x> <y>   drag <x> <y> <to x> <to y>   wheel <x> <y> <amount>   the same by place on the screen
 * key <name>   type <text>   sleep <ms>   pic <name>   js <expression>   the page has window.rs3, with the interface in rs3.ui.hud
 * Errors of the page are printed, each once.
 */
import path from "node:path";
import { openPage } from "./browser.ts";

const args = process.argv.slice(2), sized = args.indexOf("--size"), [width, height] = (sized >= 0 ? args.splice(sized, 2)[1] : "1600x900").split("x").map(Number);
const [url, folder, ...steps] = args;
if (!url || !folder || !steps.length) throw new Error('usage: use-ui.ts <url> <folder> [--size WxH] "<step>" ...');
/** A first visit loads the whole interface and the world. */
const WAIT_MS = 90_000, BETWEEN_MS = 150;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const seen = new Set<string>(), page = await openPage(url, { width, height }, (line) => { if (!seen.has(line)) { seen.add(line); console.log(line); } });

/** The middle of a component, once it is on the screen. */
async function middle(on: string) {
  const [, group, id, child] = /^(\d+):(\d+)(?:,(\d+))?$/.exec(on)!.map(Number), uid = group * 65536 + id;
  for (const until = Date.now() + WAIT_MS; Date.now() < until; await sleep(200)) {
    const box = await page.run(`(() => { const hud = rs3.ui?.hud; return hud?.layout().shown.get(${child >= 0 ? `hud.components.child(${uid}, ${child})` : uid})?.box ?? null; })()`).catch(() => null);
    if (box?.width && box.height) return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)] as const;
  }
  throw new Error(`${on} did not come on the screen`);
}

const picture = (name: string) => page.picture(path.join(folder, `${name}.png`));
try {
  for (const step of steps) {
    const [what, ...rest] = step.split(" "), [x, y, toX, toY] = rest.map(Number), text = rest.join(" ");
    const actions: Record<string, () => Promise<unknown>> = {
      click: async () => page.click(...await middle(text)), rclick: async () => page.click(...await middle(text), "right"), hover: async () => page.move(...await middle(text)), wait: () => middle(text),
      at: () => page.click(x, y), rat: () => page.click(x, y, "right"), move: () => page.move(x, y), drag: () => page.drag(x, y, toX, toY), wheel: () => page.wheel(x, y, toX),
      key: () => page.press(text), type: () => page.type(text), sleep: () => sleep(x), pic: () => picture(text), js: async () => console.log(JSON.stringify(await page.run(text))),
    };
    if (!actions[what]) throw new Error(`steps: ${Object.keys(actions).join(", ")}`);
    await actions[what]();
    await sleep(BETWEEN_MS);
  }
} catch (error) {
  console.error((error as Error).message);
  await picture("failed");
  process.exitCode = 1;
}
await page.close();
process.exit();
