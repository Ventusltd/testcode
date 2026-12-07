// SPDX-License-Identifier: Apache-2.0
// Explicit, bounded OSM pilot only. No GPS data leaves the browser.
import {buildRoutingGraph,routeCandidate} from '../../vedic/snapshot-routing.mjs';
import {readVerifiedShard} from '../../vedic/regional-io.mjs';
export const snapshot=Object.freeze({
 url:'https://raw.githubusercontent.com/Ventusltd/neural-link-between-agents/62b7eac15510397c2f1e4f79da3981fe82de68a9/SESSIONS/2026-12-02-SATNAV-ORIENT-20/FIXTURES/vedic-e02-osm-oxford/contents/topology.json',
 bytes:371462,sha256:'50372236298639e6f1d35c9059c755716614b5ddcfa4bd177837514e689ed7d6',
 bbox:Object.freeze([-1.2600,51.7510,-1.2580,51.7530]),date:'2026-12-03',
 attribution:'OpenStreetMap contributors · ODbL 1.0'
});
const inside=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=snapshot.bbox[0]&&p[0]<=snapshot.bbox[2]&&p[1]>=snapshot.bbox[1]&&p[1]<=snapshot.bbox[3];
const point=n=>[n.lon,n.lat];
export function selectNode(graph,at,maths){
 const hits=[];
 for(const id of graph.active){const n=graph.sourceVertices.get(id),p=point(n);if(!inside(p))continue;const d=maths.distanceKm(...at,...p)*1000;if(Number.isFinite(d)&&d<=10)hits.push({id,p,d});}
 hits.sort((a,b)=>a.d-b.d||a.id.localeCompare(b.id));
 // Distinct topological nodes at a similar distance are ambiguous; never invent connectors.
 return hits.length&&(!hits[1]||hits[1].d-hits[0].d>3)?hits[0]:null;
}
export function createSnapshotProvider({maths,fetcher=globalThis.fetch,subtle=globalThis.crypto?.subtle}={}){
 if(!maths||typeof fetcher!=='function'||!subtle)return null;
 // One graph at a time; mode change discards the prior decoded graph.
 let retained=null;
 return async req=>{
  const {mode,objective,origin,target,signal,requestId,revision}=req;
  const fail=reason=>({terminal:true,reason});
  if(!inside(origin)||!inside(target))return fail('outside-oxford-snapshot');
  if(!['walking','driving'].includes(mode)||!['shortest','fastest'].includes(objective)||mode==='walking'&&objective!=='shortest')return fail('unsupported-objective');
  if(signal?.aborted)return fail('cancelled');
  let graph=retained?.mode===mode?retained.graph:null;
  if(!graph){
   const bytes=await readVerifiedShard(snapshot,{signal,subtle,fetcher:(url,opts)=>fetcher(url,{...opts,referrerPolicy:'no-referrer',cache:'force-cache'})});
   if(signal?.aborted)return fail('cancelled');
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   graph=buildRoutingGraph(data,mode);
   if(signal?.aborted)return fail('cancelled');
   retained={mode,graph};
  }
  if(graph.issues.length)return fail('unresolved-topology');
  const from=selectNode(graph,origin,maths),to=selectNode(graph,target,maths);
  if(!from||!to||from.id===to.id)return fail('ambiguous-or-identical-snap');
  const result=routeCandidate(graph,from.id,to.id,objective==='fastest'?'estimated-fastest':'shortest',{maxStates:20000});
  if(result.status!=='candidate'||!result.edges.length||result.edges.length>2000)return fail(result.reason??'empty-route');
  const byId=new Map(graph.edges.map(e=>[e.id,e]));
  let at=from.id,last=null;const coordinates=[from.p];
  for(const id of result.edges){const e=byId.get(id);if(!e||e.from!==at||(last!==null&&!graph.turnAllowed(last,id)))return fail('invalid-route-chain');at=e.to;last=id;const p=point(graph.sourceVertices.get(at));if(!inside(p))return fail('route-exits-pilot');coordinates.push(p);}
  if(at!==to.id||signal?.aborted)return fail('stale-or-invalid-endpoint');
  return {eligible:true,graphRevision:snapshot.sha256,requestId,revision,mode,objective,geometry:{type:'LineString',coordinates},distanceMm:result.distanceMm,estimatedMs:result.estimatedMs,accessVerified:false,objectiveVerified:false,liveTraffic:false,source:snapshot.attribution};
 };
}
