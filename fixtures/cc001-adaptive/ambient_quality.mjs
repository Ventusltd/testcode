// Prototype policy for *optional* map context. Route, guidance and dial are separate.
export const caps=Object.freeze([
 Object.freeze({name:'route-only',inputBytes:0,decodedBytes:0,vertices:0,parallel:0}),
 Object.freeze({name:'lean',inputBytes:512*1024,decodedBytes:4*1024**2,vertices:14000,parallel:1}),
 Object.freeze({name:'standard',inputBytes:1536*1024,decodedBytes:12*1024**2,vertices:42000,parallel:2}),
 Object.freeze({name:'detail',inputBytes:3*1024**2,decodedBytes:24*1024**2,vertices:85000,parallel:2})
]);
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const clean=ms=>Number.isFinite(ms)&&ms>=0;
const within=(value,c)=>['inputBytes','decodedBytes','vertices'].every(k=>valid(value?.[k])&&value[k]<=c[k]);
const hasSamples=s=>Number.isInteger(s.frames)&&s.frames>=30&&valid(s.p95FrameMs);
export function makeAmbientPolicy(){
 let level=1,good=0,lastTime=-1,upgradeAfter=0;
 const decision=(reason,more=false)=>({level:caps[level].name,limits:caps[level],reason,allowOptionalFetch:more,
      keepRoute:true,keepSpeedometer:true,keepInstructions:true});
 return {observe(s){
  if(!s||!clean(s.nowMs)||s.nowMs<=lastTime){good=0;return decision('stale-measurement');}
  lastTime=s.nowMs;
  const drop=(n,reason)=>{
   level=n;good=0;upgradeAfter=s.nowMs+8000;return decision(reason);
  };
  if(s.rendererUnavailable===true||s.memoryPressure===true)return drop(0,'preserve-navigation');
  let demand=1;
  if(valid(s.metresPerPixel)&&s.metresPerPixel<=8)demand=2;
  if(valid(s.metresPerPixel)&&s.metresPerPixel<=1.5&&s.inspectDetails===true)demand=3;
  if(s.dataSaver===true||s.pinLean===true||s.movingFast===true)demand=Math.min(demand,1);
  if(level>demand)return drop(demand,'less-detail-needed');
  if(hasSamples(s)&&s.p95FrameMs>=40)return drop(Math.max(0,level-1),'slow-frames');
  if(s.fetchInProgress===true){good=0;return decision('optional-request-already-pending');}
  // Forecast must include decoded old chunks + pending new chunks simultaneously.
  if(level&&s.nextWindow&&!within(s.nextWindow,caps[level])){
    return drop(Math.max(0,level-1),'stay-within-overlap-budget');
  }
  const stable=s.stableViewport===true&&hasSamples(s)&&s.p95FrameMs<=22;
  if(stable&&s.nowMs>=upgradeAfter&&demand>level&&within(s.nextWindow,caps[level+1])){
    good++;
    if(good>=3){level++;good=0;upgradeAfter=s.nowMs+8000;return decision('detail-needed-and-headroom-observed',true);}
  }else good=0;
  return decision('current-detail',level>0&&within(s.nextWindow,caps[level]));
 }};
}
