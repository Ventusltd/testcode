// Independent composition; no second GPS watch, no alternate route solver.
import {createSnapshotProvider} from './vendor/tools/satnav/regional/vedic-snapshot-provider.mjs';
import {createRouteFollower} from './vendor/tools/satnav/line/route-follower.mjs';
import * as maths from './vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
import {createArrival} from './arrival.mjs';
import {present,caution} from './presentation.mjs';
export {caution};
// Legacy geometry diagnostic retained for the inherited bearing regression only.
// It is not a navigation decision: runtime uses graph-derived maneuvers.
export function nextTurn(coords,index){
  for(let i=Math.max(0,index);i<coords.length-2;i++){
    const a=coords[i],b=coords[i+1],c=coords[i+2];
    if(maths.distanceKm(...a,...b)<0.001||maths.distanceKm(...b,...c)<0.001)continue;
    const x=maths.initialBearingDeg(...a,...b),y=maths.initialBearingDeg(...b,...c);
    const delta=((y-x+540)%360)-180;
    if(Math.abs(delta)>=30&&Math.abs(delta)<150)return {label:delta>0?'Turn right':'Turn left',index:i+1};
    if(Math.abs(delta)>=150)return {label:null,index:i+1}; // never disguise a U-turn
  }
  return {label:'Continue straight',index:coords.length-1};
}
export function nextJunctionTurn(route,index){
  const count=route?.geometry?.coordinates?.length;
  if(!Number.isSafeInteger(count)||count<2||!Number.isSafeInteger(index)||index<0||index>=count-1||!Array.isArray(route.maneuvers))return {label:null,index:null};
  for(const m of route.maneuvers){
    if(!Number.isSafeInteger(m.index)||m.index<1||m.index>=count-1||!['Turn left','Turn right'].includes(m.instruction))return {label:null,index:null};
  }
  const next=route.maneuvers.find(m=>m.index>index);
  return next?{label:next.instruction,index:next.index}:{label:'Continue straight',index:count-1};
}
const unavailable=reason=>({status:'unavailable',reason,geometry:null,text:'Route unavailable',caution});
export function createPublicWalk({fetcher,subtle,entry}={}){
  const provider=createSnapshotProvider({maths,fetcher,subtle,entry});
  if(!provider)throw Error('provider unavailable');
  let revision=0,route=null,follower=null,abort=null,destination=null,startedAt=null,arrived=null;
  const arrival=createArrival();
  // Explicit start separates planning/preview from active navigation. No second GPS watch.
  function beginNavigation(now=Date.now()){
    if(!route||!Number.isFinite(now))return false;
    if(startedAt!==null)return true;
    arrival.reset();startedAt=now;arrived=null;return true;
  }
  function stop(){revision++;abort?.abort();abort=null;route=null;follower=null;destination=null;startedAt=null;arrived=null;arrival.reset();return unavailable('stopped')}
  async function plan(origin,target){
    stop();const id=revision;abort=new AbortController();
    const requested=Array.isArray(target)?target.slice():target;
    try{
      const result=await provider({mode:'walking',objective:'shortest',origin,target:requested,signal:abort.signal,requestId:id,revision:id});
      if(id!==revision)return unavailable('superseded');
      if(!result.eligible)return unavailable(result.reason);
      follower=createRouteFollower(result.geometry,maths);route=result;destination=requested;
      return {status:'waiting-gps',geometry:route.geometry,source:route.source,graphRevision:route.graphRevision,text:'Waiting for GPS',caution};
    }catch(e){return unavailable(id===revision?String(e):'superseded')}
  }
  function observe(fix,now){
    if(!route||!follower)return unavailable('no route');
    if(arrived)return {...arrived}; // terminal until explicit stop or replacement
    const state=follower(fix,now);
    if(state.status!=='ok'||state.offRoute){arrival.reset();return unavailable(state.offRoute?'off route':state.status);}
    if(startedAt!==null){
      // Both actual selected destination proximity and route progress must support arrival.
      // Distance to destination is an arrival gate only, never the remaining-distance display.
      const distanceM=Math.max(state.remainingM,maths.distanceKm(fix.longitude,fix.latitude,...destination)*1000);
      if(fix.timestampMs<startedAt){arrival.reset();return unavailable('pre-start fix');}
      if(arrival.observe({fix,metrics:{distanceM},key:revision,now})){
        arrived={status:'arrived',geometry:route.geometry,source:route.source,remainingM:state.remainingM,nextInstruction:null,text:'Arrived — verify position and access',caution};
        return {...arrived};
      }
    }
    const turn=nextJunctionTurn(route,state.segmentIndex);
    const view=present({status:'tracking',kind:'route',remainingM:state.remainingM,nextInstruction:turn.label});
    return {status:'tracking',geometry:route.geometry,source:route.source,remainingM:state.remainingM,nextInstruction:turn.label,turnIndex:turn.index,...view};
  }
  return {plan,observe,stop,beginNavigation};
}
