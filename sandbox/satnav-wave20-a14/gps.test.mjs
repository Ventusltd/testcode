import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,webcrypto} from 'node:crypto';
import {createPublicWalk} from '../satnav-composed-public-walk/compose.mjs';
import {createRouteFollower} from '../satnav-composed-public-walk/vendor/tools/satnav/line/route-follower.mjs';
import * as maths from '../satnav-composed-public-walk/vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';

// Fictional local fixture only; no device GPS, network or personal positions.
const A=[0,0], B=[0.001,0], C=[0.001,0.001], T=100000;
const fix=(p,accuracyM=3,timestampMs=T)=>({longitude:p[0],latitude:p[1],accuracyM,timestampMs});
const geometry={type:'LineString',coordinates:[A,B,C]};
const follower=()=>createRouteFollower(geometry,maths);
const bytes=new TextEncoder().encode(JSON.stringify({
 nodes:[A,B,C].map(([lon,lat],i)=>({id:String(i+1),lon,lat,tags:{}})),
 ways:[{id:'10',nodes:['1','2','3'],tags:{highway:'footway'}}],relations:[]
}));
const entry={url:'https://example.invalid/topology.json',bytes:bytes.length,
 sha256:createHash('sha256').update(bytes).digest('hex'),
 bbox:[-0.002,-0.002,0.003,0.003],attribution:'OpenStreetMap contributors — fictional test'};
const make=(fetcher=async()=>new Response(bytes))=>createPublicWalk({entry,fetcher,subtle:webcrypto.subtle});
const plan=async c=>{const r=await c.plan(A,C);assert.equal(r.status,'waiting-gps',JSON.stringify(r));return r;};
const noGuidance=r=>{assert.equal(r.status,'unavailable');assert.equal(r.geometry,null);assert.equal(r.remainingM,undefined);};
test('canonical progress increases across a connected fictional L-route',()=>{
 const locate=follower();const states=[A,[0.0005,0],B,[0.001,0.0005],C].map(p=>locate(fix(p),T));
 for(const s of states){assert.equal(s.status,'ok');assert.equal(s.offRoute,false);assert.ok(s.remainingM>=0);assert.ok(Math.abs(s.progressM+s.remainingM-s.totalM)<1e-7);}
 for(let i=1;i<states.length;i++)assert.ok(states[i].remainingM<states[i-1].remainingM);
 assert.ok(states.at(-1).remainingM<0.01);
});
test('timestamp boundaries and future fix rejection',()=>{
 const locate=follower();
 assert.equal(locate(fix(A,3,T-10000),T).status,'ok');
 assert.equal(locate(fix(A,3,T-10001),T).status,'stale');
 assert.equal(locate(fix(A,3,T+1),T).status,'stale');
});
test('accuracy boundary and malformed fixes',()=>{
 const locate=follower();
 assert.equal(locate(fix(A,30),T).status,'ok');
 assert.equal(locate(fix(A,30.01),T).status,'uncertain');
 for(const f of [null,{},fix([NaN,0]),fix([181,0]),fix(A,-1),fix(A,NaN),fix(A,3,NaN)])assert.equal(locate(f,T).status,'invalid');
 assert.equal(locate(fix(A),NaN).status,'invalid');
});
test('off-route geometry cannot be mistaken for valid route progress',()=>{
 const s=follower()(fix([-0.001,-0.001]),T);assert.equal(s.status,'ok');assert.equal(s.offRoute,true);
});
test('nearby nonadjacent segments are explicitly ambiguous',()=>{
 const locate=createRouteFollower({type:'LineString',coordinates:[[0,0],[0.001,0],[0.001,0.00004],[0,0.00004]]},maths);
 const s=locate(fix([0.0002,0.00002],5),T);assert.equal(s.status,'uncertain');assert.equal(s.reason,'AMBIGUOUS_ROUTE_POSITION');
});
test('composition suppresses stale, inaccurate, invalid and off-route guidance, then recovers',async()=>{
 const c=make();await plan(c);
 assert.equal(c.observe(fix(A),T).status,'tracking');
 for(const f of [fix(A,3,T-10001),fix(A,31),fix([NaN,0]),fix([-0.001,-0.001])])noGuidance(c.observe(f,T));
 assert.equal(c.observe(fix(B),T).status,'tracking');
});
test('stop clears route and prevents subsequent observations resurrecting it',async()=>{
 const c=make();await plan(c);assert.equal(c.observe(fix(A),T).status,'tracking');
 noGuidance(c.stop());noGuidance(c.stop());noGuidance(c.observe(fix(B),T));
 await plan(c);assert.equal(c.observe(fix(B),T).status,'tracking');
});
test('cancel in-flight acquisition even when transport ignores abort',async()=>{
 let resolve,seen;const c=make((_url,opts)=>{seen=opts.signal;return new Promise(r=>{resolve=r;});});
 const pending=c.plan(A,C);assert.equal(typeof resolve,'function');noGuidance(c.stop());assert.equal(seen.aborted,true);
 resolve(new Response(bytes));const r=await pending;noGuidance(r);assert.equal(r.reason,'superseded');noGuidance(c.observe(fix(A),T));
});
test('new plan wins when an older acquisition completes last',async()=>{
 const requests=[];const c=make((_url,opts)=>new Promise(resolve=>requests.push({resolve,signal:opts.signal})));
 const first=c.plan(A,C),second=c.plan(C,A);assert.equal(requests.length,2);assert.equal(requests[0].signal.aborted,true);
 requests[1].resolve(new Response(bytes));const newer=await second;assert.equal(newer.status,'waiting-gps');assert.deepEqual(newer.geometry.coordinates,[C,B,A]);
 requests[0].resolve(new Response(bytes));noGuidance(await first);
 const view=c.observe(fix(C),T);assert.equal(view.status,'tracking');assert.deepEqual(view.geometry.coordinates,[C,B,A]);
});
test('failed replacement plan cannot retain old route',async()=>{
 const c=make();await plan(c);noGuidance(await c.plan(A,[0.1,0.1]));noGuidance(c.observe(fix(B),T));
});
