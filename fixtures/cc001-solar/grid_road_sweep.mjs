// Read-only 100-site coverage sweep. Does not certify road rendering or routing.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import proj4 from 'proj4';
import {openCc001Federation} from './tools/satnav/regional/cc001-federation-provider.mjs';
import {createCc001Projector} from './tools/satnav/regional/cc001-projector.mjs';
const [input,output]=process.argv.slice(2), cohort=JSON.parse(await readFile(input,'utf8'));
assert.equal(cohort.sites.length,cohort.ranked);
const manifest={url:'https://raw.githubusercontent.com/Ventusltd/data-federation-map-for-globalgrid2050-all-repos/71025d235b72c3382b08753cff373a7007263dc1/data/federation_map/datasets/cc001-roads/generation=a9e6816c7a20/manifest.json',bytes:65138,sha256:'f8f374d3c04bfa97b3b3f1c63522b36ea4579b08080da4ea920709d79c18b48e'};
const memo=new Map();
async function fetcher(url){
 if(!memo.has(url))memo.set(url,(async()=>{
  for(let i=0;i<3;i++){
   try{let r=await fetch(url,{signal:AbortSignal.timeout(12000)});if(r.ok)return await r.arrayBuffer();if(r.status<500&&r.status!==429)throw Error('permanent HTTP '+r.status);}
   catch(e){if(i===2||String(e).includes('permanent'))throw e;}
  }
  throw Error('column fetch failed');
 })());
 return new Response(await memo.get(url));
}
const proj=createCc001Projector(proj4);
const f=await openCc001Federation({manifest,fetcher});
const sweep=new Array(cohort.sites.length);
async function worker(workerId) {
 for(let i=workerId;i<cohort.sites.length;i+=4){
  const site=cohort.sites[i];
  if(site.position!=='verified-pipeline-input'){sweep[i]={...site,coverage:'no-coordinate'};continue;}
  const region=String(site.country??site.region??'').trim().toLowerCase();
  const crs=region==='northern ireland'?'EPSG:2157':'EPSG:27700';
  if(!['england','wales','scotland','northern ireland','great britain'].includes(region)){
    sweep[i]={...site,coverage:'unknown-projection'};continue;
  }
  const center=proj(crs,[site.longitude,site.latitude]).map(x=>Math.round(x*1000)/1000);
  try{
   const windows={};
   for(const radius of [100,200]){
    // Square envelopes intentionally over-approximate a circle; no geometry decoded.
    const p=await f.planWindow({crs,center,width:2*radius});
    windows[radius]={cells:p.cells.map(c=>[c.i,c.j]),wholeCellPayloadBytes:p.bytes,
      missing:p.missingCells.map(c=>[c.i,c.j]),quarantined:p.affectedCells.map(c=>[c.i,c.j])};
   }
   const w=windows[100];
   sweep[i]={...site,crs,center,windows,coverage:w.quarantined.length?'quarantined':w.missing.length?'missing':'indexed'};
  }catch(e){sweep[i]={...site,crs,coverage:'lookup-error',error:String(e)};}
 }
}
await Promise.all(Array.from({length:4},(_,i)=>worker(i)));
const summary={sourceRevision:cohort.sourceRevision,federation:f.generation,nominated:cohort.sites.length,
 indexed:sweep.filter(x=>x.coverage==='indexed').length,
 missing:sweep.filter(x=>x.coverage==='missing').length,quarantined:sweep.filter(x=>x.coverage==='quarantined').length,
 noCoordinate:sweep.filter(x=>x.coverage==='no-coordinate').length,
 unknownProjection:sweep.filter(x=>x.coverage==='unknown-projection').length,
 errors:sweep.filter(x=>x.coverage==='lookup-error').length,immutableResourcesRead:memo.size,
 note:'index-only; no road decode, view, browser or Drone acceptance'};
await writeFile(output,JSON.stringify({summary,sites:sweep},null,2)+'\n');
console.log(JSON.stringify(summary));
