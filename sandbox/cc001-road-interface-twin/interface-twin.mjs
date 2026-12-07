// CC001-ROAD-SUPPORT-05-INTERFACE — synthetic cross-module characterization.
// No map, data fetch, real locations, routing algorithm, or production integration.
// A06 f590d32a2b61360d0f49f402ec28da00f1a3430c; A05 d08861fd1d5f4c90acb24d0d1a8628026a4b67c7; A04 f4a9c4d93dc36e3bf8c0fc55b37b27b2f23c3b4d.
// Import runInterfaceTwin and supply actual exports from these pinned checkouts.
// Characterization reproduces known defects, NOT release acceptance.
export async function runInterfaceTwin({withAdmittedRoadRoute,prepareAdmittedRoute,tileIdentity}){
 const results=[];
 const check=(name,condition)=>{results.push({name,pass:!!condition});if(!condition)throw Error(name)};
 const dataset="fictional-roads",revision="fixture-1",grid={crs:"EPSG:27700",pitch:2048,origin:[0,0],representation:"complete-original-ways.v1"};
 const key=tileIdentity({dataset,revision,...grid,i:1,j:1});
 const source={nodes:[{id:"1",lat:0,lon:0},{id:"2",lat:0,lon:0.00001}],ways:[{id:"3",nodes:["1","2"],tags:{highway:"footway"}}],relations:[]};
 const edge={id:"e",from:"1",to:"2",mm:1000};
 const graph={sourceVertices:new Map(source.nodes.map(n=>[n.id,n])),edges:[edge],issues:[],turnAllowed:()=>true};
 // Fixed return fixture only; actual inherited compiler/solver not executed.
 const services={tileIdentity,project:()=>[2050,2050],tileCover:()=>[{i:1,j:1}],
 buildRoutingGraph:()=>graph,routeCandidate:()=>({status:"candidate",edges:["e"],distanceMm:1000,expanded:1}),
 junctionInstructions:()=>({status:"candidate",totalMm:1000,maneuvers:[]}),
 maths:{distanceKm:()=>0.001,initialBearingDeg:()=>90}};
 const sha="a".repeat(64);
 function receipt(i=1,coverage="complete"){return {dataset,revision,source_timestamp:"2026-12-07T00:00:00Z",attribution:"fictional fixture",licence:"test-only",crs:grid.crs,pitch_m:2048,origin:[0,0],tile_i:i,tile_j:1,bounds_projected:[i*2048,2048,(i+1)*2048,4096],source_sha256:sha,counts:{nodes:2,ways:1,relations:0},status:"published-candidate",coverage,parquet:{rows:3,tile_i:i,tile_j:1,duckdb:"1.3.2",compression:"ZSTD",bytes:3,sha256:sha,source_sha256:sha,file:"fixture.parquet"}}}
 const plan=(r=receipt())=>({dataset,revision,grid,required:[key],tiles:[{key,dataset,revision,state:"ready",coverageVerified:true,receipt:r}],start:"1",end:"2",requestId:"synthetic-request",navigationRevision:17,maxRouteEdges:5,maxStates:20});
 let decoded=0,released=0,seen;
 const decode=async()=>{decoded++;return {source,release(){released++}}};
 const route=(req,s)=>{seen=req;return prepareAdmittedRoute(req,s)};
 const invoke=(p,fn=route,signal)=>withAdmittedRoadRoute({plan:p,decode,routeAdmitted:fn,compiler:services,signal});
 const p=plan();
 const direct=await invoke(p);
 check("known missing grid produces unavailable, not a route",direct.status==="unavailable"&&direct.detail==="unsupported physical route grid");
 check("A06 request omits grid and request correlation",seen.grid===undefined&&seen.requestId===undefined&&seen.navigationRevision===undefined);
 check("decoded lease released on route rejection",decoded===1&&released===1);
 // Minimal forwarding witness only; not a second production adapter.
 const forwarded=(req,s)=>route({...req,grid:p.grid,requestId:p.requestId,navigationRevision:p.navigationRevision,maxRouteEdges:p.maxRouteEdges,maxStates:p.maxStates},s);
 const fixed=await invoke(p,forwarded);
 check("forwarding the existing grid contract reaches compact candidate",fixed.status==="candidate"&&fixed.eligible===true);
 check("request correlation reaches compact response",fixed.requestId===p.requestId&&fixed.revision===p.navigationRevision);
 check("compact result contains no source or graph",!Object.hasOwn(fixed,"source")&&!Object.hasOwn(fixed,"graph"));
 check("decoded lease released on success",decoded===2&&released===2);
 const partial=await invoke(plan(receipt(1,"partial-source-candidate-not-complete")),forwarded);
 check("partial coverage rejected before decode",partial.status==="unavailable"&&partial.reason==="incomplete-coverage"&&decoded===2);
 const wrong=await invoke(plan(receipt(2)),forwarded);
 check("known key-to-receipt mismatch currently accepted with forwarding",wrong.status==="candidate");
 check("mismatch witness is genuinely a different physical tile",tileIdentity({dataset,revision,...grid,i:2,j:1})!==key);
 // Proposed independent negative control for the owning integration lane.
 const wrongPlan=plan(receipt(2));
 const rejectWrong=(req,s)=>{
   const r=wrongPlan.tiles[0].receipt;
   const actual=tileIdentity({dataset:r.dataset,revision:r.revision,...grid,i:r.tile_i,j:r.tile_j});
   return actual!==key?{status:"unavailable",reason:"receipt-key-mismatch"}:forwarded(req,s);
 };
 const denied=await invoke(wrongPlan,rejectWrong);
 check("canonical binding guard rejects wrong physical receipt",denied.status==="unavailable"&&denied.reason==="receipt-key-mismatch");
 const before=decoded;
 const aborted=await invoke(p,forwarded,{aborted:true});
 check("pre-aborted call never decodes",aborted.status==="unavailable"&&decoded===before);
 check("all synthetic decode leases released",decoded===released);
 return {classification:"synthetic cross-module characterization; defects intentionally reproduced; not CI or browser acceptance",results};
}
