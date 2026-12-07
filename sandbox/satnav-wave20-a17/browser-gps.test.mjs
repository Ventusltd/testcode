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
