// CC-001 / Course of Time: independent junction-aware proof, no production authority.
// Execute with SNAPSHOT_FILE and COMPOSE_ROOT pointing to the pinned composition checkout.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function junctionInstructions(graph, edgeIds, maths) {
  const byId = new Map(graph.edges.map(e=>[e.id,e]));
  const fail = reason => ({status:'unavailable',reason,maneuvers:[]});
  if(graph.issues.length || !edgeIds.length) return fail('invalid graph or route');
  const edges=edgeIds.map(id=>byId.get(id));
  if(edges.some(e=>!e)) return fail('unknown edge');
  const point=id=>{const n=graph.sourceVertices.get(id);return [n.lon,n.lat]};
  let totalMm=0;
  const maneuvers=[];
  for(let i=0;i<edges.length;i++){
    const e=edges[i], a=point(e.from), b=point(e.to);
    if(i){
      const prev=edges[i-1];
      if(prev.to!==e.from || !graph.turnAllowed(prev.id,e.id)) return fail('invalid chain');
      const options=new Set((graph.adj.get(e.from)||[])
        .filter(x=>x.to!==prev.from && graph.turnAllowed(prev.id,x.id))
        .map(x=>x.to));
      const x=maths.initialBearingDeg(...point(prev.from),...a);
      const y=maths.initialBearingDeg(...a,...b);
      const delta=((y-x+540)%360)-180;
      if(!Number.isFinite(delta)||Math.abs(delta)>=150) return fail('unsupported reversal');
      // A curve on a single connected road is not a junction instruction.
      if(options.size>1 && Math.abs(delta)>25)
        maneuvers.push({index:i,node:e.from,instruction:delta>0?'Turn right':'Turn left',distanceFromStartMm:totalMm});
    }
    const mm=Math.round(maths.distanceKm(...a,...b)*1e6);
    if(!Number.isSafeInteger(mm)||mm<=0||!Number.isSafeInteger(totalMm+mm))return fail('invalid distance');
    totalMm+=mm;
  }
  return {status:'candidate',totalMm,maneuvers:maneuvers.map(x=>({...x,remainingMm:totalMm-x.distanceFromStartMm}))};
}

if(process.env.SNAPSHOT_FILE){
 const root=resolve(process.env.COMPOSE_ROOT||'.');
 const load=p=>import(pathToFileURL(resolve(root,p)).href);
 const {buildRoutingGraph,routeCandidate}=await load('vendor/tools/vedic/snapshot-routing.mjs');
 const {snapshot}=await load('vendor/tools/satnav/regional/vedic-snapshot-provider.mjs');
 const maths=await load('vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs');
 const source=JSON.parse(readFileSync(process.env.SNAPSHOT_FILE,'utf8'));
 const graph=buildRoutingGraph(source,'walking');
 const inside=id=>{const n=graph.sourceVertices.get(id);return n.lon>=snapshot.bbox[0]&&n.lon<=snapshot.bbox[2]&&n.lat>=snapshot.bbox[1]&&n.lat<=snapshot.bbox[3]};
 test('real archived road junction: calculated shortest path, source identity and distance',()=>{
   assert.equal(graph.issues.length,0);
   const byId=new Map(graph.edges.map(e=>[e.id,e]));
   let proof=null, attempts=0;
   outer:for(const incoming of graph.edges){
     if(!inside(incoming.from)||!inside(incoming.to))continue;
     const options=(graph.adj.get(incoming.to)||[]).filter(e=>e.to!==incoming.from&&inside(e.to)&&graph.turnAllowed(incoming.id,e.id));
     if(new Set(options.map(e=>e.to)).size<2)continue;
     for(const outgoing of options){
       const candidate=junctionInstructions(graph,[incoming.id,outgoing.id],maths);
       if(!candidate.maneuvers.length)continue;
       if(++attempts>250)break outer;
       const routed=routeCandidate(graph,incoming.from,outgoing.to,'shortest',{maxStates:20000});
       if(routed.status!=='candidate'||!routed.edges.every(id=>{const e=byId.get(id);return inside(e.from)&&inside(e.to)}))continue;
       const result=junctionInstructions(graph,routed.edges,maths);
       if(result.status!=='candidate'||!result.maneuvers.length)continue;
       const reverse=routeCandidate(graph,outgoing.to,incoming.from,'shortest',{maxStates:20000});
       if(reverse.status!=='candidate'||!reverse.edges.every(id=>{const e=byId.get(id);return inside(e.from)&&inside(e.to)}))continue;
       const back=junctionInstructions(graph,reverse.edges,maths);
       if(back.status!=='candidate')continue;
       const turns=new Set([...result.maneuvers,...back.maneuvers].map(m=>m.instruction));
       if(turns.has('Turn left')&&turns.has('Turn right')){proof={result,back};break outer;}
     }
   }
   assert.ok(proof,'no real-road shortest-route pair proving both turn directions in reviewed boundary');
   for(const r of [proof.result,proof.back])for(const m of r.maneuvers){
     assert.ok(graph.active.has(m.node));assert.ok(m.remainingMm>0);assert.equal(m.remainingMm,r.totalMm-m.distanceFromStartMm);
   }
   console.log('real-road junction proof',JSON.stringify(proof));
 });
 test('synthetic bend, restricted branch, disconnected chain and two true turns',()=>{
   const nodes=[[1,0,0],[2,0,.001],[3,.001,.001],[4,.001,.002],[5,-.001,.001],[6,.002,.001]];
   const g=buildRoutingGraph({nodes:nodes.map(([id,lon,lat])=>({id:String(id),lon,lat,tags:{}})),
     ways:[{id:'101',nodes:['1','2','3','4'],tags:{highway:'residential'}},
       {id:'102',nodes:['2','5'],tags:{highway:'footway'}},
       {id:'103',nodes:['3','6'],tags:{highway:'footway'}},
       {id:'104',nodes:['1','5'],tags:{highway:'footway',access:'private'}}],relations:[]},'walking');
   const edge=(a,b)=>g.edges.find(e=>e.from===a&&e.to===b).id;
   const chain=[edge('1','2'),edge('2','3'),edge('3','4')];
   const plan=junctionInstructions(g,chain,maths);
   assert.deepEqual(plan.maneuvers.map(m=>m.instruction),['Turn right','Turn left']);
   assert.ok(!g.edges.some(e=>e.way==='104'));
   assert.equal(junctionInstructions(g,[chain[0],chain[2]],maths).status,'unavailable');
   const bend={...g,adj:new Map(g.adj)};
   bend.adj.set('2',g.adj.get('2').filter(e=>e.to!=='5'));
   assert.deepEqual(junctionInstructions(bend,chain,maths).maneuvers.map(m=>m.instruction),['Turn left']);
 });
}else if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 throw Error('SNAPSHOT_FILE required for executable proof');
}
