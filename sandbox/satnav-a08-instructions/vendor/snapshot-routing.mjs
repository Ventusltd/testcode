// VEDIC E03: bounded snapshot pilot, not a live navigation provider.
import {compileTopology} from './road-topology.mjs';
export function buildRoutingGraph(source,mode,compiler=compileTopology){
 const base=compiler(source,mode), ways=new Map(source.ways.map(w=>[w.id,w])), permit=new Set(["yes","designated","permissive"]);
 const accessKeys=mode==="walking"?["foot","access"]:["motorcar","motor_vehicle","vehicle","access"];
 const quarantined=new Map(), nodes=base.vertices;
 const conditional=t=>Object.keys(t).some(k=>k.endsWith(":conditional")&&/^(access|vehicle|motor_vehicle|motorcar|foot|oneway)/.test(k));
 const nodeAllowed=n=>{const t=n.tags??{},v=accessKeys.map(k=>t[k]).find(v=>v!==undefined);if(conditional(t))return false;if(v!==undefined)return permit.has(v);return !t.barrier};
 const distance=(a,b)=>{const rad=Math.PI/180,dlat=(b.lat-a.lat)*rad,dlon=(b.lon-a.lon)*rad,h=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlon/2)**2;return Math.max(1,Math.round(6371008.8*2*Math.asin(Math.min(1,Math.sqrt(h)))*1000))};
 function speed(t){const v=t.maxspeed;if(v!==undefined){const m=String(v).match(/^(\d+(?:\.\d+)?)\s*(mph|km\/h|kph)?$/);if(!m||Number(m[1])<=0)return null;return Math.min(30,Number(m[1])*(m[2]==="mph"?1.609344:1));}return t.highway==="service"?10:20}
 const edges=[],adj=new Map(),active=new Set();
 for(const e of base.edges){const a=nodes.get(e.from),b=nodes.get(e.to),t=ways.get(e.way).tags??{};let reason=null;
 if(!nodeAllowed(a)||!nodeAllowed(b))reason="node-access-or-barrier";
 else if(Object.keys(t).some(k=>/^(access|vehicle|motor_vehicle|motorcar|foot):(forward|backward)(:|$)/.test(k)))reason="directional-access-unsupported";
 else if(mode==="driving"&&Object.keys(t).some(k=>/^(maxheight|maxweight|maxwidth|maxlength|maxaxleload|hazmat)(:|$)/.test(k)))reason="vehicle-restriction-unsupported";
 if(reason){quarantined.set(e.id,reason);continue}
 const mm=distance(a,b),kph=mode==="driving"?speed(t):null,ms=kph===null?null:Math.max(1,Math.ceil(mm*3.6/kph));
 const x={...e,mm,ms,speedBasis:kph===null?null:t.maxspeed===undefined?"class-model":"capped-tag-model",bridge:t.bridge??null,tunnel:t.tunnel??null,highway:t.highway};
 edges.push(x);active.add(x.from);active.add(x.to);if(!adj.has(x.from))adj.set(x.from,[]);adj.get(x.from).push(x)
 }
 return {mode,edges,adj,active,quarantined,issues:base.issues,turnAllowed:base.turnAllowed,sourceVertices:nodes};
}

export function routeCandidate(g,start,end,objective="shortest",{maxStates=100000}={}){
 const fail=reason=>({status:"unavailable",reason});
 if(!["shortest","estimated-fastest"].includes(objective)||objective==="estimated-fastest"&&g.mode!=="driving")return fail("objective");
 if(g.issues.length)return fail("unresolved-topology");
 if(!g.active.has(start)||!g.active.has(end))return fail("endpoint-not-in-eligible-graph");
 if(!Number.isSafeInteger(maxStates)||maxStates<1)return fail("invalid-budget");
 if(objective==="estimated-fastest"&&g.edges.some(e=>e.ms===null))return fail("unresolved-speed-model");
 const first={node:start,last:null,cost:0,mm:0,ms:0,prev:null},key=q=>JSON.stringify([q.node,q.last]),best=new Map([[key(first),0]]),queue=[first];let expanded=0;
 while(queue.length){queue.sort((a,b)=>b.cost-a.cost);const q=queue.pop();if(q.cost!==best.get(key(q)))continue;if(++expanded>maxStates)return fail("state-budget");
 if(q.node===end){const edges=[];for(let p=q;p.prev;p=p.prev)edges.push(p.last);return {status:"candidate",objective,distanceMm:q.mm,estimatedMs:objective==="estimated-fastest"?q.ms:null,edges:edges.reverse(),expanded,scope:"mapped snapshot only; not legal or live route certification"}}
 for(const e of g.adj.get(q.node)??[]){if(q.last!==null&&!g.turnAllowed(q.last,e.id))continue;const cost=q.cost+(objective==="shortest"?e.mm:e.ms),r={node:e.to,last:e.id,cost,mm:q.mm+e.mm,ms:q.ms+(e.ms??0),prev:q},k=key(r);if(!Number.isSafeInteger(cost))return fail("cost-overflow");if(cost>=(best.get(k)??Infinity))continue;best.set(k,cost);queue.push(r)}
 }
 return fail("no-connection-in-snapshot");
}

export function weakComponents(g){const adj=new Map();for(const e of g.edges){for(const [a,b] of [[e.from,e.to],[e.to,e.from]]){if(!adj.has(a))adj.set(a,new Set());adj.get(a).add(b)}}const seen=new Set(),sizes=[];for(const a of adj.keys()){if(seen.has(a))continue;const q=[a];seen.add(a);let n=0;while(q.length){const x=q.pop();n++;for(const b of adj.get(x))if(!seen.has(b)){seen.add(b);q.push(b)}}sizes.push(n)}return sizes.sort((a,b)=>b-a)}
