// SUPPORT-05-INTERFACE: synthetic cross-module contract regression.
// No network, real routes, replacement solver, or access claims.
// Run with three clean checkouts: A06, A05, A04. Optional three explicit
// successor SHAs allow the same unchanged tests to verify the eventual fix.
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {execFileSync} from "node:child_process";

export async function checkInterface({withAdmittedRoadRoute,prepareAdmittedRoute,tileIdentity}){
 const grid={crs:"EPSG:27700",pitch:2048,origin:[0,0],representation:"complete-original-ways.v1"};
 const dataset="synthetic-public-fixture",revision="fixture-1";
 const key=tileIdentity({...grid,dataset,revision,i:0,j:0});
 const receipt={dataset,revision,source_timestamp:"2026-12-07T00:00:00Z",attribution:"synthetic",licence:"test-only",crs:grid.crs,pitch_m:grid.pitch,origin:grid.origin,tile_i:0,tile_j:0,bounds_projected:[0,0,2048,2048],source_sha256:"a".repeat(64),counts:{nodes:0,ways:0,relations:0},status:"verified-empty",coverage_evidence:"synthetic-only",coverage:"complete",parquet:null};
 const signal={aborted:false};
 const plan={dataset,revision,grid,required:[key],tiles:[{key,dataset,revision,state:"empty",coverageVerified:true,receipt}],start:"1",end:"2",requestId:"request-7",navigationRevision:7,maxRouteEdges:17,maxStates:31};
 const decode=()=>{throw Error("verified empty must not decode");};
 const checks=[];
 function check(name,actual,expected){checks.push({name,actual,expected,pass:JSON.stringify(actual)===JSON.stringify(expected)});}
 let captured,calls=0;
 await withAdmittedRoadRoute({plan,decode,routeAdmitted:async req=>{calls++;captured=req;return {status:"unavailable",reason:"fixture"};},compiler:{},signal});
 check("exactly one graph callback",calls,1);
 check("physical grid forwarded",captured?.grid??null,grid);
 check("cancellation signal forwarded",captured?.signal===signal,true);
 check("request identity forwarded",captured?.requestId??null,plan.requestId);
 check("navigation generation forwarded",captured?.navigationRevision??null,plan.navigationRevision);
 check("edge budget forwarded",captured?.maxRouteEdges??null,plan.maxRouteEdges);
 check("search budget forwarded",captured?.maxStates??null,plan.maxStates);
 let solverCalls=0;
 // Inert service doubles deliberately exercise the boundary, not routing.
 const services={buildRoutingGraph:()=>({issues:[],edges:[],sourceVertices:new Map(),turnAllowed:()=>false}),routeCandidate:()=>{solverCalls++;return {status:"unavailable",reason:"fixture-no-route"};},tileCover:()=>[],tileIdentity,project:()=>[0,0],junctionInstructions:()=>({status:"unavailable"}),maths:{distanceKm:()=>0,initialBearingDeg:()=>0}};
 const actual=await withAdmittedRoadRoute({plan,decode,routeAdmitted:prepareAdmittedRoute,compiler:services,signal});
 check("actual compact adapter reaches empty-graph solver",solverCalls,1);
 check("actual compact adapter retains explicit no-route",actual.reason,"fixture-no-route");
 let rejected=0;
 const bad={...plan,tiles:[{...plan.tiles[0],receipt:{...receipt,coverage:"partial-source-candidate-not-complete"}}]};
 const negative=await withAdmittedRoadRoute({plan:bad,decode,routeAdmitted:()=>{rejected++;},compiler:services,signal});
 check("partial coverage never reaches graph",rejected,0);
 check("partial coverage rejected",negative.reason,"incomplete-coverage");
 let cancelled=0;
 const cancel=await withAdmittedRoadRoute({plan,decode,routeAdmitted:()=>{cancelled++;},compiler:services,signal:{aborted:true}});
 check("pre-aborted request never invokes graph",cancelled,0);
 check("pre-aborted request unavailable",cancel.status,"unavailable");
 const failed=checks.filter(x=>!x.pass).length;
 return {checks,passed:checks.length-failed,failed,detail:actual.detail??null};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2);
 if(args.length!==3&&args.length!==6)throw Error("usage: node contract.mjs A06_CHECKOUT A05_CHECKOUT A04_CHECKOUT [A06_SHA A05_SHA A04_SHA]");
 const pins=args.length===6?args.slice(3):["f590d32a2b61360d0f49f402ec28da00f1a3430c","d08861fd1d5f4c90acb24d0d1a8628026a4b67c7","f4a9c4d93dc36e3bf8c0fc55b37b27b2f23c3b4d"];
 for(const [i,pin] of pins.entries()){
  if(!/^[a-f0-9]{40}$/.test(pin))throw Error("full SHA required");
  const actual=execFileSync("git",["-C",args[i],"rev-parse","HEAD"],{encoding:"utf8"}).trim();
  if(actual!==pin)throw Error("checkout mismatch: "+actual+" expected "+pin);
  if(execFileSync("git",["-C",args[i],"status","--porcelain"],{encoding:"utf8"}).trim())throw Error("checkout not clean");
 }
 const load=(i,file)=>import(pathToFileURL(resolve(args[i],file)).href);
 const a=await load(0,"tools/cc001-native/road-consumer.mjs"),b=await load(1,"integration/compact-route.mjs"),c=await load(2,"tools/vedic/regional-core.mjs");
 const report=await checkInterface({...a,...b,...c});
 console.log(JSON.stringify({pins,...report},null,2));
 if(report.failed)process.exitCode=1;
}
