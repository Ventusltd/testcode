// Fictional graph only, not a geographic router or field preview.
import {routeCandidate} from './vendor/snapshot-routing.mjs';
import {createRouteFollower} from './vendor/route-follower.mjs';
import {describeWalk} from './vendor/instructions.mjs';
import {toShapeManeuvers} from './vendor/shape-maneuvers.mjs';
import {present} from './presentation.mjs';
// Artificial planar metric for this fixture, not geodesy.
const distanceKm=(x,y,u,v)=>100*Math.hypot(u-x,v-y);
const initialBearingDeg=(x,y,u,v)=>(Math.atan2(u-x,v-y)*180/Math.PI+360)%360;
const distanceToSegmentKm=(x,y,a,b,c,d)=>{
 const t=Math.max(0,Math.min(1,((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2)));
 const foot=[a+t*(c-a),b+t*(d-b)];
 return {t,foot,km:distanceKm(x,y,...foot)};
};
const maths={distanceKm,initialBearingDeg,distanceToSegmentKm};
export function createDemo({connected=true}={}){
 const points={A:[0,0],B:[0,.001],C:[.001,.001],D:[.001,.002],X:[.002,0]};
 const edges=[['A','B'],['B','C'],['C','D'],['A','X']].filter(([a,b])=>connected||b!=='D').map(([from,to],i)=>({id:String(i),from,to,mm:Math.round(distanceKm(...points[from],...points[to])*1e6)}));
 const adj=new Map();for(const e of edges){if(!adj.has(e.from))adj.set(e.from,[]);adj.get(e.from).push(e);}
 const graph={mode:'walking',issues:[],active:new Set(Object.keys(points)),edges,adj,turnAllowed:()=>true};
 const route=routeCandidate(graph,'A','D','shortest');
 const unavailable=()=>({geometry:null,...present({status:'unavailable'})});
 if(route.status!=='candidate'||!route.edges.length)return {observe:unavailable};
 const byId=new Map(edges.map(e=>[e.id,e]));
 let at='A';const coords=[points.A],segments=[];
 for(const id of route.edges){
  const e=byId.get(id);if(!e||e.from!==at)return {observe:unavailable};
  const bearing=initialBearingDeg(...points[e.from],...points[e.to]);
  segments.push({kind:'road',lengthMm:e.mm,startBearing:bearing,endBearing:bearing});
  coords.push(points[e.to]);at=e.to;
 }
 if(at!=='D')return {observe:unavailable};
 // Explicitly constructed fixture: internal vertices are declared junctions.
 const plan=describeWalk({segments,junctions:segments.slice(1).map(()=> 'junction')});
 const mapped=toShapeManeuvers(plan,coords.map((_,i)=>i),coords.length);
 if(mapped.status!=='candidate')return {observe:unavailable};
 const geometry={type:'LineString',coordinates:coords};
 const locate=createRouteFollower(geometry,maths);
 return {observe(fix,now){
  const p=locate(fix,now);
  if(p.status!=='ok'||p.offRoute)return unavailable();
  const next=mapped.maneuvers.find(m=>m.index>p.segmentIndex);
  const nextInstruction=next?.instruction==='Destination approach ahead'?'Continue straight':next?.instruction;
  return {geometry:{type:'LineString',coordinates:coords.map(c=>c.slice())},...present({status:'tracking',kind:'route',remainingM:p.remainingM,nextInstruction})};
 }};
}
