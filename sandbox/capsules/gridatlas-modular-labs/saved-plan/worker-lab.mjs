import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {performance} from 'node:perf_hooks';
const commit='1059f8ca9ecc36242c2f55e29cc3a3cca754d004';
const path='atlas/v/satnav-offline-plan-202611281315-worker.js';
const hash='6a66649accf5c142be78a31fb0cd736321be680a63521810b92af1f318a0f517';
const blob='61914d7185126cc32ed001e9af41b68ac08d5f3f';
const [mode,location,...extra]=process.argv.slice(2);
if (!['--gridatlas','--verified-blob'].includes(mode)||!location||extra.length) throw Error('Usage: node worker-lab.mjs --gridatlas ../gridatlas (or --verified-blob path)');
const source=mode==='--gridatlas'?execFileSync('git',['-C',location,'show',`${commit}:${path}`]):readFileSync(location);
function verify(bytes){
  assert.equal(bytes.length,1544);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
  assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),blob);
}
verify(source);
const start=performance.now();
const scope='https://fixture.invalid/gridatlas/atlas/v/202612020930/';
const cases=[];
async function test(name,fn){const t=performance.now();try{await fn();cases.push({name,result:'PASS',ms:+(performance.now()-t).toFixed(3)});}catch(e){cases.push({name,result:'FAIL',error:String(e),ms:+(performance.now()-t).toFixed(3)});}}
function fixture({status=200,offline=false,saved=false}={}){
  const handlers=new Map(), calls=[];
  const self={registration:{scope},addEventListener:(name,fn)=>{assert(!handlers.has(name));handlers.set(name,fn);},skipWaiting:async()=>calls.push('skipWaiting'),clients:{claim:async()=>calls.push('claim')}};
  const fetch=async(req,options)=>{calls.push(['fetch',req.url,options.cache]);if(offline)throw Error('offline');return new Response('live',{status});};
  const caches={match:async(key,options)=>{calls.push(['match',key,options.cacheName]);return saved?new Response('saved'):undefined;}};
  runInNewContext(source.toString('utf8'),{self,fetch,caches,URL,Response},{timeout:1000});
  return {calls,async lifecycle(name){let p;handlers.get(name)({waitUntil(v){p=v;}});assert(p);await p;},async request({url=scope,method='GET',mode='navigate'}={}){let p;handlers.get('fetch')({request:{url,method,mode},respondWith(v){assert(!p);p=v;}});return p?await p:null;}};
}
await test('tampered original rejected',()=>{const bad=Buffer.from(source);bad[0]^=1;assert.throws(()=>verify(bad));});
await test('worker lifecycle claims clients',async()=>{const f=fixture();await f.lifecycle('install');await f.lifecycle('activate');assert.deepEqual(f.calls,['skipWaiting','claim']);});
for(const [name,opts,req,expectedStatus,body,cache] of [
 ['live preferred over saved',{saved:true},{},200,'live',false],
 ['live index.html',{},{url:scope+'index.html'},200,'live',false],
 ['404 does not hide behind saved',{status:404,saved:true},{},404,'live',false],
 ['500 falls back to saved',{status:500,saved:true},{},200,'saved',true],
 ['500 without saved preserves response',{status:500},{},500,'live',true],
 ['offline saved recovery',{offline:true,saved:true},{},200,'saved',true],
 ['offline index.html recovery',{offline:true,saved:true},{url:scope+'index.html'},200,'saved',true],
 ['offline no saved plan',{offline:true},{},503,'This version has no saved field plan on this device.',true],
])await test(name,async()=>{const f=fixture(opts);const r=await f.request(req);assert(r);assert.equal(r.status,expectedStatus);assert.equal(await r.text(),body);assert.deepEqual(f.calls,[['fetch',req.url??scope,'no-store'],...(cache?[['match',scope+'__saved-field-plan__','ventus-satnav-offline-plans-v1']]:[])]);});
for(const [name,req] of [
 ['foreign origin ignored',{url:'https://other.invalid/gridatlas/atlas/v/202612020930/'}],
 ['other generation ignored',{url:scope.replace('202612020930','202612020205')}],
 ['map tile ignored',{url:scope+'tile.pbf'}],
 ['cached plan key not intercepted',{url:scope+'__saved-field-plan__'}],
 ['non-navigation ignored',{mode:'cors'}],
 ['non-GET ignored',{method:'POST'}],
])await test(name,async()=>{const f=fixture({offline:true,saved:true});assert.equal(await f.request(req),null);assert.deepEqual(f.calls,[]);});
const failed=cases.filter(c=>c.result!=='PASS').length;
console.log(JSON.stringify({commit,path,blob,sha256:hash,bytes:source.length,mode,node:process.version,environment:'Node VM; simulated service worker, fetch and CacheStorage; no network',passed:cases.length-failed,failed,durationMs:+(performance.now()-start).toFixed(3),cases},null,2));
if(failed)process.exitCode=1;
