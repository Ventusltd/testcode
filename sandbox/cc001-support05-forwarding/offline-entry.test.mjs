// Turn 4: characterize existing offline-plan worker, not full offline app readiness.
// No network, real routes, GPS or browser. Run on clean pinned GridAtlas checkout.
// GRIDATLAS_ROOT=/path/to/checkout node --test offline-entry.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {execFileSync} from "node:child_process";
async function characterize(source,URLType=URL){
 const entry="https://example.invalid/atlas/v/satnav-fixture/", checks=[];
 function check(name,actual,expected){checks.push({name,actual,expected,pass:JSON.stringify(actual)===JSON.stringify(expected)});}
 function setup({onlineStatus=200,offline=false,saved=true}={}){
  const events={},calls=[];
  const scope={registration:{scope:entry},addEventListener:(name,fn)=>events[name]=fn};
  const fetcher=async(req,opts)=>{calls.push(["fetch",opts.cache]);if(offline)throw Error("offline");return {status:onlineStatus,kind:"online-loader"};};
  const caches={match:async(key,opts)=>{calls.push(["cache",key,opts.cacheName]);return saved?{status:200,kind:"saved-plan"}:undefined;}};
  class FixtureResponse{constructor(body,options){this.status=options.status;this.kind="unavailable";}}
  new Function("self","fetch","caches","Response","URL",source)(scope,fetcher,caches,FixtureResponse,URLType);
  async function request(url=entry,mode="navigate",method="GET"){
   let result;events.fetch({request:{url,mode,method},respondWith:p=>result=p});
   const response=await result;return response?[response.status,response.kind]:null;
  }
  return {request,calls};
 }
 let h=setup();
 check("online entry returns online loader",await h.request(),[200,"online-loader"]);
 check("online entry never reads saved plan",h.calls,[["fetch","no-store"]]);
 h=setup({offline:true});
 check("offline entry returns explicitly saved plan",await h.request(),[200,"saved-plan"]);
 check("offline cache key is per version",h.calls,[["fetch","no-store"],["cache",entry+"__saved-field-plan__","ventus-satnav-offline-plans-v1"]]);
 h=setup({offline:true,saved:false});
 check("offline without saved plan returns unavailable",await h.request(),[503,"unavailable"]);
 h=setup({onlineStatus:503});
 check("origin 503 falls back to saved plan",await h.request(),[200,"saved-plan"]);
 h=setup({onlineStatus:404});
 check("origin 404 remains 404",await h.request(),[404,"online-loader"]);
 h=setup({offline:true});
 check("index alias can reopen saved plan",await h.request(entry+"index.html"),[200,"saved-plan"]);
 h=setup({offline:true});
 check("subresource not intercepted",await h.request(entry+"app.js","cors"),null);
 check("other version not intercepted",await h.request("https://example.invalid/atlas/v/satnav-other/"),null);
 check("cross-origin entry not intercepted",await h.request("https://other.invalid/atlas/v/satnav-fixture/"),null);
 check("non-GET not intercepted",await h.request(entry,"navigate","POST"),null);
 check("ignored requests did not read cache/network",h.calls,[]);
 return {passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length,checks};
}
test("existing versioned saved-plan worker contract",async()=>{
 const root=process.env.GRIDATLAS_ROOT;
 const pin=process.env.GRIDATLAS_SHA??"6b9a336e832034781ac4593e4f368c4e603db7ec";
 assert.ok(root);assert.match(pin,/^[a-f0-9]{40}$/);
 assert.equal(execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),pin);
 assert.equal(execFileSync("git",["-C",root,"status","--porcelain"],{encoding:"utf8"}).trim(),"");
 const report=await characterize(readFileSync(resolve(root,"atlas/v/satnav-offline-plan-202611281315-worker.js"),"utf8"));
 assert.equal(report.failed,0,JSON.stringify(report));
 console.log(JSON.stringify(report));
});
