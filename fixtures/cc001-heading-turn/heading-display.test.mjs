import test from 'node:test';
import assert from 'node:assert/strict';
import {createHeadingDisplay} from './heading-display.mjs';
const o=(degrees,timestampMs,frame=0,accuracyDeg=5)=>({degrees,timestampMs,frame,accuracyDeg,reference:'magnetic',provenance:'webkit-magnetic'});
test('crossing north in either direction follows a short continuous arc',()=>{
 for(const path of [[350,357,3,12],[12,3,357,350]]){
  let prior;const d=createHeadingDisplay();
  path.forEach((h,i)=>{d.push(o(h,i*100));const v=d.read(i*100,0);assert.ok(Number.isFinite(v));if(i)assert.ok(Math.abs(v-prior)<20);prior=v;});
 }
});
test('sustained turning does not make valid rose readings blank',()=>{
 const d=createHeadingDisplay();
 for(let i=0;i<25;i++){d.push(o(i*14%360,60*i));assert.ok(Number.isFinite(d.read(60*i,0)));}
});
test('out-of-order events are ignored; stale or rotated-screen events display no heading',()=>{
 const d=createHeadingDisplay();d.push(o(0,50));d.push(o(210,49));
 assert.equal(d.read(50,0),0);assert.equal(d.read(951,0),null);assert.equal(d.read(100,90),null);
 d.push(o(90,1010,90));assert.equal(d.read(1010,90),90);
});
test('an explicitly unreliable sensor sample removes the rose',()=>{
 const d=createHeadingDisplay();d.push(o(10,10));d.push(o(90,100,0,35));assert.equal(d.read(100,0),null);
});
