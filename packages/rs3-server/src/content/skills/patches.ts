import { HIGH_RESOLUTION } from '../../../../rs3-mechanics/src/chance.ts';
import { cropStep, growthWord, growCrop, nextCropTick, savesHarvestLife } from '../../../../rs3-mechanics/src/farming.ts';
import type { PlacedLoc } from '../../../../rs3-collision/src/walkMap.ts';
import type { Content } from '../../content.ts';
import { definitions } from '../../definitions.ts';
import { attempt, earn } from '../../effects.ts';
import { gather } from '../../gathering.ts';
import { productsOf, type Menu } from '../../makeMenu.ts';
import { chooseToMake } from '../../makeWindow.ts';
import type { Player } from '../../player.ts';
import { nextGo, refusal } from '../../production.ts';
import { recipeOf } from '../../recipes.ts';
import { held, room, takeAll } from '../../storage.ts';
import { FULL, repeat, stillAt } from '../../repeat.ts';
import { chooseTool, hasTool } from '../../toolbelt.ts';
import { TICK_MS, type World } from '../../world.ts';
import { HATCHETS } from './woodcutting.ts';

export interface Patch { loc: number; varbit: number; family: number; enum: number; menu: number; health?: number; flower?: number; only?: number[] }
export interface Crop { seed: number; plant: number; family: number; level: number; name: string; entry?: number; produce?: number; harvestXp: number; checkXp: number; lives?: number; picks?: number; yield?: number; regrow?: number; low?: number; high?: number; unresolved?: string }
export const PATCHES = definitions<Patch>('mechanics/patches'), CROPS = definitions<Crop>('wiki/crops');
const BY_LOC = new Map(PATCHES.map(p => [p.loc, p]));
const CANS = [5331, 5333, 5334, 5335, 5336, 5337, 5338, 5339, 5340];
const FIVE_MINUTES = 300_000, CLOCK = 'farming next growth', GROWTH_TICKS = 500;
/** The cache's list of planting categories and their names, 17465 and 17467 [C]; whether the live game opens the window with the whole list or one category is DERIVED. */
const MENU = { root: 17465, names: 17467 };
/** Varp farming_focus_loc [C]: client script 7163 compares the patch it names with what a crop asks for; without it every crop is locked. */
const FOCUS_LOC = 13844;
/** The kind of need that is a kind of patch (recipes.ts), and its numbers. */
const PATCH_NEED = 62, PATCH_NEEDS = [336, 337, 338, 339, 340, 341, 342, 343, 344, 345, 346, 347, 348];
/** DOCUMENTED: the chance that a go with the rake clears a stage, at level 1 and 99 (wiki "Weeds" revision 37240785). */
const RAKING = { low: 180, high: 255 };
/** Item param of a hatchet: the player's movement with it (cache 20261212, as in woodcutting.ts). */
const HATCHET_SWING = 8822;
/** DOCUMENTED: flowers that give more from levels 35, 55 and 65 (wiki "Farming" revision 37325555; "Starbloom flower seed" revision 37264250 has 12 of these). */
const MORE_FLOWERS = [5096, 5097, 5098, 58976];
const key = (patch: Patch, field: string) => `farming ${patch.varbit} ${field}`;
const get = (p: Player, patch: Patch, field: string) => p.counters.get(key(patch, field)) ?? 0;
const put = (p: Player, patch: Patch, field: string, value: number) => p.counters.set(key(patch, field), value);
const state = (p: Player, patch: Patch) => p.vars.bit(patch.varbit);
const set = (p: Player, patch: Patch, value: number) => p.vars.setBit(patch.varbit, value);
const word = (world: World, patch: Patch, value: number) => { const raw = world.data.list(patch.enum)?.get(value); return typeof raw === 'number' ? growthWord(raw) : undefined; };
const form = (world: World, patch: Patch, value: number) => { const id = world.ground.config(patch.loc)?.morph?.ids[value]; return id === undefined ? undefined : world.ground.config(id); };
const options = (world: World, patch: Patch, value: number) => form(world, patch, value)?.options?.filter((s): s is string => !!s) ?? [];
const cropOf = (p: Player, patch: Patch) => CROPS.find(c => c.seed === get(p, patch, 'seed'));
const initial = (world: World, crop: Crop) => Number(world.data.item(crop.plant)?.params[90]);

