import {test} from 'node:test';import assert from 'node:assert/strict';
import {island,options,of} from './island.ts';import {patches,loadPatches,PATCHES,CROPS,cropChain,advancePatches} from '../src/content/skills/patches.ts';
import {growthWord,cropStep} from '../../rs3-mechanics/src/farming.ts';import {recipeOf} from '../src/recipes.ts';
const minute=60000;
test('every crop walks the actual cache chain, every planting definition matches its cache level and materials',options,async()=>{
 const {world}=await island(patches);await loadPatches(world);
 for(const c of CROPS){const p=PATCHES.find(p=>p.family===c.family&&(c.seed!==37952||p.loc===104327))!;const chain=cropChain(world,p,c);assert.ok(chain.length>1,c.name);assert.equal(c.level,Number(world.data.item(c.seed)!.params[771]??world.data.item(c.seed)!.params[23]),c.name);
 for(const v of chain){const w=growthWord(world.data.listed(p.enum,v)!);if(w.disease){const sick=cropStep(v,w.diseaseStep),id=world.ground.config(p.loc)!.morph!.ids[sick],form=world.ground.config(id);assert.ok(form?.options?.some(o=>o==='Cure'||o==='Prune'),`${c.name} ${v} -> ${sick}`);}}
 if(c.unresolved)continue;
 const recipe=recipeOf(world.data,c.entry!)!;assert.ok(recipe.materials.flat().some(m=>m.item===c.plant),c.name);
 const id=world.ground.config(p.loc)!.morph!.ids[chain.at(-1)!],form=world.ground.config(id)!;
 assert.ok(form.options?.some(o=>/^(Harvest|Pick|Check-health)/.test(o??'')),c.name);
 if(c.produce)assert.equal(c.produce,world.data.listed(17713,c.seed),c.name);
 }
 for(const p of PATCHES){const morph=world.ground.config(p.loc)!.morph!;assert.equal(morph.varbit,p.varbit);assert.ok(world.data.varbit(p.varbit)!.to-world.data.varbit(p.varbit)!.from>=5,'patch '+p.loc);assert.ok(world.ground.config(morph.ids[3])?.options?.includes('Plant'));assert.ok(world.data.list(p.enum)?.size);assert.ok(world.data.list(p.menu)?.size);}
});
async function farm(clock:()=>number, random:()=>number=()=>0.999){const w=await island(patches,{random});await loadPatches(w.world);await w.world.ground.loadAround(3054,3307);const me=await w.join('P4 Test',{x:3054,y:3307,plane:0});const p=PATCHES.find(p=>p.loc===8550)!;const loc=w.world.ground.map.near(3054,3307,0,20).find(l=>l.id===8550)!;assert.ok(loc);me.player.moveTo({x:loc.x-1,y:loc.y,plane:loc.plane});me.player.vars.setBit(p.varbit,0);me.player.skills.load({xp:{farming:1100000000},shifts:{}});for(const id of [5341,5343,952,6032,5340,6036])me.player.backpack.add(id);me.player.backpack.add(5318,30);
 const use=async(option:string)=>{w.world.use('loc',me.player,p.loc,option,loc);await w.tick(15);};const on=async(id:number)=>{const slot=me.player.backpack.slots.findIndex(s=>s?.id===id);w.world.use('itemOnLoc',me.player,id,p.loc,{id,amount:1,slot},loc);await w.tick(1);};return {...w,...me,patch:p,loc,use,on};}
