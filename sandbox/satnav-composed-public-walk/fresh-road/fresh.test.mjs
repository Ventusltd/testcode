import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {createPublicWalk} from '../compose.mjs';
import {snapshot,selectNode} from '../vendor/tools/satnav/regional/vedic-snapshot-provider.mjs';
import {buildRoutingGraph,routeCandidate} from '../vendor/tools/vedic/snapshot-routing.mjs';
import * as maths from '../vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
function receiptFreshness(acquiredUtc, verifiedMs) {
 const acquiredMs=Date.parse(acquiredUtc);
 const ageMs=verifiedMs-acquiredMs;
 return {acquiredUtc,verifiedUtc:new Date(verifiedMs).toISOString(),ageMs,
  fresh:Number.isFinite(acquiredMs)&&ageMs>=0&&ageMs<3600000};
}
const sha=b=>createHash('sha256').update(b).digest('hex');
const raw=readFileSync(process.env.SNAPSHOT_FILE);
const bbox=process.env.RECEIPT_FILE?JSON.parse(readFileSync(process.env.RECEIPT_FILE)).bbox:snapshot.bbox;
const entry={url:'https://example.invalid/immutable/'+sha(raw)+'/topology.json',bytes:raw.length,sha256:sha(raw),bbox,attribution:'OpenStreetMap contributors · ODbL 1.0'};
if(process.env.RECEIPT_FILE){
 const receipt=JSON.parse(readFileSync(process.env.RECEIPT_FILE));
 const xml=readFileSync(process.env.RAW_OSM_FILE);
 assert.equal(receipt.status,'acquired');assert.equal(receipt.source_sha256,sha(xml));
 assert.equal(receipt.source_bytes,xml.length);assert.equal(receipt.topology_sha256,entry.sha256);
 assert.equal(receipt.topology_bytes,raw.length);assert.equal(receipt.licence,'ODbL-1.0');
 const freshness=receiptFreshness(receipt.acquired_utc,Date.now());
 console.log('ACQUISITION_FRESHNESS '+JSON.stringify(freshness));
 assert.ok(freshness.fresh,'receipt must be non-future and less than one hour old; rerun the entire acquisition workflow, not only the failed consumer');
 const data=JSON.parse(raw);for(const key of ['nodes','ways','relations'])assert.equal(receipt.counts[key],data[key].length);
}else assert.equal(entry.sha256,snapshot.sha256);
const graph=buildRoutingGraph(JSON.parse(raw),'walking');
const point=id=>{const n=graph.sourceVertices.get(id);return [n.lon,n.lat]};
const fix=(p,t)=>({longitude:p[0],latitude:p[1],accuracyM:3,timestampMs:t});
const fetcher=async(url,opts)=>{assert.equal(url,entry.url);assert.equal(opts.credentials,'omit');assert.equal(opts.body,undefined);return new Response(raw)};
test('trusted manifest, real public multi-edge route, GPS progression',async()=>{
 assert.equal(graph.issues.length,0);
 const walk=createPublicWalk({entry,fetcher,subtle:webcrypto.subtle});
 assert.equal((await walk.plan([0,0],[0,1])).status,'unavailable');
 const inside=p=>p[0]>=bbox[0]&&p[0]<=bbox[2]&&p[1]>=bbox[1]&&p[1]<=bbox[3];
 const kinds=new Set(['residential','footway','pedestrian','living_street','unclassified']);
 let proof=null, attempts=0;
 outer:for(const e of graph.edges){
   if(!kinds.has(e.highway)||!inside(point(e.from))||!inside(point(e.to)))continue;
   for(const f of graph.adj.get(e.to)||[]){
     if(f.to===e.from||!kinds.has(f.highway)||!inside(point(f.to)))continue;
     const a=point(e.from),b=point(f.to);
     if(selectNode(graph,a,maths,bbox)?.id!==e.from||selectNode(graph,b,maths,bbox)?.id!==f.to)continue;
     if(++attempts>200)break outer;
     const candidate=await walk.plan(a,b);
     if(candidate.status!=='waiting-gps'||candidate.geometry.coordinates.length<3)continue;
     const start=walk.observe(fix(a,10000),10000),end=walk.observe(fix(b,20000),20000);
     if(start.status==='tracking'&&end.status==='tracking'&&start.remainingM>10&&end.remainingM<1){proof={candidate,start,end,a};break outer;}
   }
 }
 assert.ok(proof,'no eligible multi-edge public-road replay');
 assert.equal(proof.candidate.graphRevision,entry.sha256);
 assert.equal(walk.observe(fix(proof.a,0),20000).status,'unavailable');
 assert.equal(walk.observe({...fix(proof.a,20000),accuracyM:100},20000).status,'unavailable');
 assert.equal(walk.stop().geometry,null);
 console.log(JSON.stringify({source:process.env.RECEIPT_FILE?'fresh upstream':'historical control',graphRevision:entry.sha256,edges:graph.edges.length,routeVertices:proof.candidate.geometry.coordinates.length,startM:proof.start.remainingM,endM:proof.end.remainingM}));
});
test('invalid manifest and corrupted topology fail closed',async()=>{
 assert.throws(()=>createPublicWalk({entry:{...entry,url:'http://example.invalid'},fetcher,subtle:webcrypto.subtle}));
 assert.throws(()=>createPublicWalk({entry:{...entry,bytes:9*1024*1024},fetcher,subtle:webcrypto.subtle}));
 const walk=createPublicWalk({entry,fetcher:async()=>new Response(new Uint8Array(raw.length)),subtle:webcrypto.subtle});
 const e=graph.edges.find(e=>[point(e.from),point(e.to)].every(p=>p[0]>=bbox[0]&&p[0]<=bbox[2]&&p[1]>=bbox[1]&&p[1]<=bbox[3]));
 assert.ok(e);assert.match((await walk.plan(point(e.from),point(e.to))).reason,/digest mismatch/);
});

test('receipt freshness exact boundary, future timestamp, invalid date and recorded expiry',()=>{
 const acquired='2026-12-07T16:27:58.604688+00:00';
 const t=Date.parse(acquired);
 for(const [verified,expected] of [[t,true],[t+3599999,true],[t+3600000,false],[t-1,false],[Date.parse('2026-12-07T17:31:11.919Z'),false]]) {
  assert.equal(receiptFreshness(acquired,verified).fresh,expected);
 }
 assert.equal(receiptFreshness('invalid',t).fresh,false);
});
