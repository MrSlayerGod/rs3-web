/**
 * Opens a page in a headless browser and takes pictures, so that work on the client can be checked without the app's
 * browser. The browser and its throw-away profile are gone afterwards.
 * Usage: node tools/shot.ts <url> <out.png> [--size 1280x800] [--wait seconds] [--js "expression"]...
 * Each --js runs after the wait, in order, may use `await`, and prints its result as JSON; `shot("name.png")`
 * inside one takes an extra picture. Console errors and warnings are printed too.
 */
import { openPage } from "./browser.ts";

const args = process.argv.slice(2), positional: string[] = [], scripts: string[] = [];
let size = "1280x800", wait = 10;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--size") size = args[++i];
  else if (args[i] === "--wait") wait = Number(args[++i]);
  else if (args[i] === "--js") scripts.push(args[++i]);
  else positional.push(args[i]);
}
const [url, out] = positional;
if (!url || !out) throw new Error("usage: shot.ts <url> <out.png> [--size WxH] [--wait s] [--js code]...");
const [width, height] = size.split("x").map(Number), page = await openPage(url, { width, height }, console.log);
try {
  await new Promise((r) => setTimeout(r, wait * 1000));
  for (const script of scripts) console.log(await page.run(script).then((value) => JSON.stringify(value), (e) => `[exception] ${e.message}`));
  await page.picture(out);
} finally {
  await page.close();
  process.exit();
}
