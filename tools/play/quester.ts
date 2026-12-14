// For playing quests by the mouse: what player.ts has, and long ways with doors, talks with who walks about, the journal (docs/TEAMWORK.md).
import path from "node:path";
import { GroupStore } from "../../cache-service/src/store.ts";
import { findRoute } from "../../packages/rs3-collision/src/route.ts";
import { WalkRegions } from "../../packages/rs3-collision/src/walkRegions.ts";
import { DIRECTIONS } from "../../packages/rs3-protocol/src/index.ts";
import { join, sleep } from "./player.ts";
export { sleep };

type Tile = { x: number; y: number; plane: number };
/** A walk that gets nowhere for so long is given up; after so many tries without a step a door may have been closed again, by itself or by somebody. */
const NO_PROGRESS_MS = 60_000, TRIES = 3;
const cache = path.resolve(import.meta.dirname, "../../.local/cache"), ANSWERS = ["1188:8", "1188:13", "1188:18", "1188:23", "1188:28"], FAR = 13;

export async function quester(url: string, tag: string) {
  const me = await join(url, tag), map = new WalkRegions(new GroupStore(cache)), open = new WalkRegions(new GroupStore(cache)), doors = new Map<string, { id: number; x: number; y: number; plane: number }>(), done = new Set<string>();
  const here = () => me.run("({...L.me(),plane:rs3.me.plane})") as Promise<Tile>;
  const load = async ({ x, y, plane }: Tile) => {
    await map.loadAround(x, y); await open.loadAround(x, y);
    const shut = open.map.near(x, y, plane, 31).filter((l) => l.type < 4 && open.config(l.id)?.options?.includes("Open"));
    for (const l of shut) doors.set(`${l.x},${l.y},${l.plane}`, l);
    if (shut.length) open.map.change(shut, []);
  };
  /** Walks there by clicks on the ground, opening the doors on the way. */
  const walk = async (x: number, y: number) => {
    done.clear();
    for (let i = 0, stuck = 0, last = "", since = Date.now(); i < 150; i++) {
      const at = await here(), place = `${at.x},${at.y},${at.plane}`;
      if (Math.max(Math.abs(at.x - x), Math.abs(at.y - y)) <= 1) return;
      if (place !== last) { last = place; since = Date.now(); }
      else if (Date.now() - since > NO_PROGRESS_MS) { await me.pic("walk-FAIL"); throw new Error(`cannot get to ${x},${y}: no step from ${place} for ${NO_PROGRESS_MS / 1000} seconds, doors tried: ${[...done].join(" ") || "none"}`); }
      await load(at); await load({ x, y, plane: at.plane });
      const way: Tile[] = []; let to = at, shut: typeof doors extends Map<string, infer D> ? D | undefined : never;
      for (const d of findRoute(open.map, at.x, at.y, at.plane, x, y)) {
        const next = { x: to.x + DIRECTIONS[d][0], y: to.y + DIRECTIONS[d][1], plane: at.plane }, door = map.map.canStep(to.x, to.y, at.plane, d) ? undefined : [to, next].map((t) => doors.get(`${t.x},${t.y},${t.plane}`)).find((l) => l && !done.has(`${l.x},${l.y}`));
        if (door) { shut = door; break; }
        way.push(to = next);
        if (way.length >= FAR) break;
      }
      if (shut && way.length < 2) {
        done.add(`${shut.x},${shut.y}`);
        await me.loc(shut.id, shut.x, shut.y, "Open").catch(() => me.say("open already?", shut)); await sleep(2000); continue;
      }
      if (!way.length) throw new Error(`no way from ${at.x},${at.y} to ${x},${y}`);
      let spot: { x: number; y: number } | null = null;
      for (let d = way.length; d >= 1 && !spot; d -= d > 4 ? 2 : 1) { const t = way[d - 1]; spot = await me.run(`(()=>{const s=L.tileSpot(${t.x},${t.y});return s&&!rs3.world.actorsAt(s.x,s.y).length&&!L.anyLoc(s.x,s.y)?s:null})()`); }
      if (!spot) { await me.turn("ArrowLeft", 350); if (++stuck % 6 === 5) await me.turn("ArrowUp", 300); if (stuck % TRIES === 0) done.clear(); await sleep(250); continue; }
      await me.p.click(spot.x, spot.y); await sleep(700); await me.until("arriving", "!L.me().moving", 40);
      const now = await here(); if (now.x === at.x && now.y === at.y) { await me.turn("ArrowLeft", 350); if (++stuck % TRIES === 0) done.clear(); } else stuck = 0;
    }
    throw new Error(`cannot get to ${x},${y}`);
  };
  /** Picks an option of an NPC until they answer, though they walk out from under the mouse. */
  const meet = async (id: number, verb = "Talk to") => {
    for (let i = 0; i < 60; i++) {
      const s = await me.run(`L.npcSpot(${id})`);
      if (!s) { await me.turn("ArrowLeft", 250); await sleep(250); continue; }
      await me.p.move(s.x, s.y); await sleep(80);
      const hovered: [string, string][] = await me.run("L.hovered()");
      if (hovered[0]?.[0] === verb) await me.p.click(s.x, s.y); else if (hovered.some(([v]) => v === verb)) await me.choose(s.x, s.y, verb).catch(() => {}); else continue;
      if (await me.until("", "L.seen().includes(1184)||L.seen().includes(1191)", 12).catch(() => false)) { await sleep(600); return; }
    }
    throw new Error(`NPC ${id} does not answer`);
  };
  /** Picks the n-th answer of a choice, from 0. */
  const pick = async (n: number, pic?: string) => { await me.until("a choice", "L.seen().includes(1188)"); await sleep(600); if (pic) await me.pic(pic); await me.press(ANSWERS[n]); await sleep(700); };
  /** Shows the backpack, which is closed for a new character. */
  const bag = async () => { if (!(await me.run("L.seen().includes(1473)"))) { await me.press("1431:0", 7); await sleep(1500); } };
  /** Takes what lies on the ground, or on a table so high. */
  const take = async (x: number, y: number, height = 0) => {
    for (let i = 0; i < 14; i++) {
      const p = await me.run(`L.spot(${x}+.5,${y}+.5,${height},()=>true,0)`);
      if (p) for (const [dx, dy] of [[0, 0], [0, -8], [8, 0], [-8, 0], [0, 8], [0, -16]]) { await me.p.move(p.x + dx, p.y + dy); await sleep(250); if ((await me.run("L.hovered()") as string[][]).some(([v]) => v === "Take")) { await me.choose(p.x + dx, p.y + dy, "Take"); await sleep(3500); return; } }
      await me.turn("ArrowLeft", 250); await sleep(300);
    }
    throw new Error(`nothing to take at ${x},${y}`);
  };
  /** A picture of the journal of a quest, by its name; it has to be among the rows that the list shows first. */
  const journal = async (pic: string, quest: string) => {
    const listed = quest.replace(/^(The|An?) (.*)$/, "$2, $1"); // as the list has it
    for (let i = 0; i < 4 && !(await me.run(`!!L.box("1433:6",2)`)); i++) { await me.hold("Escape", 60); await sleep(1500); }
    await me.press("1433:6", 2); await sleep(3500);
    const r = await me.run(`(()=>{for(const [u,n] of rs3.ui.hud.layout().shown)if(u>>>16===1783&&n.definition.content.kind==="text"&&n.definition.content.text.replace(/<[^>]*>/g,"")===${JSON.stringify(listed)})return n.box;return null})()`);
    if (!r) throw new Error(`the list does not show ${quest}`);
    await me.choose(Math.round(r.x + Math.min(60, r.width / 2)), Math.round(r.y + r.height / 2), "View Quest Journal"); await sleep(2500); await me.pic(pic);
    await me.hold("Escape", 60); await sleep(1500);
  };
  return { ...me, here, walk, meet, pick, bag, take, journal };
}
export type Quester = Awaited<ReturnType<typeof quester>>;