/** Read all states at startup, not a copied stage table. Kept public for the complete-chain audit. */
export function cropChain(world: World, patch: Patch, crop: Crop): number[] {
  const states: number[] = []; let value = initial(world, crop);
  while (Number.isInteger(value) && !states.includes(value) && states.length < 256) {
    if (!form(world, patch, value)) return [];
    states.push(value); const step = word(world, patch, value);
    if (!step) return [];
    if ((step.flags & 32) || !step.growthStep) return states;
    value = cropStep(value, step.growthStep);
  }
  return [];
}
const loaded = new WeakMap<World, Promise<void>>();
export function loadPatches(world: World): Promise<void> {
  let ready = loaded.get(world);
  if (!ready) {
    ready = (async () => { await world.ground.loadConfigs?.(PATCHES.map(p => p.loc)); await world.ground.loadConfigs?.([...new Set(PATCHES.flatMap(p => world.ground.config(p.loc)?.morph?.ids ?? []).filter(id => id >= 0))]); })();
    loaded.set(world, ready);
  }
  return ready;
}
const currentMenus = new WeakMap<Player, Patch>();
/** Whether a need for a kind of patch is what this patch's own category asks for. */
const suits = (world: World, patch: Patch, need: number) => productsOf(world.data, patch.menu).some(entry => recipeOf(world.data, entry)?.unlocks.some(u => u.kind === PATCH_NEED && u.id === need));
const menuFor = (world: World, patch: Patch): Menu => {
  const categories = productsOf(world.data, MENU.root);
  return categories.includes(patch.menu) ? { ...MENU, categories } : { root: null, categories: [patch.menu] };
};
/** Which crop the chosen recipe actually plants, independently rechecked after the window closes. */
const canPlant = (p: Player, patch: Patch, c: Crop) => c.family === patch.family && !c.unresolved && (!patch.only || patch.only.includes(c.seed)) && (c.seed !== 37952 || patch.loc === 104327) && cropChain(p.world, patch, c).length > 1 && options(p.world,patch,cropChain(p.world,patch,c).at(-1)!).some(o=>/^(Harvest|Pick|Check-health)/.test(o));

/** Synchronise real elapsed time, including a stopped server. Only crops planted here get new private metadata. */
export function advancePatches(p: Player, now = Date.now()) {
  const next = p.counters.get(CLOCK);
  if (next === undefined) { p.counters.set(CLOCK, now + FIVE_MINUTES); return; }
  if (now < next) return;
  // Flowers first; their completion timestamp prevents retroactive protection of earlier allotment cycles.
  for (const patch of [...PATCHES].sort((a,b) => Number(b.family === 3) - Number(a.family === 3))) {
    const crop = cropOf(p, patch); if (!crop) continue;
    let at = Math.max(next, get(p, patch, 'since')), value = state(p, patch);
    const regrow = get(p, patch, 'regrow');
    if (regrow && crop.regrow && now >= regrow) {
      const restored = Math.min(crop.picks ?? 0, get(p, patch, 'left') + 1 + Math.floor((now - regrow) / (crop.regrow * 60_000)));
      put(p, patch, 'left', restored); put(p, patch, 'regrow', restored === crop.picks ? 0 : regrow + (1 + Math.floor((now - regrow) / (crop.regrow * 60_000))) * crop.regrow * 60_000);
      if (restored) showYield(p, patch, crop);
    }
    if (get(p, patch, 'checked') || get(p, patch, 'mature')) continue;
    for (let steps = 0; steps < 256; steps++) {
      const w = word(p.world, patch, value); if (!w || (w.flags & 32) || !w.growthStep) break;
      at = nextCropTick(at, w.minutes); if (at > now) break;
      const flower = patch.flower && BY_LOC.get(patch.flower), flowerCrop = flower && cropOf(p, flower), mature = flower && get(p, flower, 'mature');
      const protects = !!(flowerCrop && mature && mature <= at && (flowerCrop.seed === 14589 || flowerCrop.seed === 58976 || flowerCrop.seed === 5096 && [5318,5319,5322].includes(crop.seed) || flowerCrop.seed === 5097 && crop.seed === 5324 || flowerCrop.seed === 5098 && crop.seed === 5321));
      value = growCrop(value, w, p.world.random, protects);
      set(p, patch, value);
      if (options(p.world, patch, value).some(o => /^(Harvest|Pick|Check-health)/.test(o))) put(p, patch, 'mature', at);
      at += FIVE_MINUTES;
    }
  }
  p.counters.set(CLOCK, next + (Math.floor((now - next) / FIVE_MINUTES) + 1) * FIVE_MINUTES);
}

