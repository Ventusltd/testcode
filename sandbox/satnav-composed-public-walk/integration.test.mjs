import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,writeFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {createPublicWalk,nextTurn} from './compose.mjs';
import {attachRouteLayer} from './map-adapter.mjs';
import {snapshot} from './vendor/tools/satnav/regional/vedic-snapshot-provider.mjs';
import {buildRoutingGraph} from './vendor/tools/vedic/snapshot-routing.mjs';
const raw=readFileSync(process.env.SNAPSHOT_FILE);
const data=JSON.parse(raw);
const graph=buildRoutingGraph(data,'walking');
const publicKinds=new Set(['residential','footway','pedestrian','living_street','unclassified']);
const inside=p=>p[0]>=snapshot.bbox[0]&&p[0]<=snapshot.bbox[2]&&p[1]>=snapshot.bbox[1]&&p[1]<=snapshot.bbox[3];
const point=id=>{const n=graph.sourceVertices.get(id);return [n.lon,n.lat]};
const fix=(p,t=10000)=>({longitude:p[0],latitude:p[1],accuracyM:3,timestampMs:t});
test('canonical turn sign and U-turn unavailable',()=>{
 assert.equal(nextTurn([[0,0],[0,0.001],[0.001,0.001]],0).label,'Turn right');
 assert.equal(nextTurn([[0,0],[0,0.001],[-0.001,0.001]],0).label,'Turn left');
 assert.equal(nextTurn([[0,0],[0,0.001],[0,0]],0).label,null);
 assert.equal(nextTurn([[0,0],[0,0.001],[0,0.002]],0).label,'Continue straight');
});
test('verified historical real-road graph -> route -> GPS follower -> A08 presentation',async()=>{
 let reads=0;
 const walk=createPublicWalk({subtle:webcrypto.subtle,fetcher:async(url,opts)=>{
  assert.equal(url,snapshot.url);assert.equal(opts.credentials,'omit');assert.equal(opts.body,undefined);
  reads++;return new Response(raw);
 }});
 assert.equal((await walk.plan([0,0],[0,1])).status,'unavailable');assert.equal(reads,0);
 let result=null;
 for(const e of graph.edges){
   if(!publicKinds.has(e.highway))continue;
   const p=point(e.from),q=point(e.to);
   if(!inside(p)||!inside(q))continue;
   const candidate=await walk.plan(p,q);
   if(candidate.status==='waiting-gps'){
     const s=walk.observe(fix(p),10000);
     if(s.status==='tracking'&&s.remainingM>5&&s.nextInstruction){result={p,q,candidate,s};break;}
   }
 }
 assert.ok(result,'no suitable public-road fixture');assert.equal(reads,1,'reuse verified graph');
 const {p,q,candidate,s}=result;
 const end=walk.observe(fix(q),10000);
 assert.equal(end.status,'tracking');assert.ok(end.remainingM<s.remainingM);
 assert.ok(end.remainingM<1);
 assert.match(s.text,/remaining/);assert.equal(candidate.graphRevision,snapshot.sha256);
 assert.equal(walk.observe(fix(p,0),20000).status,'unavailable');
 assert.equal(walk.observe({...fix(p),accuracyM:100},10000).status,'unavailable');
 assert.equal(walk.observe(fix([0,0]),10000).status,'unavailable');
 assert.equal(walk.stop().geometry,null);assert.equal(walk.observe(fix(p),10000).status,'unavailable');
 writeFileSync('route-fixture.json',JSON.stringify({geometry:candidate.geometry,start:p,end:q,graphRevision:candidate.graphRevision}));
});
test('corrupt archive cannot create navigation',async()=>{
 const walk=createPublicWalk({subtle:webcrypto.subtle,fetcher:async()=>new Response(new Uint8Array(raw.length))});
 const e=graph.edges.find(e=>inside(point(e.from))&&inside(point(e.to)));
 assert.ok(e);
 const r=await walk.plan(point(e.from),point(e.to));
 assert.equal(r.status,'unavailable');assert.match(r.reason,/digest mismatch/);
});
test('same route survives two style reloads and clears on unavailable',()=>{
 let sources=new Map(),layers=new Map(),listener;
 const map={isStyleLoaded:()=>true,on:(n,f)=>{listener=f},off:()=>{},getSource:id=>sources.get(id),getLayer:id=>layers.get(id),addSource:(id,x)=>sources.set(id,{data:x.data,setData(v){this.data=v}}),addLayer:x=>layers.set(x.id,x),removeLayer:id=>layers.delete(id),removeSource:id=>sources.delete(id)};
 const adapter=attachRouteLayer(map),geometry={type:'LineString',coordinates:[[0,0],[0,0.001]]};
 adapter.update(geometry);
 for(let i=0;i<2;i++){sources.clear();layers.clear();listener();assert.deepEqual([...sources.values()][0].data.geometry,geometry);assert.equal(layers.size,1)}
 adapter.update(null);assert.equal([...sources.values()][0].data.features.length,0);
 adapter.dispose();assert.equal(sources.size,0);
});

test('route updates during pending source load, deferred style readiness and no endless idle writes',()=>{
 let ready=true,sources=new Map(),layers=new Map(),events=new Map(),writes=0;
 const map={isStyleLoaded:()=>ready,on:(n,f)=>events.set(n,f),off:(n,f)=>{if(events.get(n)===f)events.delete(n)},getSource:id=>sources.get(id),getLayer:id=>layers.get(id),addSource:(id,x)=>{ready=false;sources.set(id,{data:x.data,setData(v){writes++;this.data=v;ready=false}})},addLayer:x=>layers.set(x.id,x),removeLayer:id=>layers.delete(id),removeSource:id=>sources.delete(id)};
 const geometry={type:'LineString',coordinates:[[0,0],[0,0.001]]};
 const adapter=attachRouteLayer(map);
 assert.equal(ready,false);
 adapter.update(geometry);
 assert.deepEqual([...sources.values()][0].data.geometry,geometry,'must update existing busy source');
 ready=true;events.get('idle')();assert.equal(writes,1,'idle must not re-submit unchanged geometry');
 sources.clear();layers.clear();ready=false;events.get('style.load')();
 assert.equal(sources.size,0);
 ready=true;events.get('idle')();
 assert.deepEqual([...sources.values()][0].data.geometry,geometry,'deferred style must restore latest route');
 adapter.update(null);assert.equal([...sources.values()][0].data.features.length,0);
 adapter.dispose();adapter.dispose();assert.equal(events.size,0);assert.equal(sources.size,0);assert.equal(layers.size,0);
});
