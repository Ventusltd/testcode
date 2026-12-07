// Reuse PR48's graph; diagnostic only, not a runtime provider.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {buildRoutingGraph,routeCandidate} from '../satnav-composed-public-walk/vendor/tools/vedic/snapshot-routing.mjs';
const dir=process.argv[2];
const read=name=>readFileSync(join(dir,name));
const sha=b=>createHash('sha256').update(b).digest('hex');
const raw=read('source.osm'),bytes=read('topology.json'),receipt=JSON.parse(read('receipt.json'));
assert.equal(receipt.status,'acquired');
assert.equal(receipt.source_bytes,raw.length);
assert.equal(receipt.topology_bytes,bytes.length);
assert.equal(receipt.source_sha256,sha(raw));
assert.equal(receipt.topology_sha256,sha(bytes));
assert.equal(receipt.licence,'ODbL-1.0');
assert.equal(receipt.source_revision,'sha256:'+sha(raw));
assert.ok(receipt.upstream_revision_timestamp===null||Number.isFinite(Date.parse(receipt.upstream_revision_timestamp)), 'invalid upstream revision timestamp');
const age=Date.now()-Date.parse(receipt.acquired_utc);
assert.ok(Number.isFinite(age)&&age>=-5000&&age<=600000,'not acquired in this run');
// A missing upstream timestamp remains an explicit unresolved database-freshness gate; the proof tests retrieval and content identity only.
const data=JSON.parse(bytes);
for(const key of ['nodes','ways','relations']) assert.equal(data[key].length,receipt.counts[key]);
const graph=buildRoutingGraph(data,'walking');
assert.deepEqual(graph.issues,[], 'unresolved topology');
assert.ok(graph.edges.length>0);
const edgeMap=new Map(graph.edges.map(e=>[e.id,e]));
// Restrict the proof to the existing public pilot bounds; never use GPS.
const inside=id=>{const p=graph.sourceVertices.get(id);return p&&p.lon>=-1.26&&p.lon<=-1.258&&p.lat>=51.751&&p.lat<=51.753};
const starts=[...graph.active].filter(inside).sort();
let found=null, attempts=0;
outer: for(const start of starts.slice(0,30)){
 const queue=[[start,0]],seen=new Set([start]);
 while(queue.length){
  const [at,depth]=queue.shift();
  if(depth>=3&&++attempts<=100){
   const result=routeCandidate(graph,start,at,'shortest',{maxStates:20000});
   if(result.status==='candidate'&&result.edges.length>=3){
    let prev=null,current=start,mm=0,valid=true;
    for(const id of result.edges){
     const e=edgeMap.get(id);
     if(!e||e.from!==current||!inside(e.to)||(prev!==null&&!graph.turnAllowed(prev,id))){valid=false;break;}
     current=e.to;prev=id;mm+=e.mm;
    }
    if(valid&&current===at){assert.equal(mm,result.distanceMm);found={edges:result.edges.length,distanceMm:mm};break outer;}
   }
  }
  if(depth>=5||attempts>=100)continue;
  for(const e of graph.adj.get(at)??[]){if(inside(e.to)&&!seen.has(e.to)){seen.add(e.to);queue.push([e.to,depth+1]);}}
 }
 if(attempts>=100)break;
}
assert.ok(found,'no multi-edge route in bounded pilot');
console.log(JSON.stringify({status:'PASS',sourceRevision:receipt.source_revision,upstreamRevisionTimestamp:receipt.upstream_revision_timestamp,upstreamFreshnessVerified:false,sourceSha256:receipt.source_sha256,topologySha256:receipt.topology_sha256,counts:receipt.counts,route:found,scope:'freshly retrieved public Oxford pilot; not national coverage or field certification'},null,2));
