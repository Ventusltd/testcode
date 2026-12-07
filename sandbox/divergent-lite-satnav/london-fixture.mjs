import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {webcrypto} from 'node:crypto';
const root=resolve(process.argv[2]??'site'),dir=pathToFileURL(root+'/tools/satnav/regional/divergent-road-data/');
const {createLiteProvider}=await import(pathToFileURL(root+'/tools/satnav/regional/divergent-lite-provider.mjs'));
const maths=await import(pathToFileURL(root+'/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs'));
const manifest=JSON.parse(await readFile(new URL('manifest.json',dir),'utf8'));
const e=manifest.tiles.find(x=>x.i===2&&x.j===2), data=JSON.parse(await readFile(new URL(e.file,dir),'utf8'));
const nodes=new Map(data.nodes.map(n=>[n.id,n]));const ids=[...new Set(data.ways.filter(w=>['residential','footway','pedestrian','tertiary','unclassified'].includes(w.tags.highway)&&!w.tags.access&&!w.tags.foot).flatMap(w=>w.nodes))];
const b=manifest.bbox,center=[(b[0]+b[2])/2,(b[1]+b[3])/2];
const p=id=>{const n=nodes.get(id);return [n.lon,n.lat]};
const pool=ids.filter(id=>maths.distanceKm(...p(id),...center)<.8).sort((a,b)=>maths.distanceKm(...p(a),...center)-maths.distanceKm(...p(b),...center));
const provider=createLiteProvider({maths,fetcher:async u=>new Response(await readFile(u)),manifestURL:new URL('manifest.json',dir),subtle:webcrypto.subtle});
let tries=0,chosen=null;
for(const a of pool.filter((_,i)=>i%Math.max(1,Math.floor(pool.length/15))===0)){
 const targets=pool.filter(id=>{const d=maths.distanceKm(...p(a),...p(id));return d>=.25&&d<=.65});
 for(const z of targets.filter((_,i)=>i%Math.max(1,Math.floor(targets.length/4))===0).slice(0,4)){
  const r=await provider({mode:'walking',objective:'shortest',origin:p(a),target:p(z),requestId:++tries,revision:1});
  if(r.eligible&&r.distanceMm>=250000&&r.distanceMm<=1500000&&r.maneuvers.some(m=>m.instruction==='Turn left')&&r.maneuvers.some(m=>m.instruction==='Turn right')){chosen={origin:p(a),target:p(z),route:r};break;}
 }
 if(chosen)break;
}
if(!chosen)throw Error('No actual London left/right fixture found in '+tries+' attempts');
await writeFile(process.argv[3]??'/tmp/lite-london-route.json',JSON.stringify(chosen));
console.log(JSON.stringify({tries,distanceM:chosen.route.distanceMm/1000,turns:chosen.route.maneuvers.map(m=>m.instruction)}));