/** Patch interaction timing and modern animation choices are DERIVED from cache names; await a retail recording. */
export function patches(game: Content) {
  game.onStart(world => loadPatches(world));
  for (const id of PATCH_NEEDS) game.unlock(PATCH_NEED,id,p => { const patch=currentMenus.get(p);return !!patch && state(p,patch)===3 && suits(p.world,patch,id); });
  game.onEnter(p => {
    void loadPatches(p.world).then(() => {
      if (!p.world.online.includes(p)) return;
      advancePatches(p); p.counters.set(CLOCK, Date.now()+FIVE_MINUTES);
      // The timer counts from the start of the tick and the clock from a little later in it, so it comes some milliseconds early: it is this growth tick all the same.
      const later = () => p.world.after(GROWTH_TICKS, () => { if (!p.world.online.includes(p)) return; const now=Date.now(),due=p.counters.get(CLOCK)??now; advancePatches(p,due>now&&due-now<=2*TICK_MS?due:now); later(); }); later();
    });
  });
  game.onLeave(p => { advancePatches(p); p.counters.set(CLOCK,Date.now()+FIVE_MINUTES); });
  for (const patch of PATCHES) {
    const handle = (action: (p: Player, loc: PlacedLoc) => void | Promise<void>) => async (p: Player, loc: PlacedLoc) => { await loadPatches(p.world); advancePatches(p); await action(p,loc); };
    game.onLoc(patch.loc,'Inspect',handle(p => inspect(p,patch)));
    game.onLoc(patch.loc,'Rake',handle(async (p,loc) => {
      if (!hasTool(p,5341)) { p.message('You need a rake to do that.'); return; }
      await repeat(p,{every:3,animation:24913,ready:()=>stillAt(p,loc)&&state(p,patch)<3,act:()=>{ if(!attempt(p,'farming',HIGH_RESOLUTION,RAKING))return;p.give(6055);set(p,patch,state(p,patch)+1);earn(p,'farming',4); }}); // DOCUMENTED (the same page): with a full backpack the weeds fall to the ground
    }));
    game.onLoc(patch.loc,'Plant',handle(async (p,loc) => {
      if(state(p,patch)!==3)return;
      const available=CROPS.filter(c=>canPlant(p,patch,c)&&c.entry), first=available.find(c=>p.backpack.has(c.plant))??available[0];
      if(!first){p.message('Nothing can be planted here yet.');return;}
      currentMenus.set(p,patch);p.vars.set(FOCUS_LOC,patch.loc);
      try {const choice=await chooseToMake(p,{menu:menuFor(p.world,patch),category:patch.menu,product:first.entry!,refusal:'You cannot plant that here now.'});const c=choice&&available.find(c=>c.entry===choice.product);if(c&&stillAt(p,loc))plant(p,patch,c);}
      finally {currentMenus.delete(p);p.vars.set(FOCUS_LOC,0);}
    }));
    for(const c of CROPS.filter(c=>c.family===patch.family))game.onItemOnLoc(c.plant,patch.loc,async(p,held,loc)=>{await loadPatches(p.world);advancePatches(p);currentMenus.set(p,patch);try{plant(p,patch,c);}finally{currentMenus.delete(p);}});
    game.onLoc(patch.loc,'Water',handle(p=>waterPatch(p,patch)));
    for(const can of CANS.slice(1))game.onItemOnLoc(can,patch.loc,(p)=>{advancePatches(p);waterPatch(p,patch,can);});
    for(const option of ['Cure','Prune'])game.onLoc(patch.loc,option,handle(p=>curePatch(p,patch)));
    game.onItemOnLoc(6036,patch.loc,(p)=>{advancePatches(p);curePatch(p,patch);});
    /** DOCUMENTED: Compost 37240697, Supercompost 37240304, Ultracompost 37258136. UNRESOLVED disease reduction: only the documented yield benefit is applied. */
    for(const [item,tier,xp]of [[6032,1,18],[6034,2,26],[43966,3,34]])game.onItemOnLoc(item,patch.loc,(p,held)=>{
      advancePatches(p); if(state(p,patch)<3||get(p,patch,'mature')||get(p,patch,'compost')>=tier){p.message('That patch does not need this compost.');return;}
      p.backpack.set(held.slot,{id:1925,amount:1});put(p,patch,'compost',tier);p.animate(26116);earn(p,'farming',xp);
      p.message('You treat the patch with compost.');
    });
    game.onLoc(patch.loc,'Check-health',handle(p=>checkHealth(p,patch)));
    // Register the exact cache harvest options (including fruit-specific Pick-*).
    for(const option of ['Harvest','Pick','Pick from','Pick-apple','Pick-banana','Pick-orange','Pick-leaf','Pick-pineapple','Pick-papaya','Pick-coconut','Pick-fruit','Pick-spine','Pick-ciku','Pick-guarana','Pick-carambola'])game.onLoc(patch.loc,option,handle(async(p,loc)=>{await harvest(p,patch,loc);}));
    // Only fruit trees: woodcutting has no oak, willow, maple, yew or magic tree of a patch yet, and felling one here would take it for no logs.
    if(patch.family===4)game.onLoc(patch.loc,'Chop-down',handle(p=>chopDown(p,patch)));
    game.onLoc(patch.loc,'Clear',handle(p=>{if(!hasTool(p,952)){p.message('You need a spade to do that.');return;}if(!options(p.world,patch,state(p,patch)).includes('Clear'))return;clear(p,patch);p.animate(22705);}));
  }
}
function plant(p: Player, patch: Patch, crop: Crop) {
  if(state(p,patch)!==3||!canPlant(p,patch,crop)||!crop.entry){p.message('You cannot plant that here.');return;}
  if ([1,4,11,12].includes(patch.family) && !hasTool(p,952)) { p.message('You need a spade to plant a sapling.'); return; }
  const recipe=recipeOf(p.world.data,crop.entry)!, problem=refusal(p,recipe);if(problem){p.message(problem);return;}
  const go=nextGo(p,recipe);
  if(!go||!takeAll(p,go.taken)){
    const other=recipe.materials.find(choices=>!choices.some(m=>m.item===crop.plant||held(p,m.item)>=m.amount))?.[0];
    p.message(other&&held(p,crop.plant)?`You also need a ${p.world.data.item(other.item)?.name.toLowerCase()} to plant this.`:'You do not have enough seeds to plant this patch.');return;
  }
  set(p,patch,initial(p.world,crop));put(p,patch,'seed',crop.seed);put(p,patch,'since',Date.now());p.counters.set(CLOCK,p.counters.get(CLOCK)??Date.now()+FIVE_MINUTES);
  p.animate(24926);earn(p,'farming',Number(p.world.data.item(crop.plant)?.params[101]??0)/10);
}
function waterPatch(p: Player, patch: Patch, selectedCan?: number) {
  const value=state(p,patch), w=word(p.world,patch,value);if(!w||!options(p.world,patch,value).includes('Water'))return;
  const wet=cropStep(value,64), next=word(p.world,patch,wet);
  if(!next||cropStep(wet,next.growthStep)!==cropStep(value,w.growthStep)||form(p.world,patch,wet)?.name!==form(p.world,patch,value)?.name)return;
  const dose=CANS.findIndex((id,i)=>i>0&&(selectedCan===undefined||id===selectedCan)&&p.backpack.has(id));if(dose<0){p.message('You need a watering can with water in it.');return;}
  const slot=p.backpack.slots.findIndex(s=>s?.id===CANS[dose]);p.backpack.set(slot,{id:CANS[dose-1],amount:1});set(p,patch,wet);p.animate(24924);
}
function curePatch(p: Player, patch: Patch) {
  const value=state(p,patch), ops=options(p.world,patch,value);if(!ops.includes('Cure')&&!ops.includes('Prune'))return;
  const crop=cropOf(p,patch);if(!crop)return;
  const healthy=cropChain(p.world,patch,crop).find(v=>{const w=word(p.world,patch,v);return w&&w.disease>0&&cropStep(v,w.diseaseStep)===value;});if(healthy===undefined)return;
  if(ops.includes('Prune')){if(!hasTool(p,5329)&&!hasTool(p,7409)){p.message('You need secateurs to prune this plant.');return;}}
  else {const slot=p.backpack.slots.findIndex(s=>s?.id===6036);if(slot<0){p.message('You need plant cure to do that.');return;}p.backpack.set(slot,{id:229,amount:1});}
  set(p,patch,healthy);put(p,patch,'since',Date.now());p.animate(ops.includes('Prune')?24900:24917);
}
function checkHealth(p: Player, patch: Patch) {
  const crop=cropOf(p,patch), value=state(p,patch);if(!crop||get(p,patch,'checked')||!options(p.world,patch,value).includes('Check-health'))return;
  const name=form(p.world,patch,value)?.name;
  const full=patch.family===1?value+1:patch.family===12?20:[...p.world.data.list(patch.enum)??[]].map(([v])=>v).find(v=>{const w=word(p.world,patch,v);return w&&!w.growthStep&&(w.flags&4)&&form(p.world,patch,v)?.name===name&&options(p.world,patch,v).some(o=>o.startsWith('Pick'));});
  if(full===undefined)return;
  // Cache health enums take priority over wiki rounding (oak 467.3 versus the wiki's 467.5).
  earn(p,'farming',patch.health?(p.world.data.listed(patch.health,value)??0)/10:crop.checkXp);put(p,patch,'checked',1);put(p,patch,'full',full);set(p,patch,full);
}
async function harvest(p: Player, patch: Patch, loc: PlacedLoc) {
  const crop=cropOf(p,patch);if(!crop?.produce||crop.unresolved||!options(p.world,patch,state(p,patch)).some(o=>/^(Harvest|Pick)/.test(o)))return;
  if(!get(p,patch,'left'))put(p,patch,'left',crop.lives?crop.lives+get(p,patch,'compost'):crop.picks??1);
  if(!get(p,patch,'full'))put(p,patch,'full',state(p,patch));
  const amount=crop.lives?1:Math.max(1,Math.floor((crop.yield??crop.picks??1)/(crop.picks??1)));
  const flower=MORE_FLOWERS.includes(crop.seed)?p.skills.level('farming')>=65?4:p.skills.level('farming')>=55?3:p.skills.level('farming')>=35?2:1:1;
  if(room(p,crop.produce)<amount*flower){p.message(FULL);return;}
  await gather(p,{skill:'farming',every:3,animation:patch.family===8?24921:[4,11].includes(patch.family)?24908:[5,10].includes(patch.family)?24909:24910,tool:{kind:{items:[952]},missing:'You need a spade to harvest this patch.'},rewards:[{item:crop.produce,amount:amount*flower,xp:p.skills.level('farming')>=crop.level?crop.harvestXp:0}],there:()=>stillAt(p,loc)&&(amount*flower===1||room(p,crop.produce!)>=amount*flower)&&get(p,patch,'left')>0&&cropOf(p,patch)?.seed===crop.seed,then:()=>{
    const saved=crop.lives&&crop.low!==undefined&&crop.high!==undefined&&savesHarvestLife(crop.low,crop.high,p.skills.level('farming'),p.world.random);
    if(!saved)put(p,patch,'left',get(p,patch,'left')-1);
    if(crop.regrow&&!get(p,patch,'regrow'))put(p,patch,'regrow',Date.now()+crop.regrow*60_000);
    if(!crop.lives)showYield(p,patch,crop);
    if(get(p,patch,'left')>0)return true;
    if(crop.regrow){set(p,patch,get(p,patch,'full')-(crop.picks??0));return false;}
    clear(p,patch);return false;
  }});
}
/** DERIVED from the cache's matching full/part-picked/empty morphs; never select a different plant or a missing form. */
function showYield(p: Player, patch: Patch, crop: Crop) {
  if(!crop.picks)return;
  const full=get(p,patch,'full'), left=get(p,patch,'left');
  const value=crop.regrow?full-crop.picks+left:full+crop.picks-left;
  const next=form(p.world,patch,value), original=form(p.world,patch,full);
  if(next?.name===original?.name&&(!left||options(p.world,patch,value).some(o=>/^(Harvest|Pick)/.test(o))))set(p,patch,value);
}
/**
 * A fruit tree without fruit offers only this, so the patch was lost without it. DERIVED: it leaves the stump that the cache has under the tree's name, which
 * offers Clear. UNRESOLVED: whether felling one takes several goes, or gives experience or wood; here it is one go and gives nothing.
 */
