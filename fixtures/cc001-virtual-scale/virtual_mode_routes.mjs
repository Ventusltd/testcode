import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {buildRoutingGraph,routeCandidate} from './tools/vedic/snapshot-routing.mjs';
import {compileTopology} from './tools/vedic/road-topology.mjs';
const base=process.argv[2]??'../../rn14';
const full={nodes:new Map(),ways:new Map(),relations:new Map()};
for(const id of ['258-87','258-88','259-87','259-88']){
 const m=JSON.parse(await readFile(base+'/'+id+'.meta.json','utf8'));
 const raw=await readFile(base+'/'+id+'.json');
 const hash=await crypto.subtle.digest('SHA-256',raw);
 assert.equal(Buffer.from(hash).toString('hex'),m.sha256);
 for(const r of JSON.parse(raw)){const g=full[r.record_type];if(g.has(r.osm_id))assert.equal(g.get(r.osm_id),r.record_json);else g.set(r.osm_id,r.record_json);}
}
const s=Object.fromEntries(Object.entries(full).map(([k,m])=>[k,[...m.values()].map(JSON.parse)]));
const {from,to}=JSON.parse(await readFile(base+'/result.json','utf8'));
const results={};
for(const mode of ['walking','driving']){
 const g=buildRoutingGraph(s,mode,(d,m)=>compileTopology(d,m,{maxNodes:400000,maxWays:100000,maxEdges:350000,maxWayRefs:700000}));
 let r=routeCandidate(g,from,to);
 results[mode]={status:r.status,reason:r.reason??null,issueCount:g.issues.length,from,to};
 if(r.status==='candidate'){
  const by=new Map(g.edges.map(e=>[e.id,e])), ids=[from,...r.edges.map(id=>by.get(id).to)];
  const geometry={type:'LineString',coordinates:ids.map(id=>{const {lon,lat}=g.sourceVertices.get(id);return [lon,lat]})};
  let prior=null,here=from;
  for(const id of r.edges){const e=by.get(id);assert.equal(e.from,here);if(prior)assert.ok(g.turnAllowed(prior,id));prior=id;here=e.to;}
  assert.equal(here,to);
  results[mode]={...results[mode],distanceM:r.distanceMm/1000,edgeIds:r.edges,geometry};
 }
}
console.log(JSON.stringify({scope:'offline public-map snapshot only',results},null,2));
