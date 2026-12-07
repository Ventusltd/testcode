import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBrowserGPS} from './browser-gps.mjs';
const position = {coords:{longitude:-1.259,latitude:51.752,accuracy:3},timestamp:1234};
function fixture(){
  const calls=[], cleared=[], fixes=[], errors=[];
  const geolocation={watchPosition(ok,fail,opts){calls.push({ok,fail,opts});return calls.length-1;},clearWatch(id){cleared.push(id);}};
  const gps=createBrowserGPS({geolocation,onFix:(...a)=>fixes.push(a),onError:r=>errors.push(r),now:()=>1500});
  return {gps,calls,cleared,fixes,errors};
}
test('one watch, zero watch ID, actual browser fix contract',()=>{
  const f=fixture(); assert.equal(f.gps.start(),true); assert.equal(f.gps.start(),true); assert.equal(f.calls.length,1);
  assert.deepEqual(f.calls[0].opts,{enableHighAccuracy:true,maximumAge:0,timeout:15000});
  f.calls[0].ok(position); assert.deepEqual(f.fixes,[[{longitude:-1.259,latitude:51.752,accuracyM:3,timestampMs:1234},1500]]);
  f.gps.stop();f.gps.stop();assert.deepEqual(f.cleared,[0]);assert.equal(f.gps.active,false);
});
test('queued previous-session success and failure ignored',()=>{
  const f=fixture();f.gps.start();f.gps.stop();f.gps.start();f.calls[0].ok(position);f.calls[0].fail({code:1});
  assert.equal(f.gps.active,true);assert.deepEqual(f.fixes,[]);assert.deepEqual(f.errors,[]);
  f.calls[1].ok(position);assert.equal(f.fixes.length,1);f.gps.stop();assert.deepEqual(f.cleared,[0,1]);
});
test('denied stops, transient failures do not invent a fix',()=>{
  const f=fixture();f.gps.start();f.calls[0].fail({code:2});f.calls[0].fail({code:3});assert.equal(f.gps.active,true);
  f.calls[0].fail({code:1});f.calls[0].ok(position);assert.equal(f.gps.active,false);assert.deepEqual(f.cleared,[0]);
  assert.deepEqual(f.errors,['unavailable','timeout','permission-denied']);assert.deepEqual(f.fixes,[]);
});
test('malformed positions never enter controller; low accuracy forwarded for canonical policy',()=>{
  const f=fixture();f.gps.start();for(const p of [null,{}, {...position,coords:{...position.coords,latitude:91}}, {...position,coords:{...position.coords,longitude:NaN}}, {...position,coords:{...position.coords,accuracy:-1}}, {...position,timestamp:NaN}]) f.calls[0].ok(p);
  assert.equal(f.errors.length,6);assert.deepEqual(f.fixes,[]);f.calls[0].ok({...position,coords:{...position.coords,accuracy:100}});assert.equal(f.fixes[0][0].accuracyM,100);
});
test('unsupported and synchronous security failure explicit',()=>{
  for(const [geolocation,reason] of [[undefined,'unavailable'],[{watchPosition(){throw Object.assign(new Error(),{name:'SecurityError'});},clearWatch(){}},'permission-denied']]){
    const errors=[];const gps=createBrowserGPS({geolocation,onFix:()=>assert.fail(),onError:r=>errors.push(r)});assert.equal(gps.start(),false);assert.equal(gps.active,false);assert.deepEqual(errors,[reason]);
  }
});
test('synchronous denial clears returned ID without resurrecting session',()=>{
  const cleared=[],errors=[];const gps=createBrowserGPS({geolocation:{watchPosition(ok,fail){fail({code:1});return 7;},clearWatch:id=>cleared.push(id)},onFix:()=>assert.fail(),onError:r=>errors.push(r)});
  assert.equal(gps.start(),false);assert.equal(gps.active,false);assert.deepEqual(cleared,[7]);assert.deepEqual(errors,['permission-denied']);
});

import {createHash,webcrypto} from 'node:crypto';
import {createPublicWalk} from '../satnav-composed-public-walk/compose.mjs';
// Inherits the fictional A14 L-route fixture concept, not its controller or GPS policy.
// No network, hardware, private locations or geometry-only instruction assertion.
test('browser watch feeds actual composed route controller, cancels and recovers',async()=>{
  const A=[0,0],B=[0.001,0],C=[0.001,0.001],T=100000;
  const bytes=new TextEncoder().encode(JSON.stringify({
    nodes:[A,B,C].map(([lon,lat],i)=>({id:String(i+1),lon,lat,tags:{}})),
    ways:[{id:'10',nodes:['1','2','3'],tags:{highway:'footway'}}],relations:[]
  }));
  const entry={url:'https://example.invalid/topology.json',bytes:bytes.length,
    sha256:createHash('sha256').update(bytes).digest('hex'),
    bbox:[-0.002,-0.002,0.003,0.003],attribution:'OpenStreetMap contributors — fictional test'};
  const walk=createPublicWalk({entry,fetcher:async()=>new Response(bytes),subtle:webcrypto.subtle});
  const callbacks=[],cleared=[],views=[],errors=[];
  let clock=T;
  const gps=createBrowserGPS({
    geolocation:{watchPosition(ok,fail){callbacks.push({ok,fail});return callbacks.length-1;},clearWatch(id){cleared.push(id);}},
    now:()=>clock,onFix:(fix,now)=>views.push(walk.observe(fix,now)),onError:r=>errors.push(r)
  });
  const send=(session,p,accuracy=3,timestamp=clock)=>callbacks[session].ok({coords:{longitude:p[0],latitude:p[1],accuracy},timestamp});
  assert.equal((await walk.plan(A,C)).status,'waiting-gps');
  assert.equal(gps.start(),true);assert.equal(gps.start(),true);assert.equal(callbacks.length,1);
  send(0,A);clock+=1000;send(0,[0.0005,0]);clock+=1000;send(0,B);
  assert.ok(views.every(v=>v.status==='tracking'));
  assert.ok(views[0].remainingM>views[1].remainingM && views[1].remainingM>views[2].remainingM);
  send(0,B,31);send(0,B,3,clock-10001);send(0,[-0.001,-0.001]);
  for(const v of views.slice(3)){assert.equal(v.status,'unavailable');assert.equal(v.remainingM,undefined);}
  clock+=1000;send(0,[0.001,0.0004]);assert.equal(views.at(-1).status,'tracking');
  gps.stop();walk.stop();const count=views.length;
  assert.equal((await walk.plan(A,C)).status,'waiting-gps');assert.equal(gps.start(),true);
  send(0,B);callbacks[0].fail({code:1});assert.equal(views.length,count);assert.deepEqual(errors,[]);
  send(1,A);assert.equal(views.at(-1).status,'tracking');
  assert.ok(Math.abs(views.at(-1).remainingM-views[0].remainingM)<0.01);
  gps.stop();walk.stop();assert.deepEqual(cleared,[0,1]);assert.equal(gps.active,false);
});
