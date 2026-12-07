// Independent composition; no second GPS watch, no alternate route solver.
import {createSnapshotProvider} from './vendor/tools/satnav/regional/vedic-snapshot-provider.mjs';
import {createRouteFollower} from './vendor/tools/satnav/line/route-follower.mjs';
import * as maths from './vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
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
// The maneuver distances are canonical geodesy metadata, not a second remaining-distance calculation.
export function nextJunctionTurn(route,index,progressM=0,accuracyM=0){
  const count=route?.geometry?.coordinates?.length;
  if(!Number.isSafeInteger(count)||count<2||!Number.isSafeInteger(index)||index<0||index>=count-1||!Array.isArray(route.maneuvers)||!Number.isFinite(progressM)||progressM<0||!Number.isFinite(accuracyM)||accuracyM<0)return {label:null,index:null};
  let previousIndex=0,previousMm=0;
  for(const m of route.maneuvers){
    if(!Number.isSafeInteger(m.index)||m.index<=previousIndex||m.index>=count-1||!['Turn left','Turn right'].includes(m.instruction)||!Number.isSafeInteger(m.distanceFromStartMm)||m.distanceFromStartMm<=previousMm)return {label:null,index:null};
    previousIndex=m.index;previousMm=m.distanceFromStartMm;
  }
  // Keep the current instruction through a junction until projected progress
  // is beyond the turn by the reported accuracy (minimum five metres).
  const next=route.maneuvers.find(m=>m.index>index||progressM<=m.distanceFromStartMm/1000+Math.max(5,accuracyM)+1);
  return next?{label:next.instruction,index:next.index}:{label:'Follow route',index:count-1};
}
const unavailable=reason=>({status:'unavailable',reason,geometry:null,text:'Route unavailable',caution});
export function createPublicWalk({fetcher,subtle,entry}={}){
  const provider=createSnapshotProvider({maths,fetcher,subtle,entry});
  if(!provider)throw Error('provider unavailable');
  let revision=0,route=null,follower=null,abort=null,turn=null,pending=null,lastFixTime=-Infinity;
  function stop(){revision++;abort?.abort();abort=null;route=null;follower=null;turn=null;pending=null;lastFixTime=-Infinity;return unavailable('stopped')}
  async function plan(origin,target){
    stop();const id=revision;abort=new AbortController();
    try{
      const result=await provider({mode:'walking',objective:'shortest',origin,target,signal:abort.signal,requestId:id,revision:id});
      if(id!==revision)return unavailable('superseded');
      if(!result.eligible)return unavailable(result.reason);
      follower=createRouteFollower(result.geometry,maths);route=result;
      turn=nextJunctionTurn(route,0);
      return {status:'waiting-gps',geometry:route.geometry,source:route.source,graphRevision:route.graphRevision,text:'Waiting for GPS',caution};
    }catch(e){return unavailable(id===revision?String(e):'superseded')}
  }
  function observe(fix,now){
    if(!route||!follower)return unavailable('no route');
    const state=follower(fix,now);
    if(state.status!=='ok'||state.offRoute){pending=null;return unavailable(state.offRoute?'off route':state.status);}
    const candidate=nextJunctionTurn(route,state.segmentIndex,state.progressM,state.accuracyM);
    // A single fix (or repeated timestamp) cannot consume a maneuver.
    if(fix.timestampMs>lastFixTime){
      lastFixTime=fix.timestampMs;
      if(candidate.index===turn.index&&candidate.label===turn.label)pending=null;
      else if(pending?.index===candidate.index&&pending?.label===candidate.label){turn=candidate;pending=null;}
      else pending=candidate;
    }
    const view=present({status:'tracking',kind:'route',remainingM:state.remainingM,nextInstruction:turn.label});
    return {status:'tracking',geometry:route.geometry,source:route.source,remainingM:state.remainingM,nextInstruction:turn.label,turnIndex:turn.index,...view};
  }
  return {plan,observe,stop};
}
