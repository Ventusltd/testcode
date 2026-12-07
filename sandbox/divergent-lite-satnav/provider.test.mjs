import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {webcrypto} from 'node:crypto';
const root=resolve(process.argv[2]??'site');
const module=await import(pathToFileURL(root+'/tools/satnav/regional/divergent-lite-provider.mjs'));
const maths=await import(pathToFileURL(root+'/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs'));
const dir=pathToFileURL(resolve(process.argv[3]??'site/tools/satnav/regional/divergent-road-data')+'/');
const fetcher=async u=>new Response(await readFile(u));
test('actual compiled graph routes archived public road nodes',async()=>{
 const m=JSON.parse(await readFile(new URL('manifest.json',dir),'utf8'));const all=new Map();
 for(const e of m.tiles){const t=JSON.parse(await readFile(new URL(e.file,dir),'utf8'));for(const n of t.nodes)all.set(n.id,n);}
 const a=all.get('12015298480'),b=all.get('12201361494');assert.ok(a&&b);
 const p=module.createLiteProvider({maths,fetcher,manifestURL:new URL('manifest.json',dir),subtle:webcrypto.subtle});
 const req={mode:'walking',objective:'shortest',origin:[a.lon,a.lat],target:[b.lon,b.lat],requestId:1,revision:1};
 const r=await p(req);assert.equal(r.eligible,true,r.reason);assert.ok(r.distanceMm>100000);assert.ok(r.geometry.coordinates.length>2);assert.equal(r.requestId,1);assert.ok(r.maneuvers.some(m=>m.instruction==='Turn left'));assert.ok(r.maneuvers.some(m=>m.instruction==='Turn right'));
 assert.equal((await p({...req,target:[0,0]})).terminal,true);
});
