// Plays in a headless browser with the mouse and keyboard only. The page is looked into, never acted on.
import fs from "node:fs";
import path from "node:path";
import { openPage, type Button } from "../browser.ts";
const FOLDER = path.resolve(import.meta.dirname, "../../.local/pictures");
fs.mkdirSync(FOLDER, { recursive: true });
export const PICS = `${FOLDER}/`;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LOOK = `(() => { const U=(n)=>{const [g,k]=n.split(":").map(Number);return g*65536+k;}, hud=()=>rs3.ui.hud;
window.L={
 box(on,child=-1){ if(!rs3.ui)return null; let u=U(on); if(child>=0){u=hud().components.child(u,child); if(u===undefined)return null;} const n=hud().layout().shown.get(u); return n?n.box:null; },
 open(){ return rs3.ui?[...hud().mounts.values()].map(m=>m.group):[]; },
 seen(){ const s=hud().layout().shown; return [...hud().mounts].filter(([u])=>s.has(u)).map(([u,m])=>m.group); },
 me(){ return rs3.me&&{x:Math.floor(rs3.me.x),y:Math.floor(rs3.me.y),moving:rs3.me.movement.moving}; },
 bit(n){ return rs3.ui?.varbit(n); },
 items(c=93){ return [...(hud().player.containers.get(c)?.entries()??[])].map(([s,h])=>[s,h.item??h.id,h.amount]); },
 hovered(){ return rs3.ui.menu.hovered.map(e=>[e.verb,e.name.replace(/<[^>]*>/g,"")]); },
 text(on){ const c=hud().components.get(U(on)).content; return c.text; },
 npcs(id){ const m=rs3.me; return [...rs3.entities.all].filter(b=>b.who.npc&&(b.id===id)).sort((a,b)=>Math.hypot(a.x-m.x,a.y-m.y)-Math.hypot(b.x-m.x,b.y-m.y)); },
 spot(x,y,h,ok,reach=170){ const p=rs3.world.screenOf(x,y,rs3.me.plane,h); if(!p)return null; let out=null,edge=null;
  for(let r=0;r<=reach&&!out;r+=10){ const n=Math.max(1,Math.round(r*6.28/14)); for(let i=0;i<n&&!out;i++){ const px=Math.round(p.x+Math.cos(i/n*6.283)*r),py=Math.round(p.y+Math.sin(i/n*6.283)*r); if(px<5||py<5||px>innerWidth-5||py>innerHeight-5||rs3.ui.covers(px,py))continue; if(ok(px,py)){ if([[5,0],[-5,0],[0,5],[0,-5]].every(([a,b])=>ok(px+a,py+b)))out={x:px,y:py}; else edge??={x:px,y:py}; } } } return out??edge; },
 npcSpot(id){ for(const b of L.npcs(id)){ const s=L.spot(b.x,b.y,0.8,(x,y)=>rs3.world.actorsAt(x,y)[0]?.key===b.key,60); if(s)return s; } return null; },
 locAt(id,x,y){ const D=devicePixelRatio; const p=rs3.world.pickAt(x*D|0,y*D|0,innerWidth*D|0,innerHeight*D|0); if(p?.kind==="loc"&&p.id===id)return true; return rs3.world.actorsAt(x,y).some(({key})=>rs3.entities.movingLocs.get(key)?.id===id); },
 anyLoc(x,y){ const D=devicePixelRatio; const q=rs3.world.pickAt(x*D|0,y*D|0,innerWidth*D|0,innerHeight*D|0); return q?.kind==="loc"&&(rs3.world.locInfo(q)?.options??[]).some(Boolean); },
 locSpot(id,x,y,h=0.8){ return L.spot(x+.5,y+.5,h,(a,b)=>L.locAt(id,a,b)); },
 scan(id){ for(let y=60;y<innerHeight-60;y+=18)for(let x=100;x<innerWidth-340;x+=18)if(!rs3.ui.covers(x,y)&&L.locAt(id,x,y))return{x,y}; return null; },
 tileSpot(x,y){ return L.spot(x+.5,y+.5,0,(a,b)=>{const t=rs3.world.pickTile(a,b);return !!t&&t.x===x&&t.y===y;},60); },
 fps(){ return new Promise(done=>{const t=[];let l=performance.now();const f=n=>{t.push(n-l);l=n;if(t.length<120)requestAnimationFrame(f);else{t.sort((a,b)=>a-b);done([t[60].toFixed(1),t[114].toFixed(1),t[119].toFixed(1)]);}};requestAnimationFrame(f);}); },
};return 1})()`;

