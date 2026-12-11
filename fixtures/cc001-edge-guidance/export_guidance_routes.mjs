import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {openCc001Federation} from './tools/satnav/regional/cc001-federation-provider.mjs';
import {buildRoutingGraph,routeCandidate} from './tools/vedic/snapshot-routing.mjs';
import * as maths from './tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
const m={url:'https://raw.githubusercontent.com/Ventusltd/data-federation-map-for-globalgrid2050-all-repos/71025d235b72c3382b08753cff373a7007263dc1/data/federation_map/datasets/cc001-roads/generation=a9e6816c7a20/manifest.json',bytes:65138,sha256:'f8f374d3c04bfa97b3b3f1c63522b36ea4579b08080da4ea920709d79c18b48e'};
const [input,output]=process.argv.slice(2);
const todo=JSON.parse(await readFile(input,'utf8')).canaries;
const f=await openCc001Federation({manifest:m});
const result={}; const seen=[];
for(const c of todo){
 const p=await f.planWindow({crs:c.crs,center:[c.i*2048+1024,c.j*2048+1024],width:2047.998});
 if(p.missingCells.length||p.affectedCells.length)continue;
 const records={nodes:new Map(),ways:new Map(),relations:new Map()};
 for await(const cell of f.readCells(p))for(const r of cell.records)records[r.record_type].set(r.osm_id,JSON.parse(r.record_json));
 const source=Object.fromEntries(Object.entries(records).map(([k,m])=>[k,[...m.values()]]));
 for(const mode of ['walking','driving']){
  if(result[mode])continue;
  const g=buildRoutingGraph(source,mode);if(g.issues.length)continue;
  const edges=new Map(g.edges.map(e=>[e.id,e]));
  const xy=id=>{const n=g.sourceVertices.get(id);return [n.lon,n.lat];};
  for(const a of g.edges){
   const options=(g.adj.get(a.to)??[]).filter(e=>e.to!==a.from&&g.turnAllowed(a.id,e.id));
   if(options.length<2||a.mm<7000)continue;
   for(const b of options){
    if(a.way===b.way||b.mm<7000)continue;
    if(mode==='walking'&&![a.highway,b.highway].some(k=>k==='footway'||k==='path'))continue;
    const delta=(maths.initialBearingDeg(...xy(b.from),...xy(b.to))-maths.initialBearingDeg(...xy(a.from),...xy(a.to))+540)%360-180;
    if(Math.abs(delta)<35||Math.abs(delta)>135)continue;
    const route=routeCandidate(g,a.from,b.to);
    if(route.status!=='candidate'||route.edges.length!==2||route.edges[0]!==a.id||route.edges[1]!==b.id)continue;
    const ids=[a.from,a.to,b.to], dest=records.ways.get(b.way)?.tags??{};
    result[mode]={status:'candidate',routingMode:mode,roadDataGeneration:f.generation,
       geometry:{type:'LineString',coordinates:ids.map(xy)},distanceM:route.distanceMm/1000,
       decisions:[{vertex:1,eligibleAlternativeCount:options.length-1,turnAllowed:true,
          nextWayType:b.highway,nextWayName:dest.name??null,routeEdgeIds:route.edges}],
       cell:{crs:c.crs,i:c.i,j:c.j},qualification:'public map candidate; not access certification'};
    break;
   }
   if(result[mode])break;
  }
 }
 if(result.walking&&result.driving)break;
}
if(!result.walking||!result.driving)throw Error('no valid mode fixture from bounded samples: '+Object.keys(result));
await writeFile(output,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(Object.fromEntries(Object.entries(result).map(([k,v])=>[k,{distanceM:v.distanceM,type:v.decisions[0].nextWayType,cell:v.cell}]))));
