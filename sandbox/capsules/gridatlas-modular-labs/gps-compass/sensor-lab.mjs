import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
const commit='1059f8ca9ecc36242c2f55e29cc3a3cca754d004';
const vendor='tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/';
const field='tools/satnav/field-reliability/state.mjs', compass=vendor+'nav/compass.mjs', geo=vendor+'vendor/grid-distance-maths/src/geodesy.mjs';
const pins={ [field]:[1326,'0d70ac32d93554d079d2fd50f6711d9a59137ba130c9b11f0d1249988bd90363'], [compass]:[1192,'a3ca2b0f47ea64e12f76f69c6f17083adeb3f0ae867333c764258009b22cc720'], [geo]:[16842,'69234c6996c547551237284f87f29d47f05e85916c463f91dc6928f34aaeede3'] };
const [mode,root]=process.argv.slice(2);
if(!root||!['--gridatlas','--quality-only-blobs'].includes(mode))throw Error('Usage: node sensor-lab.mjs --gridatlas PATH | --quality-only-blobs PATH');
const partial=mode==='--quality-only-blobs', temp=mkdtempSync(join(tmpdir(),'mod05-'));
const start=performance.now();let checks=0;const receipts=[];
function verify(path,data){const [size,sha]=pins[path];assert.equal(data.length,size,path+' byte count');assert.equal(createHash('sha256').update(data).digest('hex'),sha,path+' SHA256');}
function stage(path,data){const dest=join(temp,path);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,data);}
function equal(a,b){assert.deepEqual(a,b);checks++;}
function rejects(fn){assert.throws(fn);checks++;}
try{
 for(const path of Object.keys(pins)){
  if(partial&&path===geo)continue;
  const data=partial?readFileSync(join(root,path)):execFileSync('git',['-C',root,'show',commit+':'+path]);
  verify(path,data);const corrupt=Buffer.from(data);corrupt[0]^=1;rejects(()=>verify(path,corrupt));stage(path,data);receipts.push({path,bytes:data.length,sha256:pins[path][1]});
 }
 if(partial)stage(geo,"export function distanceKm(){throw Error('geodesy unavailable in quality-only mode')} export function initialBearingDeg(){throw Error('geodesy unavailable in quality-only mode')}");
 const {assessFieldState}=await import(pathToFileURL(join(temp,field)));
 const {fixQuality,guide}=await import(pathToFileURL(join(temp,compass)));
 const now=100000,fix={longitude:-0.12,latitude:51.5,accuracyM:5,timestampMs:now};
 const scenarios=[
 ['stationary',{},'usable',true,true],['stopped',{tracking:false},'stopped',false,false],['denied',{permissionDenied:true},'denied',false,false],['background',{hidden:true},'background',false,false],['missing',{fix:null},'missing',false,false],['resume old',{resumedAt:now,fix:{...fix,timestampMs:now-1}},'awaiting-resume-fix',false,false],['resume fresh',{resumedAt:now},'usable',true,true],['accuracy boundary',{fix:{...fix,accuracyM:30}},'usable',true,true],['poor',{fix:{...fix,accuracyM:30.01}},'poor',true,false],['age boundary',{fix:{...fix,timestampMs:now-10000}},'usable',true,true],['stale',{fix:{...fix,timestampMs:now-10001}},'stale',false,false],['future',{fix:{...fix,timestampMs:now+1}},'stale',false,false],['negative accuracy',{fix:{...fix,accuracyM:-1}},'invalid',false,false],['invalid latitude',{fix:{...fix,latitude:91}},'invalid',false,false],['NaN',{fix:{...fix,longitude:NaN}},'invalid',false,false],['offline unverified',{networkOnline:false},'usable',true,true,'offline-unverified'],['offline verified',{networkOnline:false,verifiedOfflineResources:true},'usable',true,true,'verified-cache'],['online cache claim',{networkOnline:true,verifiedOfflineResources:true},'usable',true,true,'not-verified']];
 for(const [name,patch,gpsState,showMeasuredFix,canGuide,mapAvailability='not-verified'] of scenarios){equal(assessFieldState({tracking:true,fix,now,...patch},fixQuality),{gpsState,showMeasuredFix,canGuide,mapAvailability});}
 rejects(()=>assessFieldState({now},null));rejects(()=>assessFieldState({now:NaN},fixQuality));
 // Deterministic replay: independently specified threshold oracle; no camera or subscription claim.
 for(let age=-1;age<=11000;age+=101)for(const accuracyM of [0,5,30,30.01,100]){
  const ageState=age<0||age>10000?'stale':accuracyM>30?'poor':'usable';
  equal(fixQuality({...fix,accuracyM,timestampMs:now-age},now),ageState);
 }
 equal(guide({...fix,accuracyM:31},{coordinates:[-0.12,51.51]},now),null);
 if(!partial){const g=guide(fix,{coordinates:[-0.12,51.51]},now);equal(g.kind,'straight_line');equal(g.accessStatus,'unverified');equal(g.bearingDeg,0);assert.ok(g.distanceM>1100&&g.distanceM<1120);checks++;equal(guide(fix,{coordinates:[fix.longitude,fix.latitude]},now).bearingDeg,null);}
 console.log(JSON.stringify({status:partial?'PARTIAL_QUALITY_PASS':'ISOLATED_PASS',commit,mode,node:process.version,source:receipts,checks,scenarioCount:scenarios.length,elapsedMs:+(performance.now()-start).toFixed(3),excluded:partial?['geodesy execution','camera','GPS subscription','browser','physical handset']:['camera','GPS subscription','browser','physical handset']},null,2));
}catch(error){console.error(JSON.stringify({status:'FAIL',commit,mode,checks,error:String(error)}));process.exitCode=1;}
finally{rmSync(temp,{recursive:true,force:true});}
