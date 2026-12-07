import assert from 'node:assert/strict';
import test from 'node:test';
import {createShell} from './app.mjs';
const geometry={type:'LineString',coordinates:[[0,0],[0.001,0]]};
function fixture(junctionReady=true,denied=false){
 let callbacks,view,clears=0,stops=0,plans=[],resolvePlan,routeData,observeCalls=0,started=0,clock=100000,observations=[];
 const listeners=new Map();
 const map={on:(k,v)=>listeners.set(k,v),off:k=>listeners.delete(k)};
 const marker=()=>({setLngLat(){return this},addTo(){return this},remove(){}});
 const controller={stop(){clears++},plan(a,b){plans.push([a,b]);return new Promise(r=>resolvePlan=r)},beginNavigation(t){started++;assert.equal(t,clock);return true},observe(value){observeCalls++;observations.push(value);return value?{status:'tracking',remainingM:123.4,nextInstruction:'Turn left'}:{status:'unavailable'}}};
 const shell=createShell({map,makeMarker:marker,createGPS:cb=>{callbacks=cb;return {start(){if(denied){cb.onError('permission-denied');return false;}return true},stop(){stops++}}},controller,routeLayer:{update:g=>routeData=g,dispose(){}},onView:v=>view=v,now:()=>clock,junctionReady});
 const fix={longitude:0,latitude:0,accuracyM:5,timestampMs:100000};
 return {shell,fix,emit:v=>callbacks.onFix(v),old:()=>callbacks,view:()=>view,route:()=>routeData,plans,resolve:()=>resolvePlan({status:'waiting-gps',geometry}),stops:()=>stops,observed:()=>observeCalls,started:()=>started,observations,clock:t=>clock=t,listeners};
}
test('selected route, navigation, remaining distance and stop',async()=>{
 const f=fixture();f.shell.locate();f.emit(f.fix);f.listeners.get('click')({lngLat:{lng:.001,lat:0}});
 const work=f.shell.plan();f.resolve();await work;assert.equal(f.view().state,'ROUTE_READY');assert.deepEqual(f.route(),geometry);
 f.shell.start();assert.equal(f.view().state,'NAVIGATING');assert.equal(f.started(),1);assert.equal(f.observed(),0);assert.equal(f.view().remainingM,undefined);
 f.clock(101000);f.emit({...f.fix,timestampMs:101000});assert.equal(f.view().remainingM,123);
 const old=f.old();f.shell.stop();old.onFix(f.fix);assert.equal(f.view().state,'STOPPED');assert.equal(f.route(),null);assert.equal(f.stops(),1);assert.equal(f.observed(),1);
});
test('superseded route cannot resurrect and stale fix cannot plan',async()=>{
 const f=fixture();f.shell.locate();f.emit(f.fix);f.shell.select([.001,0]);const work=f.shell.plan();
 f.shell.select([.002,0]);f.resolve();await work;assert.equal(f.route(),null);assert.equal(f.view().state,'DESTINATION_SELECTED');
 f.emit({...f.fix,timestampMs:0});await f.shell.plan();assert.equal(f.plans.length,1);assert.equal(f.view().canPlan,false);
});
test('no geometry-only guidance while junction dependency unverified',async()=>{
 const f=fixture(false);f.shell.locate();f.emit(f.fix);f.shell.select([.001,0]);const work=f.shell.plan();f.resolve();await work;
 assert.equal(f.view().canStart,false);f.shell.start();assert.equal(f.observed(),0);f.shell.dispose();assert.equal(f.listeners.size,0);
});

test('cached and invalid observations are forwarded to the controller seam',async()=>{
 const f=fixture();f.shell.locate();f.emit(f.fix);f.shell.select([.001,0]);const work=f.shell.plan();f.resolve();await work;
 f.shell.start();f.emit(f.fix);assert.deepEqual(f.observations,[null]);assert.equal(f.view().remainingM,undefined);
 f.clock(101000);f.emit({...f.fix,timestampMs:101000});assert.equal(f.view().remainingM,123);
 f.clock(102000);f.emit({...f.fix,timestampMs:102000,accuracyM:100});assert.equal(f.observations.at(-1),null);assert.equal(f.view().remainingM,undefined);
 f.old().onError('timeout');assert.equal(f.observations.at(-1),null);assert.equal(f.view().state,'NAVIGATING');
 f.old().onError('permission-denied');assert.equal(f.view().state,'UNAVAILABLE');assert.equal(f.view().canLocate,true);assert.equal(f.route(),null);assert.equal(f.stops(),1);
});
test('synchronous permission denial releases ownership and ignores obsolete callbacks',()=>{
 const f=fixture(true,true);f.shell.locate();const old=f.old();assert.equal(f.view().state,'UNAVAILABLE');assert.equal(f.view().canLocate,true);assert.equal(f.stops(),1);
 old.onFix(f.fix);assert.equal(f.view().state,'UNAVAILABLE');f.shell.locate();assert.equal(f.stops(),2);assert.equal(f.view().canLocate,true);
});
