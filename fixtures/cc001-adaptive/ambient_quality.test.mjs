import test from 'node:test';
import assert from 'node:assert/strict';
import {makeAmbientPolicy} from './ambient_quality.mjs';
const ok={stableViewport:true,frames:60,p95FrameMs:16,metresPerPixel:1,inspectDetails:true,
          nextWindow:{inputBytes:180000,decodedBytes:800000,vertices:4000}};
const observe=(p,nowMs,over={})=>p.observe({...ok,...over,nowMs});
test('start lean and upgrade only after three valid stable observations',()=>{
 const p=makeAmbientPolicy();assert.equal(observe(p,1).level,'lean');
 assert.equal(observe(p,2).level,'lean');assert.equal(observe(p,3).level,'standard');
 assert.equal(observe(p,4).level,'standard');assert.equal(observe(p,8004).level,'standard');
 assert.equal(observe(p,8005).level,'standard');assert.equal(observe(p,8006).level,'detail');
});
test('zoom out, rapid travel or data saver reduces map detail immediately',()=>{
 for(const setting of [{metresPerPixel:20},{movingFast:true},{dataSaver:true}]){
  const p=makeAmbientPolicy();for(const t of [1,2,3])observe(p,t);
  assert.equal(observe(p,4,setting).level,'lean');
 }
});
test('far zoom on fast hardware never requests street detail',()=>{
 const p=makeAmbientPolicy();
 for(let i=0;i<20;i++)assert.equal(observe(p,i*1000,{metresPerPixel:150}).level,'lean');
});
test('missing telemetry cannot upgrade, missing byte estimates fail closed',()=>{
 const p=makeAmbientPolicy();
 for(let i=0;i<20;i++)assert.equal(observe(p,i*1000,{frames:undefined}).level,'lean');
 assert.equal(observe(p,21000,{nextWindow:undefined}).allowOptionalFetch,false);
});
test('fast sampler still needs a detail inspection to reach highest tier',()=>{
 const p=makeAmbientPolicy();
 for(let i=0;i<50;i++)assert.notEqual(observe(p,i*1000,{inspectDetails:false}).level,'detail');
});
test('slow frames shed optional work without losing speedometer or route',()=>{
 const p=makeAmbientPolicy();
 const d=observe(p,1,{p95FrameMs:60});
 assert.equal(d.level,'route-only');assert.equal(d.keepSpeedometer,true);assert.equal(d.keepRoute,true);assert.equal(d.keepInstructions,true);
});
test('overlap budget or memory pressure blocks optional fetching before decoding',()=>{
 const p=makeAmbientPolicy();
 assert.equal(observe(p,1,{nextWindow:{...ok.nextWindow,decodedBytes:90_000_000}}).allowOptionalFetch,false);
 const d=observe(p,2,{memoryPressure:true});assert.equal(d.level,'route-only');assert.equal(d.allowOptionalFetch,false);
});
