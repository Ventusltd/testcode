// SPDX-License-Identifier: Apache-2.0
// Decorative magnetic rose, separate from the stricter true turn/arrow calculation.
const delta=(a,b)=>((a-b+180)%360+360)%360-180;
export function createHeadingDisplay({tauMs=95,freshMs=900,maxStepDeg=24}={}){
 let state=null;
 function reset(){state=null;}
 function push(o){
  if(!o||o.reference!=='magnetic'||!Number.isFinite(o.degrees)||!Number.isFinite(o.timestampMs)
    ||!Number.isFinite(o.accuracyDeg)||o.accuracyDeg<=0||o.accuracyDeg>25){reset();return;}
  if(state&&o.timestampMs<=state.timestampMs)return;
  const dt=state?o.timestampMs-state.timestampMs:Infinity;
  if(!state||dt>freshMs||state.frame!==o.frame||state.provenance!==o.provenance)
   state={...o,display:o.degrees};
  else {
   const step=(1-Math.exp(-dt/tauMs))*delta(o.degrees,state.display);
   state={...o,display:state.display+Math.max(-maxStepDeg,Math.min(maxStepDeg,step))};
  }
 }
 function read(t,frame){
  if(!state||state.frame!==frame||!Number.isFinite(t)||t<state.timestampMs||t-state.timestampMs>freshMs)return null;
  return state.display;
 }
 return {reset,push,read};
}
