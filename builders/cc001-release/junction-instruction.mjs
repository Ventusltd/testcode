// SPDX-License-Identifier: Apache-2.0
// No instruction for ordinary bends, uncertain positions or an unverified junction.
// This consumes the same mode-filtered, restrictions-aware graph as routeCandidate.
export function walkingJunctionInstructions(graph, path, {initialBearingDeg}) {
  if(graph?.mode!=='walking'||graph.issues?.length||typeof graph.turnAllowed!=='function'
      ||!Array.isArray(path)||path.length<2||typeof initialBearingDeg!=='function') return [];
  const steps=[];
  const pos=id=>{const p=graph.sourceVertices.get(id);return p&&Number.isFinite(p.lon)&&Number.isFinite(p.lat)?[p.lon,p.lat]:null;};
  const edges=new Map(graph.edges.map(e=>[e.id,e]));
  let distanceMm=0;
  for(let i=0; i<path.length; i++){
    const incoming=edges.get(path[i]);
    if(!incoming||!Number.isSafeInteger(incoming.mm)||incoming.mm<=0)return [];
    distanceMm+=incoming.mm;
    if(!Number.isSafeInteger(distanceMm))return [];
    if(i===path.length-1)break;
    const outgoing=edges.get(path[i+1]);
    if(!outgoing||outgoing.from!==incoming.to||!graph.turnAllowed(incoming.id,outgoing.id))return [];
    const a=pos(incoming.from),b=pos(incoming.to),c=pos(outgoing.to);
    if(!a||!b||!c)return [];
    const hasChoice=(graph.adj.get(incoming.to)??[]).some(alt=>alt.to!==incoming.from&&alt.to!==outgoing.to&&graph.turnAllowed(incoming.id,alt.id));
    if(!hasChoice||incoming.mm<3000||outgoing.mm<3000)continue;
    const turn=((initialBearingDeg(...b,...c)-initialBearingDeg(...a,...b)+540)%360)-180;
    if(Math.abs(turn)>=35&&Math.abs(turn)<=145)
      steps.push({kind:turn<0?'left':'right',vertexIndex:i+1,offsetMm:distanceMm,coordinate:b});
  }
  return steps;
}
