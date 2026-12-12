import test from 'node:test';
import assert from 'node:assert/strict';
import {walkingJunctionInstructions as instructions} from './junction-instruction.mjs';
const math={initialBearingDeg:(x,y,a,b)=>(Math.atan2(a-x,b-y)*180/Math.PI+360)%360};
const create=(signed=1)=>{
 const points=[[0,0],[0,.0002],[signed*.0002,.0002],[0,.0004]];
 const street=['a','b','alternate','reverse'].map((id,i)=>({id,from:[0,1,1,1][i],to:[1,2,3,0][i],mm:22000}));
 return {mode:'walking',issues:[],edges:street,adj:new Map([[1,street.slice(1)]]),sourceVertices:new Map(points.map(([lon,lat],i)=>[i,{lon,lat}])),turnAllowed:()=>true};
};
test('legal left and right junctions generate ordered route decisions',()=>{
 for(const side of [-1,1])assert.deepEqual(instructions(create(side),['a','b'],math),[{kind:side<0?'left':'right',vertexIndex:1,offsetMm:22000,coordinate:[0,.0002]}]);
});
test('simple bend with only a reversal is not a junction',()=>{const g=create();g.adj.get(1).splice(1,1);assert.deepEqual(instructions(g,['a','b'],math),[]);});
test('ignores prohibited alternate and fails closed on prohibited route',()=>{
 const g=create();
 g.turnAllowed=(_,to)=>to!=='alternate';assert.deepEqual(instructions(g,['a','b'],math),[]);
 g.turnAllowed=(_,to)=>to!=='b';assert.deepEqual(instructions(g,['a','b'],math),[]);
});
test('walking code must not classify driving or unverified topology',()=>{
 const g=create();g.mode='driving';assert.deepEqual(instructions(g,['a','b'],math),[]);
 g.mode='walking';g.issues=['gap'];assert.deepEqual(instructions(g,['a','b'],math),[]);
});
test('missing route edge never yields a partial instruction',()=>assert.deepEqual(instructions(create(),['a','b','absent'],math),[]));
