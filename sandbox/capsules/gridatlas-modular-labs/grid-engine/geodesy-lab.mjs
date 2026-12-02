import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pin = Object.freeze({commit:'1059f8ca9ecc36242c2f55e29cc3a3cca754d004',generation:'202612020930',path:'tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs',bytes:16842,sha256:'69234c6996c547551237284f87f29d47f05e85916c463f91dc6928f34aaeede3'});
const sha = b => createHash('sha256').update(b).digest('hex');
function requireThat(ok, why) { if (!ok) throw new Error(why); }
function verify(b) { requireThat(b.length===pin.bytes && sha(b)===pin.sha256,'original source pin mismatch'); }
function near(actual, expected, tolerance) {
  requireThat(Number.isFinite(actual) && Math.abs(actual-expected)<=tolerance, `expected ${expected} ± ${tolerance}, got ${actual}`);
}
const checks = {
  'equator-one-degree': g => near(g.distanceKm(0,0,1,0),111.31949079327357,1e-9),
  'equator-ellipsoid': g => near(g.distanceEllipsoidalKm(0,0,1,0),111.31949079327357,1e-6),
  'coincident': g => near(g.distanceKm(10,51,10,51),0,0),
  'symmetry': g => near(g.distanceKm(-2,52,1,54),g.distanceKm(1,54,-2,52),1e-9),
  'antimeridian-distance': g => near(g.distanceKm(179,0,-179,0),222.63898158654714,1e-8),
  'cardinal-bearing': g => {near(g.initialBearingDeg(0,0,1,0),90,1e-9);near(g.initialBearingDeg(0,0,0,1),0,1e-9);},
  'destination-equator': g => {const p=g.destinationPoint(0,0,111.31949079327357,90);near(p[0],1,1e-9);near(p[1],0,1e-9);},
  'segment-interior': g => {const r=g.distanceToSegmentKm(0,1,-1,0,1,0);near(r.km,111.31949079327357,1e-9);near(r.t,0.5,1e-12);},
  'segment-degenerate': g => {const r=g.distanceToSegmentKm(0,0,1,0,1,0);near(r.km,111.31949079327357,1e-9);near(r.t,0,0);},
  'empty-line': g => requireThat(g.distanceToLineKm(0,0,[])===null,'empty line must return null'),
  'path-kilometres': g => near(g.pathLengthKm([[0,0],[1,0],[2,0]]),222.63898158654714,1e-8),
  'area-units': g => {const a=g.areaUnits(1);near(a.hectares,100,0);near(a.squareMetres,1000000,0);},
  'index-nearest': g => {const x=new g.SpatialIndex(0.1);x.add(1,0.02,0);x.add(2,0.01,0);const r=x.nearest(0,0,id=>id===1?2.2263898158654714:1.1131949079327357,5);requireThat(r?.id===2,'nearest id');},
  'index-segment-dedup': g => {const x=new g.SpatialIndex(0.1);x.addSegment(7,-0.25,0,0.25,0);let calls=0;const r=x.nearest(0,0,()=>{calls++;return 0;},5);requireThat(r?.id===7&&calls===1,'segment measured once');},
  'screening-caveat': g => requireThat(/not a cable route/i.test(g.STRAIGHT_LINE_CAVEAT.distance)&&/cannot be inferred/i.test(g.STRAIGHT_LINE_CAVEAT.headroom),'missing screening caveat')
};
const start=performance.now();
const receipt={lab:'grid-engine',source_commit:pin.commit,generation:pin.generation,source_hashes:[pin],test_head:process.env.TESTCODE_HEAD||null,execution_command:process.argv,execution_environment:{node:process.version,platform:process.platform,arch:process.arch},fixture_hashes:[{path:'geodesy-lab.mjs',sha256:sha(readFileSync(fileURLToPath(import.meta.url))),bytes:readFileSync(fileURLToPath(import.meta.url)).length}],simulation_boundary:'Synthetic numerical coordinates; original geodesy module only; no browser, map, network or electrical data',planned:Object.keys(checks).length,passed:0,failed:0,blocked:0,skipped:0,scenarios:[],limitations:['No Grid Engine integration, voltage classification, actual substation selection or connection assessment. Invalid input behaviour is characterised separately, not approved.']};
let bytes;
try {
  requireThat(process.argv.length===3,'usage: node geodesy-lab.mjs /path/to/local/gridatlas');
  bytes=execFileSync('git',['-C',process.argv[2],'show',`${pin.commit}:${pin.path}`],{stdio:['ignore','pipe','pipe']});
  verify(bytes);
  receipt.source_verified=true;
} catch(e) {
  receipt.source_verified=false;receipt.blocker=String(e.message);receipt.blocked=receipt.planned;
}
if (receipt.source_verified) {
  const corrupted=Buffer.from(bytes);corrupted[0]^=1;
  try { verify(corrupted);receipt.negative_control={expected:'reject corrupted bytes',observed:'accepted',status:'FAIL'}; }
  catch(e) {receipt.negative_control={expected:'reject corrupted bytes',observed:e.message,status:'PASS'};}
  try {
    requireThat(receipt.negative_control.status==='PASS','negative control did not fail');
    const g=await import(`data:text/javascript;base64,${bytes.toString('base64')}`);
    for (const [id,fn] of Object.entries(checks)) {
      try {fn(g);receipt.passed++;receipt.scenarios.push({id,status:'PASS'});}
      catch(e){receipt.failed++;receipt.scenarios.push({id,status:'FAIL',error:e.message});}
    }
    receipt.observations={nonfinite_distance:String(g.distanceKm(NaN,0,0,0)),out_of_range_latitude:String(g.distanceKm(0,91,0,0)),note:'Input validation is not promised by primitive; caller validation remains untested'};
  } catch(e){receipt.blocker=String(e.message);receipt.blocked=receipt.planned-receipt.passed-receipt.failed;}
}
receipt.duration_ms=performance.now()-start;
receipt.exit_status=(receipt.failed||receipt.blocked||!receipt.source_verified)?1:0;
console.log(JSON.stringify(receipt,null,2));
process.exitCode=receipt.exit_status;
