/**
 * Plays the interface with our real server and tells what came of every step, in seconds and without a browser. No pictures: tools/use-ui.ts takes those.
 *   node tools/try-ui.ts <step> ...     a step is a word with its arguments behind "=", e.g. click=1431:0,6
 * click=<component>[,<child>][/<option>]   what a player does; options count from 1
 * list=<group>                             what can be clicked there now
 * window=<number>,<group>...               the server opens a big window with these interfaces in its parts
 * modal=<component>,<group>                the server opens an interface in a place
 * varbit=<id>,<value>  varp=<id>,<value>  varc=<id>,<value>  script=<id>,<argument>...
 */
import { nameOf, type ComponentName } from "../packages/rs3-server/src/components.ts";
import { namesOf, place } from "./ui/cache.ts";
import { startGame } from "./ui/game.ts";

/** How many packets of one kind are told about one by one. */
const MOST = 12;

const names = await namesOf("interface"), componentNames = await namesOf("component"), game = await startGame();
const { player } = game, label = (group: number) => `${group} ${names.get(group) ?? ""}`;
/** A packet without its type, with components written as people do. */
const short = ({ type, ...rest }: { type: string }) => `${type} ${Object.entries(rest).map(([key, value]) => `${key}=${["component", "parent", "on"].includes(key) && typeof value === "number" ? `${place(value)} ${componentNames.get(value) ?? ""}`.trim() : JSON.stringify(value)}`).join(" ")}`.slice(0, 200);

function list(group: number) {
  for (const { uid, definition } of game.placed()) {
    const made = game.hud.components.origin(uid), parent = made?.parent ?? uid, options = definition.menuOptions.flatMap((text, i) => (text ? [`/${i + 1} ${text}`] : []));
    if (parent >>> 16 === group && options.length) console.log(`  ${nameOf(parent)}${made ? `,${made.index}` : ""}  ${componentNames.get(parent)?.split("__").at(-1) ?? ""}  ${definition.actionName ?? ""}  ${options.join("  ")}`);
  }
}

if (game.errors.length) console.log("errors at the start:", game.errors);
for (const step of process.argv.slice(2)) {
  const [, word, rest] = /^(\w+)=(.*)$/.exec(step) ?? [], args = (rest ?? "").split(","), numbers = args.map(Number);
  console.log(`--- ${step}`);
  const steps: Record<string, () => ReturnType<typeof game.act> | ReturnType<typeof game.click> | void> = {
    click: () => { const [on, option = "1"] = rest.split("/"); return game.click(on, Number(option)); },
    list: () => list(numbers[0]),
    window: () => game.act(() => player.screen.openWindow(numbers[0], ...numbers.slice(1))),
    modal: () => game.act(() => player.screen.openModal(numbers[1], args[0] as ComponentName)),
    varbit: () => game.act(() => player.vars.setBit(numbers[0], numbers[1])),
    varp: () => game.act(() => player.vars.set(numbers[0], numbers[1])),
    varc: () => game.act(() => player.send({ type: "varcs", numbers: [{ id: numbers[0], value: numbers[1] }], texts: [] })),
    script: () => game.act(() => player.screen.script(numbers[0], ...args.slice(1).map((a) => (/^-?\d+$/.test(a) ? Number(a) : a)))),
  };
  if (!steps[word]) throw new Error(`steps: ${Object.keys(steps).join(", ")}`);
  const came = await steps[word]();
  if (word === "list") continue;
  if (!came) { console.log("  that is not on the screen"); continue; }
  for (const key of ["opened", "closed", "appeared", "vanished"] as const) if (came[key].length) console.log(`  ${key}: ${came[key].map(label).join(", ")}`);
  for (const packet of came.sent) console.log("  client:", short(packet));
  for (const packet of came.received.slice(0, MOST)) console.log("  server:", short(packet));
  if (came.received.length > MOST) console.log(`  server: ${came.received.length - MOST} more`);
  if (came.unheard.length) console.log("  no handler (game.onButton) for:", came.unheard.join("; "));
  if (Object.values(came).every(({ length }) => !length)) console.log("  nothing happened");
  for (const error of came.errors) console.log("  ERROR", error);
}
process.exit(0);
