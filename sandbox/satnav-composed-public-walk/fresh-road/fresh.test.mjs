import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,writeFileSync} from 'node:fs';
import {verifyFreshness,makeFreshProof,verifyReplayProof} from './receipt-time.mjs';
import {createHash,webcrypto} from 'node:crypto';
import {createPublicWalk} from '../compose.mjs';
import {snapshot,selectNode} from '../vendor/tools/satnav/regional/vedic-snapshot-provider.mjs';
import {buildRoutingGraph,routeCandidate} from '../vendor/tools/vedic/snapshot-routing.mjs';
import * as maths from '../vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const raw=readFileSync(process.env.SNAPSHOT_FILE);
const bbox=process.env.RECEIPT_FILE?JSON.parse(readFileSync(process.env.RECEIPT_FILE)).bbox:snapshot.bbox;
const entry={url:'https://example.invalid/immutable/'+sha(raw)+'/topology.json',bytes:raw.length,sha256:sha(raw),bbox,attribution:'OpenStreetMap contributors · ODbL 1.0'};
if(process.env.RECEIPT_FILE){
 const receiptBytes=readFileSync(process.env.RECEIPT_FILE);
 const receipt=JSON.parse(receiptBytes);
 const xml=readFileSync(process.env.RAW_OSM_FILE);
 assert.equal(receipt.status,'acquired');assert.equal(receipt.source_sha256,sha(xml));
 assert.equal(receipt.source_bytes,xml.length);assert.equal(receipt.topology_sha256,entry.sha256);
 assert.equal(receipt.topology_bytes,raw.length);assert.equal(receipt.licence,'ODbL-1.0');

 const data=JSON.parse(raw);for(const key of ['nodes','ways','relations'])assert.equal(receipt.counts[key],data[key].length);
 const now=Date.now();
 const context={runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,receiptSha256:sha(receiptBytes)};
 assert.ok(!(process.env.REPLAY_PROOF_FILE && process.env.FRESH_PROOF_OUT),'fresh acquisition and replay modes are mutually exclusive');
 if(process.env.REPLAY_PROOF_FILE){
   const proof=JSON.parse(readFileSync(process.env.REPLAY_PROOF_FILE));
   verifyReplayProof(receipt,proof,context,now);
   console.log(JSON.stringify({claim:'immutable replay; freshness verified earlier in this workflow attempt',acquiredUtc:receipt.acquired_utc,verifiedMs:proof.verifiedMs,replayedMs:now,ageAtVerificationMs:proof.ageMs}));
 }else{
   const ageMs=verifyFreshness(receipt.acquired_utc,now);
   console.log(JSON.stringify({claim:'fresh acquisition verification',acquiredUtc:receipt.acquired_utc,verifiedMs:now,ageMs}));
   if(process.env.FRESH_PROOF_OUT)writeFileSync(process.env.FRESH_PROOF_OUT,JSON.stringify(makeFreshProof(receipt,context,now))+'\n',{flag:'wx'});
 }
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
 console.log(JSON.stringify({source:process.env.REPLAY_PROOF_FILE?'verified snapshot replay':process.env.RECEIPT_FILE?'fresh upstream':'historical control',graphRevision:entry.sha256,edges:graph.edges.length,routeVertices:proof.candidate.geometry.coordinates.length,startM:proof.start.remainingM,endM:proof.end.remainingM}));
});
test('invalid manifest and corrupted topology fail closed',async()=>{
 assert.throws(()=>createPublicWalk({entry:{...entry,url:'http://example.invalid'},fetcher,subtle:webcrypto.subtle}));
 assert.throws(()=>createPublicWalk({entry:{...entry,bytes:9*1024*1024},fetcher,subtle:webcrypto.subtle}));
 const walk=createPublicWalk({entry,fetcher:async()=>new Response(new Uint8Array(raw.length)),subtle:webcrypto.subtle});
 const e=graph.edges.find(e=>[point(e.from),point(e.to)].every(p=>p[0]>=bbox[0]&&p[0]<=bbox[2]&&p[1]>=bbox[1]&&p[1]<=bbox[3]));
 assert.ok(e);assert.match((await walk.plan(point(e.from),point(e.to))).reason,/digest mismatch/);
});
