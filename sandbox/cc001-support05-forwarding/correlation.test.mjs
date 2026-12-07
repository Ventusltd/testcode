// SUPPORT-05-INTERFACE: A05 -> coordinator request correlation.
// Synthetic public fixture, no geographic routing or browser.
// Run: A05_ROOT=/path/to/checkout GUIDANCE_ROOT=/path/to/checkout node --test correlation.test.mjs
// Pin both clean worktrees in CI before running; do not replace this with a mocked provider.
import {test} from "node:test";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {execFileSync} from "node:child_process";
const roots=[process.env.A05_ROOT,process.env.GUIDANCE_ROOT];
const pins=[process.env.A05_SHA??"abebf34670b555864a206679ab2ecc99720496b7",process.env.GUIDANCE_SHA??"d74e049e2b162f4363bf4284c7edafb50f48d5f5"];
for(const [i,root] of roots.entries()){
 assert.ok(root,"explicit checkout path required");
 assert.match(pins[i],/^[a-f0-9]{40}$/);
 assert.equal(execFileSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),pins[i]);
 assert.equal(execFileSync("git",["-C",root,"status","--porcelain"],{encoding:"utf8"}).trim(),"");
}
const {toNativeGuidance}=await import(pathToFileURL(resolve(roots[0],"integration/compact-route.mjs")).href);
const {createWalkingProvider}=await import(pathToFileURL(resolve(roots[1],"tools/cc001-guidance/native-guidance.mjs")).href);
const req={mode:"walking",objective:"shortest",origin:[0,51],target:[0.001,51],requestId:17,revision:4};
const candidate={status:"candidate",eligible:true,graphRevision:"fixture-r",requestId:17,revision:4,
 coverage:{complete:true,dataset:"fixture",revision:"fixture-r",required:["synthetic"],partial:[]},
 mode:"walking",objective:"shortest",geometry:{type:"LineString",coordinates:[req.origin,req.target]},
 distanceMm:70000,solverDistanceMm:70100,distanceBasis:"inherited-junction-geodesy",maneuvers:[]};
const provenance={verified:true,dataset:"fixture",revision:"fixture-r",required:["synthetic"],
 attribution:"OpenStreetMap contributors (synthetic fixture)",licence:"test-only"};
const cases=[["matching identity",{},true],["old request ID",{requestId:16},false],
 ["old revision",{revision:3},false],["missing request ID",{requestId:undefined},false],
 ["missing revision",{revision:undefined},false],["wrong mode",{mode:"driving"},false],
 ["wrong objective",{objective:"fastest"},false]];
for(const [name,mut,expected] of cases)test(name,async()=>{
 const mapped=toNativeGuidance({...candidate,...mut},provenance);
 const result=await createWalkingProvider({resolve:async()=>mapped})(req);
 assert.equal(result.eligible===true,expected);
 if(expected){assert.equal(result.requestId,req.requestId);assert.equal(result.revision,req.revision);}
});