export async function join(url: string, tag: string, size = { width: 1280, height: 800 }) {
  const t0 = Date.now(), say = (...a: unknown[]) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${tag}`, ...a.map((x) => typeof x === "string" ? x : JSON.stringify(x)));
  const seen = new Set<string>();
  const p = await openPage(url, size, (l) => { if (!seen.has(l)) { seen.add(l); say(l.slice(0, 900)); } });
  const run = p.run;
  const until = async (what: string, expression: string, seconds = 60) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(150)) if (await run(expression).catch(() => false)) return true;
    await p.picture(`${PICS}${tag}-FAIL.png`);
    throw new Error(`waited in vain for ${what}: step ${await run("L.bit(39917)")} at ${JSON.stringify(await run("L.me()"))}, open ${JSON.stringify(await run("L.seen()"))}`);
  };
  const look = async () => { for (let i = 0; i < 200; i++) { if (await run("typeof rs3")!=="undefined" && await run("!!window.rs3").catch(() => false)) break; await sleep(200); } await run(LOOK); };
  const pic = async (name: string) => { await p.picture(`${PICS}${tag}-${name}.png`); };
  const center = async (on: string, child = -1) => { const b = await run(`L.box("${on}",${child})`); return b && { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
  const press = async (on: string, child = -1, button: Button = "left") => { await until(`component ${on} ${child}`, `!!L.box("${on}",${child})`, 20); const c = (await center(on, child))!; await p.click(c.x, c.y, button); return c; };
  /** Picks a line of the right-click menu at a point. */
  const choose = async (x: number, y: number, verb: string, name = "") => {
    await p.move(x, y); await sleep(250);
    const hovered: [string, string][] = await run("L.hovered()");
    const isIt = ([v, n]: [string, string]) => v.toLowerCase() === verb.toLowerCase() && n.includes(name);
    if (hovered[0] && isIt(hovered[0]) ) { const now = await run('L.hovered()[0]'); await p.click(x, y); if (!isIt(now ?? ['', ''])) say('hover changed', verb, now); else say('click', now); return; }
    const index = hovered.findIndex(isIt);
    if (index < 0) throw new Error(`no ${verb} ${name} at ${x},${y}: ${JSON.stringify(hovered)}`);
    await p.click(x, y, "right"); await sleep(400);
    const row = await run(`[...rs3.ui.hud.layout().shown].filter(([u,n])=>u>>>16===1322&&n.definition.content.kind==="rectangle"&&rs3.ui.hud.components.listenerOf(u,"mouserepeat")&&n.box.height<40).map(([,n])=>[n.box.x,n.box.y,n.box.width,n.box.height])`);
    const rows = (row as number[][]).sort((a, b) => a[1] - b[1]);
    if (!rows[index]) { await pic("menu-FAIL"); throw new Error(`no row ${index} in the menu: ${JSON.stringify(row)} ${JSON.stringify(hovered)}`); }
    const [rx, ry, rw, rh] = rows[index]; await p.click(rx + Math.min(rw / 2, 60), ry + rh / 2);
  };
  const turn = async (key: string, ms: number) => { await p.press(key, ms); };
  /** Finds a thing of the world on the screen, turning the camera when it is out of sight. */
  const seek = async (what: string, spot: string) => {
    for (let i = 0; i < 12; i++) { const at = await run(spot); if (at) return at as { x: number; y: number }; await turn("ArrowLeft", 250); if (i === 5) await turn("ArrowUp", 300); await sleep(350); }
    await pic("seek-FAIL"); throw new Error(`cannot see ${what}`);
  };
  const npc = async (id: number, verb: string) => { for (let tries = 4; ; ) { const { x, y } = await seek(`npc ${id}`, `L.npcSpot(${id})`); try { return await choose(x, y, verb); } catch (e) { if (!--tries) throw e; say("it moved away from the mouse"); } } };
  const loc = async (id: number, tx: number, ty: number, verb: string, h = 0.8) => { const { x, y } = await seek(`loc ${id}`, `L.locSpot(${id},${tx},${ty},${h})`); await choose(x, y, verb); };
  const walk = async (x: number, y: number) => { const s = await seek(`tile ${x},${y}`, `L.tileSpot(${x},${y})`); await p.click(s.x, s.y); };
  /** Walks near a place by clicking tiles in that direction. */
  const toward = async (x: number, y: number) => {
    for (let i = 0; i < 50; i++) {
      const at = await run("L.me()"), left = Math.hypot(x - at.x, y - at.y); if (left < 2.5) return;
      const spot = await run(`(()=>{const m=L.me(),left=${left};for(let d=Math.min(left,12);d>=1;d--){const s=L.tileSpot(Math.round(m.x+(${x}-m.x)*d/left),Math.round(m.y+(${y}-m.y)*d/left));if(s&&rs3.world.actorsAt(s.x,s.y).length===0&&!L.anyLoc(s.x,s.y))return s;}return null;})()`);
      if (!spot) { await turn("ArrowLeft", 250); const q = () => Math.round(Math.random() * 8 - 4), other = await run(`L.tileSpot(${at.x + q()},${at.y + q()})`); if (other) { await p.click(other.x, other.y); await sleep(900); await until("arriving", "!L.me().moving", 30); } continue; }
      await p.click(spot.x, spot.y); await sleep(900); await until("arriving", "!L.me().moving", 30);
      const now = await run("L.me()"); if (now.x === at.x && now.y === at.y) { await turn("ArrowLeft", 350); const r = () => Math.round(Math.random() * 6 - 3), side = await run(`L.tileSpot(${x + r()},${y + r()})`); if (side) { await p.click(side.x, side.y); await sleep(900); await until("arriving", "!L.me().moving", 30); } }
    }
    throw new Error(`cannot get to ${x},${y}`);
  };
  const slot = async (id: number): Promise<number> => { await until(`item ${id}`, `L.items().some(i=>i[1]===${id})`, 30); return await run(`L.items().find(i=>i[1]===${id})[0]`); };
  const item = async (id: number, verb: string) => { const c = (await center("1473:5", await slot(id)))!; await choose(c.x, c.y, verb); };
  let boxSaid = false;
  const BUTTON: Record<number, number> = { 1184: 15, 1191: 15, 1189: 20, 1186: 8 };
  const page = `[1184,1191,1189,1186].find(g=>L.seen().includes(g))`;
  /** Reads a dialogue to its end, clicking on; `how` may use the keyboard instead. */
  const read = async (name = "", least = 1) => {
    await until("a dialogue page", `!!${page}`, 60);
    let n = 0;
    for (;;) {
      const g = await run(page); if (!g) { let more = false; for (let i = 0; i < 8; i++) { await sleep(200); if (await run(page)) { more = true; break; } } if (!more) break; continue; }
      const group = g as number, key = await run(`JSON.stringify([rs3.ui.hud.layout().shown.get(${group * 65536 + (group === 1186 ? 3 : group === 1189 ? 3 : 10)})?.definition.content.text])`);
      if (n === 0) { await sleep(500); if (group === 1189 && !boxSaid) { boxSaid = true; say('item box', await run(`['1189:0','1189:2','1189:3'].map(b=>L.box(b))`)); } if (name) await pic(name); }
      await press(`${group}:${BUTTON[group]}`); n++;
      for (let i = 0; i < 15; i++) { await sleep(150); const now = await run(page); if (!now) break; const k = await run(`JSON.stringify([rs3.ui.hud.layout().shown.get(${"" + (now as number) * 65536}+${(now as number) === 1186 || (now as number) === 1189 ? 3 : 10})?.definition.content.text])`); if (k !== key) break; }
      if (n > 40) throw new Error("endless dialogue");
    }
    if (n < least) throw new Error(`only ${n} pages`);
    return n;
  };
  const step = () => run("L.bit(39917)") as Promise<number>;
  const ready = async () => { await look(); await until("the screen", "!!rs3.me&&!!rs3.ui&&rs3.ui.hud.cycles>3&&!rs3.ui.hud.busy", 150); await sleep(1500); };
  return { ...p, p, tag, say, until, look, ready, pic, press, center, choose, turn, toward, seek, npc, loc, walk, item, slot, read, step, hold: (key: string, ms: number) => p.press(key, ms), key: (key: string) => p.press(key) };
}
export type Me = Awaited<ReturnType<typeof join>>;
