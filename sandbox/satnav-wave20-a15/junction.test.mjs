// W20 A15: real provider/controller integration with fictional road topology.
// The four A12 reference and four runtime bend/junction controls remain distinct.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,webcrypto} from 'node:crypto';
import {createPublicWalk,nextJunctionTurn} from '../satnav-composed-public-walk/compose.mjs';
import {junctionInstructions} from '../satnav-composed-public-walk/chatgpt-junction-proof.mjs';
import {buildRoutingGraph} from '../satnav-composed-public-walk/vendor/tools/vedic/snapshot-routing.mjs';
import * as maths from '../satnav-composed-public-walk/vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
const points=[[0,0],[0,.001],[.001,.001],[-.001,.001]];
function source(choice,privateBranch=false){
  return {nodes:points.map(([lon,lat],i)=>({id:String(i+1),lon,lat,tags:{}})),ways:[{id:'101',nodes:['1','2','3'],tags:{highway:'residential'}},...(choice?[{id:'102',nodes:['2','4'],tags:{highway:'footway',...(privateBranch?{access:'private'}:{})}}]:[])],relations:[]};
}
function createWalk(data){
  const raw=new TextEncoder().encode(JSON.stringify(data));
  return createPublicWalk({entry:{url:'https://example.invalid/fictional-topology.json',bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex'),bbox:[-.01,-.01,.01,.01],attribution:'OpenStreetMap fictional test only'},fetcher:async()=>new Response(raw),subtle:webcrypto.subtle});
}
const fix=(p,t=10000)=>({longitude:p[0],latitude:p[1],accuracyM:3,timestampMs:t});
for(const choice of [false,true])for(const reverse of [false,true]){
  const data=source(choice),g=buildRoutingGraph(data,'walking');
  const ids=reverse?['3','2','1']:['1','2','3'];
  const label=reverse?'Turn left':'Turn right', name=(choice?'junction':'bend')+' '+label;
  test('PR49 reference: '+name,()=>{
    const chain=ids.slice(1).map((id,i)=>g.edges.find(e=>e.from===ids[i]&&e.to===id).id);
    const result=junctionInstructions(g,chain,maths);
    assert.equal(result.status,'candidate');
    assert.deepEqual(result.maneuvers.map(x=>x.instruction),choice?[label]:[]);
    assert.equal(result.totalMm,222638);
  });
  test('runtime acceptance: '+name,async()=>{
    const walk=createWalk(data),coords=reverse?points.slice(0,3).reverse():points.slice(0,3);
    const plan=await walk.plan(coords[0],coords[2]);
    assert.equal(plan.status,'waiting-gps');
    assert.deepEqual(plan.geometry.coordinates,coords);
    const actual=walk.observe(fix(coords[0]),10000);
    assert.equal(actual.status,'tracking');
    assert.equal(actual.nextInstruction,choice?label:'Follow route');
    assert.equal(actual.turnIndex,choice?1:2);
    const end=walk.observe(fix(coords[2],11000),11000);
    assert.equal(end.status,'tracking');
    assert.equal(end.nextInstruction,choice?label:'Follow route');
    assert.equal(walk.observe(fix(coords[2],12000),12000).nextInstruction,'Follow route');
    assert.ok(end.remainingM<1&&actual.remainingM>200);
  });
}
test('private branch does not create turn choice',async()=>{
  const walk=createWalk(source(true,true));
  assert.equal((await walk.plan(points[0],points[2])).status,'waiting-gps');
  assert.equal(walk.observe(fix(points[0]),10000).nextInstruction,'Follow route');
});
test('missing maneuvers are not geometry-only instructions',()=>{
  assert.equal(nextJunctionTurn({geometry:{coordinates:points.slice(0,3)}},0).label,null);
});

test('two junctions: ordered graph instructions, credible progression and invalid fix isolation',async()=>{
  const pts=[[0,0],[0,.001],[.001,.001],[.001,.002],[-.001,.001],[.002,.001]];
  const data={nodes:pts.map(([lon,lat],i)=>({id:String(i+1),lon,lat,tags:{}})),ways:[{id:'101',nodes:['1','2','3','4'],tags:{highway:'residential'}},{id:'102',nodes:['2','5'],tags:{highway:'footway'}},{id:'103',nodes:['3','6'],tags:{highway:'footway'}}],relations:[]};
  const graph=buildRoutingGraph(data,'walking');
  const chain=['1','2','3'].map((id,i)=>graph.edges.find(e=>e.from===id&&e.to===String(i+2)).id);
  const plan=junctionInstructions(graph,chain,maths);
  assert.equal(plan.status,'candidate');
  assert.deepEqual(plan.maneuvers.map(m=>[m.index,m.node,m.instruction]),[[1,'2','Turn right'],[2,'3','Turn left']]);
  const a=Math.round(maths.distanceKm(...pts[0],...pts[1])*1e6);
  const b=Math.round(maths.distanceKm(...pts[1],...pts[2])*1e6);
  assert.deepEqual(plan.maneuvers.map(m=>m.distanceFromStartMm),[a,a+b]);
  for(const m of plan.maneuvers)assert.equal(m.remainingMm,plan.totalMm-m.distanceFromStartMm);
  const walk=createWalk(data);assert.equal((await walk.plan(pts[0],pts[3])).status,'waiting-gps');
  const at=(p,t,acc=3)=>walk.observe({...fix(p,t),accuracyM:acc},t);
  assert.equal(at([0,.0008],10000).nextInstruction,'Turn right');
  assert.equal(at(pts[1],11000).nextInstruction,'Turn right');
  assert.equal(at([.00002,.001],12000).nextInstruction,'Turn right');
  assert.equal(at([.0003,.001],13000).nextInstruction,'Turn right');
  assert.equal(at([.0003,.001],13000).nextInstruction,'Turn right'); // repeated timestamp
  assert.equal(at([.0003,.001],14000,100).status,'unavailable'); // cancels confirmation
  assert.equal(at([.0003,.001],15000).nextInstruction,'Turn right');
  assert.equal(at([.0004,.001],16000).nextInstruction,'Turn left');
  assert.equal(at(pts[2],17000).nextInstruction,'Turn left');
  assert.equal(at([.001,.0013],18000).nextInstruction,'Turn left');
  const end=at([.001,.0014],19000);
  assert.equal(end.nextInstruction,'Follow route');assert.match(end.text,/Follow route/);
  assert.ok(end.remainingM>60&&end.remainingM<70);
});
test('explicit unsupported reversal is not presented as a turn',()=>{
  const g=buildRoutingGraph(source(true),'walking');
  const a=g.edges.find(e=>e.from==='1'&&e.to==='2').id,b=g.edges.find(e=>e.from==='2'&&e.to==='1').id;
  assert.equal(junctionInstructions(g,[a,b],maths).reason,'unsupported reversal');
});
test('unordered maneuver metadata fails closed',()=>{
  const route={geometry:{coordinates:[[0,0],[0,.001],[.001,.001],[.001,.002]]},maneuvers:[{index:2,instruction:'Turn left',distanceFromStartMm:200},{index:1,instruction:'Turn right',distanceFromStartMm:100}]};
  assert.equal(nextJunctionTurn(route,0).label,null);
});
