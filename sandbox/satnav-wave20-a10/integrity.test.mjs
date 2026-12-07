import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,webcrypto} from 'node:crypto';
import {readVerifiedShard} from '../satnav-composed-public-walk/vendor/tools/vedic/regional-io.mjs';
const payload=Buffer.from('{"nodes":[],"ways":[],"relations":[]}');
const sha=b=>createHash('sha256').update(b).digest('hex');
const entry=Object.freeze({url:'https://example.invalid/immutable/'+sha(payload),bytes:payload.length,sha256:sha(payload)});
const opts={subtle:webcrypto.subtle};
function transport(chunks,{ok=true,onRead=()=>{}}={}){
 let cancelled=0,released=0,i=0,calls=0;
 const reader={async read(){onRead(i);return i<chunks.length?{done:false,value:chunks[i++]}:{done:true}},async cancel(){cancelled++},releaseLock(){released++}};
 return {stats:()=>({cancelled,released,calls}),fetcher:async(url,options)=>{calls++;assert.equal(url,entry.url);assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');return {ok,body:{getReader:()=>reader}}}};
}
async function reject(chunks,pattern,expectedCancel){
 const t=transport(chunks);await assert.rejects(readVerifiedShard(entry,{...opts,fetcher:t.fetcher}),pattern);
 assert.deepEqual(t.stats(),{cancelled:expectedCancel,released:1,calls:1});
}
test('valid payload across arbitrary chunk boundaries',async()=>{
 for(let split=0;split<=payload.length;split++){
  const t=transport([payload.subarray(0,split),payload.subarray(split)]);
  assert.deepEqual(Buffer.from(await readVerifiedShard(entry,{...opts,fetcher:t.fetcher})),payload);
  assert.deepEqual(t.stats(),{cancelled:0,released:1,calls:1});
 }
});
test('every single-byte mutation fails immutable digest',async()=>{
 for(let i=0;i<payload.length;i++){const mutated=Buffer.from(payload);mutated[i]^=1;await reject([mutated],/digest mismatch/,0)}
});
test('every truncated prefix rejected',async()=>{
 for(let i=0;i<payload.length;i++)await reject([payload.subarray(0,i)],/truncated shard/,0);
});
test('oversize in same chunk or subsequent chunk cancels reader',async()=>{
 await reject([Buffer.concat([payload,Buffer.from('x')])],/byte limit/,1);
 await reject([payload,Buffer.from('x')],/byte limit/,1);
});
test('non-byte stream chunk cancels reader',()=>reject(['bad'],/byte limit/,1));
test('invalid manifest rejected before network',async()=>{
 const t=transport([payload]);
 for(const patch of [{bytes:0},{bytes:-1},{bytes:1.2},{bytes:Infinity},{sha256:'0'.repeat(63)},{sha256:entry.sha256.toUpperCase()}])await assert.rejects(readVerifiedShard({...entry,...patch},{...opts,fetcher:t.fetcher}),/invalid shard manifest/);
 assert.equal(t.stats().calls,0);
});
test('pre-aborted requests never fetch',async()=>{
 const c=new AbortController();c.abort();const t=transport([payload]);
 await assert.rejects(readVerifiedShard(entry,{...opts,fetcher:t.fetcher,signal:c.signal}),/aborted/);assert.equal(t.stats().calls,0);
});
test('abort during read cancels stream before return',async()=>{
 const c=new AbortController();const t=transport([payload],{onRead:()=>c.abort()});
 await assert.rejects(readVerifiedShard(entry,{...opts,fetcher:t.fetcher,signal:c.signal}),/aborted/);
 assert.deepEqual(t.stats(),{cancelled:1,released:1,calls:1});
});
test('abort during digest never returns verified bytes',async()=>{
 const c=new AbortController();const t=transport([payload]);
 const subtle={async digest(...args){const d=await webcrypto.subtle.digest(...args);c.abort();return d}};
 await assert.rejects(readVerifiedShard(entry,{subtle,fetcher:t.fetcher,signal:c.signal}),/aborted/);
 assert.deepEqual(t.stats(),{cancelled:0,released:1,calls:1});
});
test('transport failure or missing body fails closed',async()=>{
 const t=transport([payload],{ok:false});await assert.rejects(readVerifiedShard(entry,{...opts,fetcher:t.fetcher}),/transport unavailable/);
 await assert.rejects(readVerifiedShard(entry,{...opts,fetcher:async()=>({ok:true,body:null})}),/transport unavailable/);
});
