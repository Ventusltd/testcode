// Extracted verbatim from PR49 junction proof; browser-safe, no Node imports.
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
