// Reuse the historical arrival policy through the actual composed provider/controller.
// Fictional road only, simulated GPS only; no hardware or field acceptance.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,webcrypto} from 'node:crypto';
import {createPublicWalk} from './compose.mjs';
import {createArrival} from './arrival.mjs';
const start=[0,0], end=[.001,0], other=[.002,0];
const raw=new TextEncoder().encode(JSON.stringify({nodes:[start,end,other].map(([lon,lat],i)=>({id:String(i+1),lon,lat,tags:{}})),ways:[{id:'101',nodes:['1','2','3'],tags:{highway:'residential'}}],relations:[]}));
const entry={url:'https://example.invalid/arrival-fixture.json',bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex'),bbox:[-.01,-.01,.01,.01],attribution:'OpenStreetMap fictional test only'};
const make=()=>createPublicWalk({entry,fetcher:async()=>new Response(raw),subtle:webcrypto.subtle});
const observe=(w,t,p=end,a=3,now=t)=>w.observe({longitude:p[0],latitude:p[1],accuracyM:a,timestampMs:t},now);
async function planned(target=end){const w=make();assert.equal((await w.plan(start,target)).status,'waiting-gps');return w;}
test('arrival evidence is opt-in at Start; three distinct fixes over two seconds',async()=>{
 const w=await planned();
 for(const t of [1000,2000,3000])assert.equal(observe(w,t).status,'tracking');
 assert.equal(w.beginNavigation(4000),true);
 assert.equal(observe(w,3000,end,3,4000).status,'unavailable');
 assert.equal(observe(w,4000).status,'tracking');
 assert.equal(observe(w,4000).status,'tracking');
 assert.equal(observe(w,5000).status,'tracking');
 const result=observe(w,6000);
 assert.equal(result.status,'arrived');assert.equal(result.nextInstruction,null);
 assert.ok(result.remainingM<1);assert.match(result.text,/verify position and access/);
 assert.equal(observe(w,7000,start).status,'arrived'); // terminal until stop/replan
 assert.equal(w.stop().geometry,null);assert.equal(observe(w,8000).status,'unavailable');
 assert.equal(w.beginNavigation(8000),false);
});
test('poor fix, gap and reverse timestamps interrupt evidence',async()=>{
 const w=await planned();w.beginNavigation(10000);
 assert.equal(observe(w,10000).status,'tracking');
 assert.equal(observe(w,11000).status,'tracking');
 assert.notEqual(observe(w,12000,end,40).status,'arrived');
 assert.equal(observe(w,13000).status,'tracking');
 assert.equal(observe(w,16000).status,'tracking');
 assert.equal(observe(w,15000).status,'tracking');
 assert.equal(observe(w,17000).status,'tracking');
 assert.equal(observe(w,18000).status,'tracking');
 assert.equal(observe(w,19000).status,'arrived');
});
test('replacement resets evidence and requires a new explicit start',async()=>{
 const w=await planned();w.beginNavigation(10000);
 observe(w,10000);observe(w,11000);
 assert.equal((await w.plan(start,other)).status,'waiting-gps');
 assert.equal(observe(w,12000,other).status,'tracking');
 w.beginNavigation(13000);
 assert.equal(observe(w,13000,other).status,'tracking');
 assert.equal(observe(w,14000,other).status,'tracking');
 assert.equal(observe(w,15000,other).status,'arrived');
});
test('off-route observation resets evidence; canonical remaining distance remains distinct',async()=>{
 const w=await planned();w.beginNavigation(10000);
 const first=observe(w,10000,start);assert.ok(first.remainingM>100);
 observe(w,11000);observe(w,12000);
 assert.equal(observe(w,13000,[.001,.001]).status,'unavailable');
 assert.equal(observe(w,14000).status,'tracking');
 assert.equal(observe(w,15000).status,'tracking');
 assert.equal(observe(w,16000).status,'arrived');
});
test('snapped endpoint is not necessarily the selected destination; uncertainty gate checks both',async()=>{
 const target=[.001,.00007]; // ~7.8m from eligible graph node
 const w=await planned(target);w.beginNavigation(10000);
 for(const t of [10000,11000,12000]){const state=observe(w,t,end,8);assert.equal(state.status,'tracking');assert.ok(state.remainingM<1);}
 for(const t of [13000,14000])assert.equal(observe(w,t,end,3).status,'tracking');
 assert.equal(observe(w,15000,end,3).status,'arrived');
});
test('historical arrival policy retains first sample across valid 2500ms cadence and rejects short spans',()=>{
 const p=createArrival(),o=t=>p.observe({fix:{timestampMs:t,accuracyM:3},metrics:{distanceM:0},key:'route',now:t});
 assert.equal(o(1000),false);assert.equal(o(1500),false);assert.equal(o(2000),false);assert.equal(o(3000),true);
 p.reset();assert.equal(o(1000),false);assert.equal(o(3500),false);assert.equal(o(6000),true);
});
