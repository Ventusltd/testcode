// Regional shard transport. No map, DOM, routing provider, or national fallback.
import {createRegionalPool} from "./regional-core.mjs";

export async function readVerifiedShard(entry,{signal,fetcher=globalThis.fetch,subtle=globalThis.crypto?.subtle}={}){
  if(!Number.isSafeInteger(entry.bytes)||entry.bytes<1||!/^([0-9a-f]{64})$/.test(entry.sha256)||!subtle)throw Error("invalid shard manifest or digest runtime");
  if(signal?.aborted)throw Error("aborted");
  const response=await fetcher(entry.url,{signal,redirect:"error",credentials:"omit"});
  if(!response.ok||!response.body)throw Error("shard transport unavailable");
  const reader=response.body.getReader(); let completed=false;
  try{
    const bytes=new Uint8Array(entry.bytes);let offset=0;
    while(true){
      if(signal?.aborted)throw Error("aborted");
      const {done,value}=await reader.read();
      if(done){completed=true;break}
      if(!(value instanceof Uint8Array)||value.length>bytes.length-offset)throw Error("shard byte limit");
      bytes.set(value,offset);offset+=value.length;
    }
    if(signal?.aborted||offset!==bytes.length)throw Error("stale or truncated shard");
    const digest=new Uint8Array(await subtle.digest("SHA-256",bytes));
    if(signal?.aborted)throw Error("aborted");
    if(Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")!==entry.sha256)throw Error("shard digest mismatch");
    return bytes;
  }finally{
    try{if(!completed)await reader.cancel()}finally{reader.releaseLock()}
  }
}

// Scope: raw byte residency only. Browser/decoder/GPU allocations are not measured by this ledger.
// The caller must use trusted, immutable manifests and an authorised geographically partitioned endpoint.
export function createShardSession({maxBytes,maxEntries=64,maxConcurrent=2,fetcher,subtle}={}){
  const pool=createRegionalPool({maxBytes,maxEntries,maxConcurrent});
  let desired=new Map(),closed=false;const residents=new Map(),active=new Map(),failed=new Map();
  const drop=key=>residents.delete(key);
  function syncDesired(){
    const {cancel,evicted}=pool.setDesired([...desired.values()].filter(e=>!failed.has(e.key)).map(({key,peakBytes})=>({key,peakBytes})));
    for(const key of evicted)drop(key);
    for(const token of cancel)active.get(token)?.controller.abort();
  }
  function pump(){
    if(closed)return;
    syncDesired();
    const {started,evicted}=pool.admit();
    for(const key of evicted)drop(key); // release raw reference before starting replacement work
    for(const job of started){
      const controller=new AbortController(),entry=desired.get(job.key);
      const record={controller,promise:null};active.set(job.token,record);
      record.promise=(async()=>{
        let data=null,error=null;
        try{data=await readVerifiedShard(entry,{signal:controller.signal,fetcher,subtle})}
        catch(e){error=String(e)}
        const settled=pool.settle(job.token,{bytes:data?.byteLength??0,ok:!!data&&!closed&&!controller.signal.aborted});
        if(settled.accepted&&!closed)residents.set(job.key,data);
        if(error&&!controller.signal.aborted&&!closed&&desired.has(job.key))failed.set(job.key,error);
        active.delete(job.token);
        if(!closed)pump();
      })();
    }
  }
  function setDesired(entries){
    if(closed)throw Error("session closed");
    if(!Array.isArray(entries)||entries.length>maxEntries)throw Error("too many desired shards");
    const next=new Map();
    for(const x of entries){
      if(typeof x?.key!=="string"||!x.key||[...next.keys()].some(k=>JSON.parse(k)[0]===x.key)||typeof x.url!=="string"||!Number.isSafeInteger(x.bytes)||x.bytes<1||!/^([0-9a-f]{64})$/.test(x.sha256))throw Error("invalid manifest entry");
      const url=new URL(x.url);if(url.protocol!=="https:"||url.username||url.password)throw Error("HTTPS shard URL required");
      // Estimate raw buffer + digest/transport overhead; not a hard browser process limit.
      const peakBytes=x.bytes*3+65536;
      if(!Number.isSafeInteger(peakBytes)||peakBytes>maxBytes)throw Error("shard exceeds admission budget");
      // Identity includes immutable content digest; URL rotation cannot substitute a different payload.
      const key=JSON.stringify([x.key,x.sha256,x.bytes]);
      if(next.has(key))throw Error("duplicate immutable shard");
      next.set(key,{...x,key,peakBytes});
    }
    desired=next;failed.clear();pump();
  }
  function borrow(key,fn){
    if(closed||typeof fn!=="function")throw Error("unavailable session");
    const k=[...desired.keys()].find(k=>desired.get(k).key===k&&JSON.parse(k)[0]===key);
    if(!k||!residents.has(k))return false;
    // Synchronous borrower contract: do not retain or mutate buffer; no physical GC guarantee.
    const result=fn(residents.get(k));
    if(result&&typeof result.then==="function")throw Error("async borrow prohibited");
    return true;
  }
  async function idle(){while(active.size)await Promise.all([...active.values()].map(x=>x.promise));return snapshot()}
  function snapshot(){return {...pool.snapshot(),rawOwnedBytes:[...residents.values()].reduce((n,b)=>n+b.byteLength,0),desired:desired.size,failed:[...failed.entries()],closed}}
  async function close(){
    closed=true;desired.clear();pool.clear();for(const x of active.values())x.controller.abort();
    residents.clear();failed.clear();await idle();
    // Pool metadata is intentionally not reused after terminal close.
    return snapshot();
  }
  return {setDesired,borrow,idle,snapshot,close};
}
