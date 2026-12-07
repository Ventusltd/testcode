import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,webcrypto} from 'node:crypto';
import {createPublicWalk} from '../satnav-composed-public-walk/compose.mjs';
import {createBrowserGPS} from '../satnav-wave20-a17/browser-gps.mjs';
// Fictional graph, real inherited modules; no network, device GPS, or map claims.
const A=[0,0],B=[0.001,0],C=[0.001,0.001],D=[0.002,0];
const raw=new TextEncoder().encode(JSON.stringify({nodes:[A,B,C,D].map(([lon,lat],i)=>({id:String(i+1),lon,lat,tags:{}})),ways:[{id:'10',nodes:['1','2','3'],tags:{highway:'footway'}},{id:'11',nodes:['2','4'],tags:{highway:'footway'}}],relations:[]}));
const entry={url:'https://example.invalid/fixture.json',bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex'),bbox:[-0.001,-0.001,0.003,0.002],attribution:'OpenStreetMap contributors (fictional control)'};
test('single GPS watch drives inherited graph-aware controller and stops cleanly',async()=>{
 const controller=createPublicWalk({entry,fetcher:async()=>new Response(raw),subtle:webcrypto.subtle});
 const p=await controller.plan(A,C);assert.equal(p.status,'waiting-gps',JSON.stringify(p));
 const calls=[],cleared=[],views=[],errors=[];let now=100000;
 const geolocation={watchPosition(ok,fail){calls.push({ok,fail});return calls.length-1;},clearWatch(id){cleared.push(id);}};
 const gps=createBrowserGPS({geolocation,now:()=>now,onFix:(fix,t)=>views.push(controller.observe(fix,t)),onError:e=>errors.push(e)});
 const emit=(i,point,accuracy=3,t=now)=>calls[i].ok({coords:{longitude:point[0],latitude:point[1],accuracy},timestamp:t});
 assert.equal(gps.start(),true);assert.equal(gps.start(),true);assert.equal(calls.length,1);
 emit(0,A);assert.equal(views.at(-1).status,'tracking');assert.equal(views.at(-1).nextInstruction,'Turn left');const initial=views.at(-1).remainingM;
 now+=1000;emit(0,[0.0005,0]);assert.ok(views.at(-1).remainingM<initial);assert.equal(views.at(-1).nextInstruction,'Turn left');
 now+=1000;emit(0,[0.001,0.0005]);assert.equal(views.at(-1).status,'tracking');assert.equal(views.at(-1).nextInstruction,'Turn left');
 // A single distinct post-turn fix, or a duplicate timestamp, must not consume a maneuver.
 emit(0,[0.001,0.0005]);assert.equal(views.at(-1).nextInstruction,'Turn left');
 now+=1000;emit(0,[0.001,0.0006],100);assert.equal(views.at(-1).status,'unavailable');
 now+=1000;emit(0,[0.001,0.0006]);assert.equal(views.at(-1).nextInstruction,'Turn left');
 now+=1000;emit(0,[0.001,0.0007]);assert.equal(views.at(-1).nextInstruction,'Follow route');
 emit(0,C,31);assert.equal(views.at(-1).status,'unavailable');assert.equal(views.at(-1).geometry,null);
 emit(0,C,3,now-10001);assert.equal(views.at(-1).status,'unavailable');
 const before=views.length;gps.stop();controller.stop();emit(0,C);calls[0].fail({code:1});assert.equal(views.length,before);assert.deepEqual(errors,[]);assert.deepEqual(cleared,[0]);
 assert.equal(gps.start(),true);emit(1,C);assert.equal(views.at(-1).status,'unavailable');assert.equal(views.at(-1).geometry,null);gps.stop();assert.deepEqual(cleared,[0,1]);
});

test('explicit Start and interrupted arrival evidence through actual GPS adapter and controller',async()=>{
 const controller=createPublicWalk({entry,fetcher:async()=>new Response(raw),subtle:webcrypto.subtle});
 assert.equal((await controller.plan(A,C)).status,'waiting-gps');
 let now=100000,cb;const cleared=[],views=[];
 const geolocation={watchPosition(ok,fail){cb={ok,fail};return 0;},clearWatch(id){cleared.push(id);}};
 const gps=createBrowserGPS({geolocation,now:()=>now,onFix:(fix,t)=>{
   const view=controller.observe(fix,t);views.push(view);
   if(view.status==='arrived')gps.stop();
 },onError:()=>views.push(controller.observe(null,now))});
 const emit=(point=C,accuracy=3,t=now)=>cb.ok({coords:{longitude:point[0],latitude:point[1],accuracy},timestamp:t});
 assert.equal(gps.start(),true);
 for(let i=0;i<3;i++){now+=1000;emit();assert.equal(views.at(-1).status,'tracking');}
 now+=1000;assert.equal(controller.beginNavigation(now),true);
 emit(C,3,now-1000);assert.equal(views.at(-1).status,'unavailable');
 emit();assert.equal(views.at(-1).status,'tracking');
 emit();assert.equal(views.at(-1).status,'tracking');
 now+=1000;emit();assert.equal(views.at(-1).status,'tracking');
 now+=1000;emit(C,100);assert.equal(views.at(-1).status,'unavailable');
 now+=1000;emit();assert.equal(views.at(-1).status,'tracking');
 now+=1000;emit();assert.equal(views.at(-1).status,'tracking');
 now+=1000;emit([NaN,0]);assert.equal(views.at(-1).status,'unavailable');
 for(let i=0;i<2;i++){now+=1000;emit();assert.equal(views.at(-1).status,'tracking');}
 now+=1000;emit();assert.equal(views.at(-1).status,'arrived');
 assert.deepEqual(cleared,[0]);assert.equal(gps.active,false);
 const count=views.length;now+=1000;emit();assert.equal(views.length,count);
 controller.stop();assert.equal(controller.beginNavigation(now),false);
});
