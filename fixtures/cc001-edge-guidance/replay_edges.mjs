// Run from a pinned GridAtlas checkout root. Uses the existing graph and follower.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import proj4 from 'proj4';
import {openCc001Federation} from './tools/satnav/regional/cc001-federation-provider.mjs';
import {createCc001Projector} from './tools/satnav/regional/cc001-projector.mjs';
import {buildRoutingGraph} from './tools/vedic/snapshot-routing.mjs';
import {createRouteFollower} from './tools/satnav/line/route-follower.mjs';
import * as maths from './tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';

const project=createCc001Projector(proj4);
const manifest={url:'https://raw.githubusercontent.com/Ventusltd/data-federation-map-for-globalgrid2050-all-repos/71025d235b72c3382b08753cff373a7007263dc1/data/federation_map/datasets/cc001-roads/generation=a9e6816c7a20/manifest.json',bytes:65138,sha256:'f8f374d3c04bfa97b3b3f1c63522b36ea4579b08080da4ea920709d79c18b48e'};
const batch=JSON.parse(await readFile(process.argv[2],'utf8'));
const federation=await openCc001Federation({manifest});
const speed=20000/3.6;
function endpoint(n){return [n.lon,n.lat];}
function sample(p,now){return {longitude:p[0],latitude:p[1],accuracyM:4,timestampMs:now};}
function testTracking(a,b){
 const metre=maths.distanceKm(...a,...b)*1000;
 if(!(metre>0))return {state:'degenerate'};
 const bearing=maths.initialBearingDeg(...a,...b);
 const count=Math.ceil(metre/850);
 const geometry={type:'LineString',coordinates:[a]};
 for(let i=1;i<count;i++)geometry.coordinates.push(maths.destinationPoint(...a,metre*i/(1000*count),bearing));
 geometry.coordinates.push(b);
 const locate=createRouteFollower(geometry,maths), t=1700000000000, end=t+1000*metre/speed;
 const from=locate(sample(a,t),t),to=locate(sample(b,end),end);
 if(from.status!=='ok'||to.status!=='ok') return {state:'tracking-uncertain'};
 if(from.offRoute||to.offRoute||from.progressM>0.25||to.remainingM>0.25)return {state:'tracking-mismatch'};
 if(locate(sample(b,end),end+11000).status!=='stale')return {state:'stale-fix-mismatch'};
 return {state:'pass',virtualMs:end-t};
}
for(const c of batch.cells){
 const report={crs:c.crs,i:c.i,j:c.j,sourceBytes:c.bytes,modes:{}};
 try{
  const p=await federation.planWindow({crs:c.crs,center:[c.i*2048+1024,c.j*2048+1024],width:2047.998});
  assert.equal(p.bytes,c.bytes);assert.equal(p.cells.length,1);
  if(p.affectedCells.length||p.missingCells.length){report.status='unavailable-coverage';console.log(JSON.stringify(report));continue;}
  const h={nodes:new Map(),ways:new Map(),relations:new Map()};let rows=0;
  for await(const cell of federation.readCells(p))for(const r of cell.records){
    rows++;const map=h[r.record_type];if(map.has(r.osm_id))assert.equal(map.get(r.osm_id),r.record_json);else map.set(r.osm_id,r.record_json);
  }
  report.rows=rows;const source=Object.fromEntries(Object.entries(h).map(([k,m])=>[k,[...m.values()].map(JSON.parse)]));
  for(const mode of ['walking','driving']){
   const g=buildRoutingGraph(source,mode);
   if(g.issues.length){report.modes[mode]={status:'topology-blocked',issues:g.issues.length,eligibleEdgesUnplayed:g.edges.length};continue;}
   const modeResult={status:'sampled',ownedEligible:0,replayed:0,pass:0,failures:{},otherCell:0,
    seamEdgesObserved:0,approvedAdjacentTurns:0,rejectedAdjacentTurns:0,virtualMs:0,accessQuarantined:g.quarantined.size};
   const seen=createHash('sha256'),geo=new Map(),xy=new Map();
   function get(k){if(!geo.has(k)){const a=endpoint(g.sourceVertices.get(k));geo.set(k,a);xy.set(k,project(c.crs,a));}return geo.get(k);}
   for(const e of g.edges){
    const a=get(e.from),b=get(e.to),pa=xy.get(e.from),pb=xy.get(e.to);
    // Midpoint ownership avoids double counting copies as more cells are replayed.
    const midpoint=[Math.floor((pa[0]+pb[0])/4096),Math.floor((pa[1]+pb[1])/4096)];
    if(midpoint[0]!==c.i||midpoint[1]!==c.j){modeResult.otherCell++;continue;}
    modeResult.ownedEligible++;seen.update(e.id+'\n');
    const res=testTracking(a,b);modeResult.replayed++;
    if(res.state==='pass'){modeResult.pass++;modeResult.virtualMs+=res.virtualMs;}
    else modeResult.failures[res.state]=(modeResult.failures[res.state]??0)+1;
    if(pa.some((x,i)=>Math.floor(x/2048)!==Math.floor(pb[i]/2048)))modeResult.seamEdgesObserved++;
    for(const next of g.adj.get(e.to)??[]){
     if(g.turnAllowed(e.id,next.id))modeResult.approvedAdjacentTurns++;else modeResult.rejectedAdjacentTurns++;
    }
   }
   modeResult.edgeIdSha256=seen.digest('hex');report.modes[mode]=modeResult;
  }
  report.status='replayed';
 }catch(e){report.status='blocked';report.reason=String(e);}
 console.log(JSON.stringify(report));
}
