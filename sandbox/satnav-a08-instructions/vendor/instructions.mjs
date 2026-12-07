// P1-08 research prototype: pure formatting of an already validated, generic walking route.
// No graph search, coordinate processing, GPS, access decisions or arrival detection.
// Distances and bearings are supplied by the upstream canonical route authority.
const unavailable = reason => ({status:'unavailable',reason,maneuvers:[]});
const bearingOK = x => Number.isFinite(x) && x >= 0 && x < 360;
const kindOK = x => x === 'road' || x === 'footpath';
export function describeWalk(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    return unavailable('incomplete-route');
  const {segments, junctions} = input;
  if (!Array.isArray(segments) || !segments.length || !Array.isArray(junctions) ||
      junctions.length !== segments.length - 1) return unavailable('incomplete-route');
  let totalMm = 0;
  const cumulative = [0];
  for (const s of segments) {
    if (!s || !Number.isSafeInteger(s.lengthMm) || s.lengthMm <= 0 ||
        !bearingOK(s.startBearing) || !bearingOK(s.endBearing) || !kindOK(s.kind))
      return unavailable('invalid-segment');
    totalMm += s.lengthMm;
    if (!Number.isSafeInteger(totalMm)) return unavailable('distance-overflow');
    cumulative.push(totalMm);
  }
  const maneuvers = [{index:0,instruction:segments[0].kind === 'footpath' ?
    'Follow the footpath' : 'Continue straight',distanceFromStartMm:0}];
  for (let i=1; i<segments.length; i++) {
    const j = junctions[i-1], a = segments[i-1], b = segments[i];
    // A bend is not a decision point. Unknown metadata must not fabricate a turn.
    if (j !== 'junction' && j !== 'bend') return unavailable('unverified-junction');
    if (j === 'bend') {
      if (a.kind !== b.kind) return unavailable('unverified-path-transition');
      continue;
    }
    const delta = ((b.startBearing-a.endBearing+540)%360)-180;
    if (Math.abs(delta) >= 150) return unavailable('unsupported-reversal');
    const instruction = Math.abs(delta) <= 25 ?
      (b.kind === 'footpath' && a.kind !== 'footpath' ? 'Follow the footpath' : 'Continue straight') :
      (delta > 0 ? 'Turn right' : 'Turn left');
    maneuvers.push({index:i,instruction,distanceFromStartMm:cumulative[i]});
  }
  // Endpoint on the route is not evidence of physical arrival or permission to enter.
  maneuvers.push({index:segments.length,instruction:'Destination approach ahead',distanceFromStartMm:totalMm});
  return {status:'candidate',totalMm,maneuvers:maneuvers.map((m,i)=>({...m,
    distanceToNextMm:i+1<maneuvers.length ? maneuvers[i+1].distanceFromStartMm-m.distanceFromStartMm : null,
    remainingMm:totalMm-m.distanceFromStartMm}))};
}