function chopDown(p: Player, patch: Patch) {
  const value=state(p,patch), tree=form(p.world,patch,value);
  if(!tree?.name||!options(p.world,patch,value).some(o=>/^chop[- ]down$/i.test(o)))return;
  const stump=p.world.ground.config(patch.loc)!.morph!.ids.findIndex((_,v)=>form(p.world,patch,v)?.name===`${tree.name} stump`);
  if(stump<0||!options(p.world,patch,stump).includes('Clear'))return;
  const {tool}=chooseTool(p,HATCHETS,'woodcutting');if(!tool){p.message('You need a hatchet to chop down this tree.');return;}
  put(p,patch,'mature',get(p,patch,'mature')||Date.now());put(p,patch,'left',0);put(p,patch,'regrow',0);set(p,patch,stump);p.animate(Number(tool.params[HATCHET_SWING]??-1));
}
function clear(p: Player, patch: Patch) {set(p,patch,3);for(const field of ['seed','since','compost','mature','checked','full','left','regrow'])p.counters.delete(key(patch,field));}
function inspect(p: Player, patch: Patch) {
  const value=state(p,patch), crop=cropOf(p,patch), w=word(p.world,patch,value);
  if(options(p.world,patch,value).some(o=>o==='Cure'||o==='Prune')){p.message('The crop is diseased. Cure it before it can grow again.');return;}
  if(!crop){p.message(value<3?'This patch needs raking.':value===3?'This patch is ready for planting.':'This patch contains an existing plant.');return;}
  if(!w||(w.flags&32)||!w.growthStep){p.message(get(p,patch,'regrow')?'This plant is regrowing its produce.':'The crop has finished growing.');return;}
  let at=p.counters.get(CLOCK)??Date.now()+FIVE_MINUTES, v=value;
  for(let i=0;i<256;i++){const step=word(p.world,patch,v);if(!step||(step.flags&32)||!step.growthStep)break;at=nextCropTick(at,step.minutes);v=cropStep(v,step.growthStep);if((word(p.world,patch,v)?.flags ?? 0)&32)break;at+=FIVE_MINUTES;}
  p.message(`About ${Math.max(1,Math.ceil((at-Date.now())/60_000))} minutes remain, provided the crop stays healthy.`);
}
