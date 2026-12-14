import {test} from 'node:test';import assert from 'node:assert/strict';
import {growthWord,growCrop,cropStep,nextCropTick,savesHarvestLife} from '../src/farming.ts';
test('growth words wrap at 256, stop flag 32, and use the cache disease threshold',()=>{
 const dry=growthWord(599785653),wet=growthWord((1<<29)|(3<<23)|(64<<15)|(193<<7)|26);
 assert.deepEqual(dry,{minutes:10,flags:7,diseaseStep:128,growthStep:1,disease:53});
 assert.equal(growCrop(7,dry,()=>52/128),135);assert.equal(growCrop(7,dry,()=>53/128),8);assert.equal(growCrop(7,dry,()=>0,true),8);
 assert.equal(growCrop(71,wet,()=>1),8);assert.equal(cropStep(9,241),250);
 assert.equal(growCrop(135,{...dry,flags:33},()=>0),135);
});
test('personal growth phase crosses windows and midnights without drifting',()=>{
 const minute=60000;assert.equal(nextCropTick(6*60*minute+37*minute,20),6*60*minute+42*minute);
 assert.equal(nextCropTick(1437*minute,20),1442*minute);
 assert.equal(nextCropTick(1437*minute,320),1602*minute);
});
test('harvest life rolls floor each interpolation term and use inclusive endpoints',()=>{
 assert.equal(savesHarvestLife(101,180,1,()=>101/256),true);assert.equal(savesHarvestLife(101,180,1,()=>102/256),false);
 assert.equal(savesHarvestLife(101,180,120,()=>180/256),true);assert.equal(savesHarvestLife(101,180,99,()=>181/256),false);
});
