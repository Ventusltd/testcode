// Generic synthetic presentation lab. No route search, GPS watch, map ownership or access determination.
export const caution = 'Guidance based on mapped roads and paths. Check local conditions, signs and access restrictions. Use your own judgement.';
const unavailable = () => ({status:'unavailable',text:'Route unavailable',remainingM:null});
export function present(route, tracking) {
  if (!route || !tracking || tracking.status !== 'tracking' ||
      route.revision !== tracking.revision || route.requestId !== tracking.requestId ||
      !Number.isSafeInteger(route.shapeCount) || route.shapeCount < 2 ||
      !Number.isInteger(tracking.segmentIndex) || tracking.segmentIndex < 0 ||
      tracking.segmentIndex >= route.shapeCount-1 ||
      !Number.isFinite(tracking.remainingM) || tracking.remainingM < 0 ||
      !Array.isArray(route.maneuvers) || !route.maneuvers.length) return unavailable();
  let previous=-1;
  for(const m of route.maneuvers) {
    if(!m || !Number.isInteger(m.index) || m.index <= previous || m.index >= route.shapeCount ||
       !['Continue straight','Turn left','Turn right','Follow the footpath','Destination approach ahead'].includes(m.instruction))
      return unavailable();
    previous=m.index;
  }
  // Shape-vertex index, not a logical segment number. No inference from a line.
  const next=route.maneuvers.find(m=>m.index>tracking.segmentIndex);
  return next ? {status:'tracking',text:next.instruction,remainingM:Math.round(tracking.remainingM)} : unavailable();
}
export const route = Object.freeze({revision:'fictional-1',requestId:1,shapeCount:4,
  maneuvers:[{index:0,instruction:'Continue straight'},{index:1,instruction:'Turn right'},
    {index:2,instruction:'Turn left'},{index:3,instruction:'Destination approach ahead'}]});
export const tracking = Object.freeze({status:'tracking',revision:'fictional-1',requestId:1,segmentIndex:0,remainingM:120});
export function prove(){
 let n=0;const check=(actual,expected)=>{n++;if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error(JSON.stringify({actual,expected}));};
 check(present(route,tracking),{status:'tracking',text:'Turn right',remainingM:120});
 check(present(route,{...tracking,segmentIndex:1,remainingM:75.2}),{status:'tracking',text:'Turn left',remainingM:75});
 check(present(route,{...tracking,segmentIndex:2,remainingM:19}),{status:'tracking',text:'Destination approach ahead',remainingM:19});
 for(const change of [{status:'offline'},{revision:'stale'},{requestId:2},{segmentIndex:3},{segmentIndex:-1},{remainingM:-1},{remainingM:NaN}])
   check(present(route,{...tracking,...change}),unavailable());
 for(const change of [{shapeCount:1},{maneuvers:[]},{maneuvers:[{index:4,instruction:'Turn right'}]},{maneuvers:[{index:1,instruction:'Turn right'},{index:1,instruction:'Turn left'}]},{maneuvers:[{index:1,instruction:'Unknown'}]}])
   check(present({...route,...change},tracking),unavailable());
 check(present(null,tracking),unavailable());check(present(route,null),unavailable());
 return n;
}
