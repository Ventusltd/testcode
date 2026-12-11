import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {openCc001Federation} from './tools/satnav/regional/cc001-federation-provider.mjs';
import {buildRoutingGraph,routeCandidate} from './tools/vedic/snapshot-routing.mjs';
const m={url:'https://raw.githubusercontent.com/Ventusltd/data-federation-map-for-globalgrid2050-all-repos/71025d235b72c3382b08753cff373a7007263dc1/data/federation_map/datasets/cc001-roads/generation=a9e6816c7a20/manifest.json',bytes:65138,sha256:'f8f374d3c04bfa97b3b3f1c63522b36ea4579b08080da4ea920709d79c18b48e'};
const [input,output]=process.argv.slice(2);
const todo=JSON.parse(await readFile(input,'utf8')).canaries;
const f=await openCc001Federation({manifest:m});
const out=[];
for(const c of todo){
 const p=await f.planWindow({crs:c.crs,center:[c.i*2048+1024,c.j*2048+1024],width:2047.998});
 assert.equal(p.bytes,c.bytes);assert.equal(p.cells.length,1);assert.equal(p.affectedCells.length,0);assert.equal(p.missingCells.length,0);
 const h={nodes:new Map(),ways:new Map(),relations:new Map()};
 let rows=0;
 for await(const cell of f.readCells(p))for(const r of cell.records){
  rows++;const map=h[r.record_type];if(map.has(r.osm_id))assert.equal(map.get(r.osm_id),r.record_json);else map.set(r.osm_id,r.record_json);
 }
 const source=Object.fromEntries(Object.entries(h).map(([k,v])=>[k,[...v.values()].map(JSON.parse)]));
 let results={};
 for(const mode of ['walking','driving']){
  const g=buildRoutingGraph(source,mode);
  if(g.issues.length){results[mode]={status:'blocked-topology',issueCount:g.issues.length};continue;}
  if(!g.edges.length){results[mode]={status:'no-eligible-edge'};continue;}
  let pair;
  for(const a of g.edges){
   let b=(g.adj.get(a.to)??[]).find(b=>b.to!==a.from&&g.turnAllowed(a.id,b.id));
   if(b){pair=[a.from,b.to];break;}
  }
  if(!pair){results[mode]={status:'no-two-edge-junction',eligibleEdges:g.edges.length};continue;}
  const r=routeCandidate(g,pair[0],pair[1]);
  results[mode]={status:r.status,eligibleEdges:g.edges.length,reason:r.reason??null,distanceM:r.distanceMm===undefined?null:r.distanceMm/1000};
 }
 const row={crs:c.crs,i:c.i,j:c.j,bytes:p.bytes,rows,results};
 out.push(row);console.log(JSON.stringify(row));
}
await writeFile(output,JSON.stringify({generation:f.generation,scope:'six sampled cells only; not navigation or browser certification',canaries:out},null,2)+'\n');