test('rake, compost, make-X plant, water, cure, harvest; keep private state through an overnight restart',options,async(t)=>{
 let now=Date.UTC(2026,11,14,0,0),roll=0.999;t.mock.method(Date,'now',()=>now);const a=await farm(()=>now,()=>roll),{player:p,patch}=a;
 await a.use('Rake');assert.equal(p.vars.bit(patch.varbit),3);assert.equal(p.backpack.count(6055),3);
 await a.on(6032);assert.equal(p.backpack.count(1925),1);assert.equal(p.counters.get('farming 52 compost'),1);
 a.world.use('loc',p,patch.loc,'Plant',a.loc);await a.tick();assert.equal(p.vars.get(1170),64636);await a.resume('1370:31');await a.tick();assert.equal(p.vars.bit(52),6);assert.equal(p.backpack.count(5318),27);
 await a.use('Water');assert.equal(p.vars.bit(52),70);assert.equal(p.backpack.count(5339),1);
 now+=10*minute;advancePatches(p,now);assert.equal(p.vars.bit(52),7);
 roll=0;now+=10*minute;advancePatches(p,now);assert.equal(p.vars.bit(52),135);
 now+=24*60*minute;advancePatches(p,now);assert.equal(p.vars.bit(52),135,'disease stays stopped, not dead');
 await a.use('Cure');assert.equal(p.vars.bit(52),7);assert.equal(p.backpack.count(229),1);
 roll=.999;const saved=structuredClone(p.saved);now+=24*60*minute;
 const b=await farm(()=>now);b.player.restore(saved);advancePatches(b.player,now);assert.equal(b.player.vars.bit(52),10,'offline night matures it');
 await b.use('Harvest');assert.equal(b.player.backpack.count(1942),4);assert.equal(b.player.vars.bit(52),3);assert.equal(b.player.counters.has('farming 52 seed'),false);
 assert.equal(p.vars.bit(52),7,'another player retains their own crop');
});
test('missing tools and insufficient seeds consume nothing; full inventory preserves the harvest',options,async(t)=>{
 let now=Date.UTC(2026,11,14);t.mock.method(Date,'now',()=>now);const a=await farm(()=>now),p=a.player;p.backpack.remove(5341);await a.use('Rake');assert.equal(p.vars.bit(52),0);assert.ok(of(a.news(),'message').some(m=>m.text.includes('rake')));
 p.vars.setBit(52,3);p.backpack.remove(5318,28);await a.on(5318);assert.equal(p.vars.bit(52),3);assert.equal(p.backpack.count(5318),2);
 p.backpack.add(5318);await a.on(5318);assert.equal(p.vars.bit(52),6);now+=60*minute;advancePatches(p,now);assert.equal(p.vars.bit(52),10);while(p.backpack.free)p.backpack.add(1942);const before=p.backpack.count(1942);await a.use('Harvest');assert.equal(p.backpack.count(1942),before);assert.equal(p.vars.bit(52),10);
});
test('all supported crops can be planted, grown and checked or harvested, including bushes and fruit regrowth',options,async(t)=>{
 let now=Date.UTC(2026,11,14);t.mock.method(Date,'now',()=>now);const a=await island(patches,{random:()=>.999});await loadPatches(a.world);const me=await a.join('Crop audit');const player=me.player;player.skills.load({xp:{farming:1100000000},shifts:{}});
 for(const c of CROPS.filter(c=>!c.unresolved)){
  const patch=PATCHES.find(p=>p.family===c.family&&(c.seed!==37952||p.loc===104327))!, loc=a.world.locs.add({id:patch.loc,x:3798,y:4254,plane:0});player.vars.setBit(patch.varbit,3);player.counters.clear();player.counters.set('farming next growth',now+5*minute);player.backpack.clear();for(const id of [5343,952,5329])player.backpack.add(id);player.backpack.add(c.plant,4);for(const m of recipeOf(a.world.data,c.entry!)!.materials.flat())if(m.item!==c.plant)player.backpack.add(m.item,m.amount);
  const slot=player.backpack.slots.findIndex(s=>s?.id===c.plant);a.world.use('itemOnLoc',player,c.plant,patch.loc,{id:c.plant,amount:1,slot},loc);await a.tick();assert.equal(player.vars.bit(patch.varbit),Number(a.world.data.item(c.plant)!.params[90]),c.name+' planted');
  now+=7*24*60*minute;advancePatches(player,now);const terminal=cropChain(a.world,patch,c).at(-1)!;assert.equal(player.vars.bit(patch.varbit),terminal,c.name+' mature');
  const shown=()=>a.world.ground.config(a.world.ground.config(patch.loc)!.morph!.ids[player.vars.bit(patch.varbit)])!;
  if(shown().options?.includes('Check-health')){const xp=player.skills.xpIn('farming');a.world.use('loc',player,patch.loc,'Check-health',loc);await a.tick();assert.ok(player.skills.xpIn('farming')>xp,c.name+' health XP');const once=player.skills.xpIn('farming');a.world.use('loc',player,patch.loc,'Check-health',loc);await a.tick();assert.equal(player.skills.xpIn('farming'),once,c.name+' no duplicate health XP');}
  if(c.produce){const op=shown().options?.find(o=>/^(Harvest|Pick)/.test(o??''));assert.ok(op,c.name+' harvest option');a.world.use('loc',player,patch.loc,op!,loc);await a.tick(45);assert.ok(player.backpack.has(c.produce),c.name+' produce');if(c.regrow){const before=player.backpack.count(c.produce);now+=c.regrow*minute;advancePatches(player,now);a.world.use('loc',player,patch.loc,op!,loc);await a.tick(4);assert.ok(player.backpack.count(c.produce)>before,c.name+' regrowth');}}
  player.stand();a.world.locs.change({removed:[loc],added:[]});
 }
});
test('potato, guam and barley retain the independently decoded stage lengths and disease thresholds',options,async()=>{
 const {world}=await island(patches);await loadPatches(world);
 for(const [seed,loc,expected,minutes,threshold] of [[5318,8550,[6,7,8,9,10],10,53],[5291,8150,[4,5,6,7,8],20,26],[5305,8173,[49,50,51,52,53],10,66]] as const){
  const patch=PATCHES.find(p=>p.loc===loc)!,crop=CROPS.find(c=>c.seed===seed)!;assert.deepEqual(cropChain(world,patch,crop),expected);
  for(const [i,v]of expected.slice(0,-1).entries()){const word=growthWord(world.data.listed(patch.enum,v)!);assert.equal(word.minutes,minutes);assert.equal(word.disease,i?threshold:0);}
 }
 for(const crop of CROPS.filter(c=>!c.unresolved)){
  const patch=PATCHES.find(p=>p.family===crop.family)!,forms=world.ground.config(patch.loc)!.morph!.ids;
  for(const value of cropChain(world,patch,crop)){
   const dry=world.ground.config(forms[value]);if(!dry?.options?.includes('Water'))continue;
   const wet=cropStep(value,64),a=growthWord(world.data.listed(patch.enum,value)!),b=growthWord(world.data.listed(patch.enum,wet)!);
   assert.equal(world.ground.config(forms[wet])?.name,dry.name,crop.name);assert.equal(cropStep(value,a.growthStep),cropStep(wet,b.growthStep),crop.name);assert.ok(b.disease<=a.disease,crop.name);
  }
 }
});
test('using a particular watering can consumes its dose, not another can in the backpack',options,async()=>{
 const a=await farm(()=>Date.now());a.player.vars.setBit(52,3);await a.on(5318);a.player.backpack.add(5333);await a.on(5340);
 assert.equal(a.player.vars.bit(52),70);assert.equal(a.player.backpack.count(5333),1);assert.equal(a.player.backpack.count(5339),1);assert.equal(a.player.backpack.count(5340),0);
});
test('the planting window names the patch, unlocks only its own kind, and forgets it on closing',options,async()=>{
 const a=await farm(()=>Date.now()),p=a.player;p.vars.setBit(52,3);
 a.world.use('loc',p,8550,'Plant',a.loc);await a.tick();
 assert.equal(p.vars.get(13844),8550,'client script 7163 compares this patch with what a crop asks for');
 assert.deepEqual([p.vars.get(1168),p.vars.get(7881),p.vars.get(1169)],[17465,17467,17471]);assert.equal(a.world.data.list(17467)!.get(3),'Allotment');
 assert.equal(p.vars.get(8846),1,'one go: the patch is planted whole');
 const flowers=[...a.world.data.list(17465)!.values()].indexOf(17468);assert.equal(flowers,0);
 p.backpack.add(5096,3);a.news();await a.click('1477:944',{child:flowers*2+1});assert.equal(p.vars.get(1169),17468);assert.equal(p.vars.get(1170),64607);assert.equal(p.vars.get(8846),0,'marigolds do not go in an allotment');
 await a.resume('1370:31');await a.tick();assert.equal(p.vars.bit(52),3);assert.equal(p.backpack.count(5096),3);assert.ok(of(a.news(),'message').length);
 await a.click('1370:33');await a.tick();assert.equal(p.vars.get(13844),0);
});
test('a growth tick of who stays online is not put off for coming some milliseconds early',options,async(t)=>{
 let now=Date.UTC(2026,11,14,0,1);t.mock.method(Date,'now',()=>now);
 const a=await island(patches,{random:()=>.999});await loadPatches(a.world);const p=(await a.join('Clock')).player,CLOCK='farming next growth';
 await a.tick(2);const due=p.counters.get(CLOCK)!;
 p.vars.setBit(72,Number(a.world.data.item(5096)!.params[90]));p.counters.set('farming 72 seed',5096);p.counters.set('farming 72 since',now);const planted=p.vars.bit(72);
 now=due-150;await a.tick(505); // the clock is 150 ms behind the world's 500 ticks
 assert.notEqual(p.vars.bit(72),planted,'it grew');assert.equal(p.counters.get(CLOCK),due+5*minute);
});
test('marigold, rosemary and nasturtium give 3, 6, 9 and 12 flowers; starbloom takes its battlestaff and gives 12',options,async(t)=>{
 let now=Date.UTC(2026,11,14);t.mock.method(Date,'now',()=>now);const a=await island(patches,{random:()=>.999});await loadPatches(a.world);const me=await a.join('Flowers'),p=me.player;
 const patch=PATCHES.find(p=>p.family===3)!,loc=a.world.locs.add({id:patch.loc,x:3798,y:4254,plane:0});
 const grow=async(seed:number,level:number,extra:number[]=[])=>{const crop=CROPS.find(c=>c.seed===seed)!;p.backpack.clear();p.vars.setBit(patch.varbit,3);p.counters.clear();p.counters.set('farming next growth',now+5*minute);for(const id of [5343,952,seed,...extra])p.backpack.add(id);
  t.mock.method(p.skills,'level',()=>level);t.mock.method(p.skills,'base',()=>level);me.news();
  const slot=p.backpack.slots.findIndex(s=>s?.id===seed);a.world.use('itemOnLoc',p,seed,patch.loc,{id:seed,amount:1,slot},loc);await a.tick();if(p.vars.bit(patch.varbit)===3)return of(me.news(),'message').map(m=>m.text).join();
  now+=24*60*minute;advancePatches(p,now);const op=a.world.ground.config(a.world.ground.config(patch.loc)!.morph!.ids[p.vars.bit(patch.varbit)])!.options!.find(o=>/^(Harvest|Pick)/.test(o??''))!;a.world.use('loc',p,patch.loc,op,loc);await a.tick(5);return p.backpack.count(crop.produce!);};
 for(const seed of [5096,5097,5098])for(const [level,flowers]of [[24,3],[34,3],[35,6],[54,6],[55,9],[64,9],[65,12],[99,12]])assert.equal(await grow(seed,level),flowers,`${seed} at ${level}`);
 assert.match(String(await grow(58976,100)),/battlestaff/);assert.equal(p.backpack.count(58976),1,'the seed is kept');
 assert.equal(await grow(58976,100,[1391]),12);assert.equal(p.backpack.count(1391),0,'the staff is used up');
});
test('raking can fail, more often at level 1; with a full backpack the weeds fall to the ground',options,async()=>{
 let roll=.72;const a=await farm(()=>Date.now(),()=>roll),p=a.player;p.skills.load({xp:{farming:0},shifts:{}});a.news();
 await a.use('Rake');assert.equal(p.vars.bit(52),0,'180 of 255 is 0.706');assert.equal(p.backpack.count(6055),0);
 roll=.70;while(p.backpack.free)p.backpack.add(1942);await a.use('Rake');assert.equal(p.vars.bit(52),3);assert.equal(p.backpack.count(6055),0);
 assert.equal(a.world.groundItems.find(6055,p,p)?.id,6055);assert.equal(p.skills.xpIn('farming'),12);
});
test('a full backpack stops a harvest with a message',options,async(t)=>{
 let now=Date.UTC(2026,11,14);t.mock.method(Date,'now',()=>now);const a=await farm(()=>now),p=a.player;p.vars.setBit(52,3);await a.on(5318);now+=60*minute;advancePatches(p,now);assert.equal(p.vars.bit(52),10);
 while(p.backpack.free)p.backpack.add(1944);a.news();await a.use('Harvest');assert.ok(of(a.news(),'message').some(m=>/backpack is too full/.test(m.text)));assert.equal(p.vars.bit(52),10);
 p.backpack.remove(1944,2);await a.use('Harvest');assert.equal(p.backpack.count(1942),2);assert.ok(of(a.news(),'message').some(m=>/backpack is too full/.test(m.text)),'also when it fills up on the way');
});
test('an empty fruit tree can be felled to its stump, which can be cleared, so the patch is free again',options,async(t)=>{
 let now=Date.UTC(2026,11,14);t.mock.method(Date,'now',()=>now);const a=await island(patches,{random:()=>.999});await loadPatches(a.world);const me=await a.join('Trees'),p=me.player;p.skills.load({xp:{farming:1100000000},shifts:{}});
 const patch=PATCHES.find(p=>p.family===4)!,loc=a.world.locs.add({id:patch.loc,x:3798,y:4254,plane:0}),ids=a.world.ground.config(patch.loc)!.morph!.ids,form=()=>a.world.ground.config(ids[p.vars.bit(patch.varbit)])!;
 for(const crop of CROPS.filter(c=>c.family===4&&!c.unresolved)){
  p.backpack.clear();for(const id of [952])p.backpack.add(id);p.counters.clear();p.counters.set('farming next growth',now+5*minute);p.vars.setBit(patch.varbit,cropChain(a.world,patch,crop).at(-1)!);p.counters.set(`farming ${patch.varbit} seed`,crop.seed);p.counters.set(`farming ${patch.varbit} mature`,now);
  const use=async(o:string,n=2)=>{a.world.use('loc',p,patch.loc,o,loc);await a.tick(n);};
  await use('Check-health');await use(form().options!.find(o=>/^Pick/.test(o??''))!,40);
  const chop=form().options!.find(o=>/^chop/i.test(o??''))!;assert.ok(chop,crop.name);const tree=form().name;
  me.news();await use(chop);assert.ok(of(me.news(),'message').some(m=>/hatchet/.test(m.text)),crop.name);assert.equal(form().name,tree);
  p.backpack.add(1351);await use(chop);assert.equal(form().name,`${tree} stump`);
  now+=600*minute;advancePatches(p,now);assert.equal(form().name,`${tree} stump`,'no fruit grows on it');
  await use('Clear');assert.equal(p.vars.bit(patch.varbit),3,crop.name);
 }
});
test('a grown tree for logs is not felled for nothing: only a fruit tree goes to its stump at once',options,async()=>{
 const a=await island(patches);await loadPatches(a.world);const me=await a.join('Yew'),p=me.player;p.backpack.add(1351);
 const patch=PATCHES.find(p=>p.family===1)!,loc=a.world.locs.add({id:patch.loc,x:3798,y:4254,plane:0}),ids=a.world.ground.config(patch.loc)!.morph!.ids;
 for(const name of ['Oak tree','Willow tree','Maple tree','Yew tree','Magic tree']){
  const value=ids.findIndex(id=>{const form=a.world.ground.config(id);return form?.name===name&&form.options?.some(o=>/^chop/i.test(o??''));});assert.ok(value>0,name);
  p.vars.setBit(patch.varbit,value);const option=a.world.ground.config(ids[value])!.options!.findIndex(o=>/^chop/i.test(o??''));
  me.news();await me.send({type:'use_loc',id:loc.id,x:loc.x,y:loc.y,level:loc.level,shape:loc.type,option});await a.tick(6);
  assert.equal(p.vars.bit(patch.varbit),value,name);assert.ok(of(me.news(),'message').length,`${name}: the player is told`);
 }
});
