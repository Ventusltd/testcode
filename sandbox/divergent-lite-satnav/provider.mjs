// Actual GridAtlas recovery-provider contract; no map, GPS watch or second UI.
import {buildRoutingGraph,routeCandidate} from '../../vedic/snapshot-routing.mjs';
import {junctionInstructions} from './junction-instructions.mjs';
const base=new URL('./divergent-road-data/',import.meta.url);
const inside=(p,b)=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3];
const point=n=>[n.lon,n.lat];
export function createLiteProvider({maths,fetcher=fetch,manifestURL=new URL('manifest.json',base),subtle=globalThis.crypto.subtle}={}){
 let manifest=null,cache=new Map(),retained=null;
 const fail=reason=>({terminal:true,reason});
 const read=async(url,signal)=>{const r=await fetcher(url,{signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('road data HTTP '+r.status);return r};
 const sha=async b=>Array.from(new Uint8Array(await subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 async function tile(e,signal){
   if(cache.has(e.sha256))return cache.get(e.sha256);
   if(!/^tile-[0-4]-[0-4]\.json$/.test(e.file)||!Number.isSafeInteger(e.bytes)||e.bytes<1||e.bytes>8388608||!/^[a-f0-9]{64}$/.test(e.sha256))throw Error('invalid tile receipt');
   const r=await read(new URL(e.file,manifestURL),signal);
   const reader=r.body.getReader();let size=0;const bytes=new Uint8Array(e.bytes);
   try{for(;;){const {done,value}=await reader.read();if(done)break;if(size+value.length>e.bytes)throw Error('tile size');bytes.set(value,size);size+=value.length;}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(size!==e.bytes||await sha(bytes)!==e.sha256)throw Error('tile integrity');
   const d=JSON.parse(new TextDecoder().decode(bytes));if(cache.size>=16)cache.delete(cache.keys().next().value);cache.set(e.sha256,d);return d;
 }
 return async req=>{
  try{
   const {origin,target,mode,objective,signal,requestId,revision}=req;
   if(mode!=='walking'||objective!=='shortest')return fail('walking only');
   manifest??=await (await read(manifestURL,signal)).json();
   const b=manifest.bbox;if(!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||manifest.grid!==5||manifest.tiles?.length!==25||!inside(origin,b)||!inside(target,b))return fail('outside London road coverage');
   const cell=p=>[Math.max(0,Math.min(4,Math.floor((p[0]-b[0])/(b[2]-b[0])*5))),Math.max(0,Math.min(4,Math.floor((p[1]-b[1])/(b[3]-b[1])*5)))];
   const a=cell(origin),z=cell(target),entries=manifest.tiles.filter(e=>e.i>=Math.min(a[0],z[0])-1&&e.i<=Math.max(a[0],z[0])+1&&e.j>=Math.min(a[1],z[1])-1&&e.j<=Math.max(a[1],z[1])+1);
   if(entries.length>16||entries.reduce((s,e)=>s+e.bytes,0)>24*1024*1024)return fail('route window exceeds local budget');
   const graphKey=entries.map(e=>e.sha256).join(':');
   let g=retained?.key===graphKey?retained.graph:null;
   if(!g){
   const merged={nodes:new Map(),ways:new Map(),relations:new Map()};
   for(const e of entries){if(signal?.aborted)return fail('cancelled');const d=await tile(e,signal);for(const k of Object.keys(merged))for(const x of d[k]){const old=merged[k].get(x.id);if(old&&JSON.stringify(old)!==JSON.stringify(x))throw Error('conflicting OSM identity');merged[k].set(x.id,x);}}
   g=buildRoutingGraph(Object.fromEntries(Object.entries(merged).map(([k,v])=>[k,[...v.values()]])),'walking');
   retained={key:graphKey,graph:g};
   }
   if(g.issues.length)return fail('unresolved topology');
   function snap(at){const hits=[];for(const id of g.active){const p=point(g.sourceVertices.get(id));if(!inside(p,b))continue;const d=maths.distanceKm(...at,...p)*1000;if(d<=10)hits.push({id,d});}hits.sort((a,b)=>a.d-b.d||a.id.localeCompare(b.id));return hits.length&&(!hits[1]||hits[1].d-hits[0].d>3)?hits[0].id:null;}
   const from=snap(origin),to=snap(target);if(!from||!to||from===to)return fail('ambiguous or identical road snap');
   const r=routeCandidate(g,from,to,'shortest',{maxStates:20000});if(r.status!=='candidate'||!r.edges.length||r.edges.length>2000)return fail(r.reason??'route unavailable');
   const byId=new Map(g.edges.map(e=>[e.id,e])),coordinates=[point(g.sourceVertices.get(from))];let at=from,last=null;
   for(const id of r.edges){const e=byId.get(id);if(!e||e.from!==at||(last&&!g.turnAllowed(last,id)))return fail('invalid chain');at=e.to;last=id;coordinates.push(point(g.sourceVertices.get(at)));}
   if(at!==to||coordinates.some(p=>!inside(p,b))||signal?.aborted)return fail('route exits coverage or cancelled');
   const turns=junctionInstructions(g,r.edges,maths);if(turns.status!=='candidate')return fail(turns.reason);
   return {eligible:true,mode,objective,requestId,revision,graphRevision:manifest.source_sha256,geometry:{type:'LineString',coordinates},maneuvers:turns.maneuvers,distanceMm:turns.totalMm,source:manifest.attribution,accessVerified:false,objectiveVerified:false,liveTraffic:false};
  }catch(e){return fail(String(e));}
 };
}
