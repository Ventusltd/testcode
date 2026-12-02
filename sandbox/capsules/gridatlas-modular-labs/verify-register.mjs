// MOD-01 standalone offline verification; not registered as a production gate.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
function validate(r,m,n){
  const fail=(test,msg)=>{if(!test)throw Error(msg)};
  const unique=(a)=>new Set(a).size===a.length;
  const resolve=(base,p)=>{const s=base.split("/").slice(0,-1);for(const k of p.split("/")){if(k===".."){fail(s.length,"path escape");s.pop()}else if(k!=="."&&k!=="")s.push(k)}return s.join("/")};
  fail(/^[0-9a-f]{40}$/.test(r.source.commit),"invalid commit");
  fail(m.generation===r.source.generation&&n.generation===m.generation,"generation mismatch");
  fail(r.source.shell===resolve(r.source.current_manifest,m.shell.index),"shell mismatch");
  fail(m.cartridges.length===19&&r.cartridges.length===19&&m.cartridge_order.length===19,"cartridge count");
  fail(unique(m.cartridge_order)&&unique(m.cartridges.map(x=>x.id))&&unique(r.cartridges.map(x=>x.id)),"duplicate cartridge");
  fail(JSON.stringify(m.cartridge_order)===JSON.stringify(r.cartridges.map(x=>x.id))&&JSON.stringify(n.cartridge_order)===JSON.stringify(m.cartridge_order),"order mismatch");
  const pins=(a)=>{for(const x of a){fail(typeof x.path==="string"&&/^[0-9a-f]{64}$/.test(x.sha256)&&Number.isInteger(x.bytes)&&x.bytes>0,"invalid source pin")}};
  pins(r.cartridges);pins(r.runtime_pins);
  for(const [i,c] of r.cartridges.entries()){
    const a=m.cartridges.find(x=>x.id===c.id),b=n.cartridges.find(x=>x.id===c.id);
    fail(a&&b&&a.sha256===c.sha256&&b.sha256===c.sha256&&a.bytes===c.bytes&&b.bytes===c.bytes,"cartridge pin mismatch "+c.id);
    fail(resolve(r.source.current_manifest,a.path)===c.path,"cartridge path mismatch "+c.id);
    fail(a.slot===c.slot&&a.after===c.after&&a.replace_script===c.replace_script,"slot mismatch "+c.id);
    if(c.after)fail(r.cartridges.slice(0,i).some(x=>x.id===c.after),"predecessor order "+c.id);
  }
  fail(r.runtime_pins.length===12&&unique(r.runtime_pins.map(x=>x.path))&&JSON.stringify(r.runtime_pins)===JSON.stringify(m.runtime_dependency_pins)&&JSON.stringify(r.runtime_pins)===JSON.stringify(n.runtime_dependency_pins),"runtime pins mismatch");
  fail(r.declared_totals.cartridge_bytes===r.cartridges.reduce((s,x)=>s+x.bytes,0)&&r.declared_totals.runtime_pin_bytes===r.runtime_pins.reduce((s,x)=>s+x.bytes,0),"totals mismatch");
  fail(r.labs.length===12&&unique(r.labs.map(x=>x.id)),"laboratory count or duplication");
  for(const l of r.labs){
    fail(/^MOD-0[1-9]$/.test(l.owner)&&l.production_gate===false&&["planned","pilot-unexecuted"].includes(l.status),"invalid lab status or owner "+l.id);
    fail(l.cartridges.every(id=>r.cartridges.some(c=>c.id===id))&&l.runtime_candidates.every(p=>r.runtime_pins.some(x=>x.path===p)),"unresolved lab reference "+l.id);
    fail(l.inputs&&l.outputs&&l.acceptance&&l.simulation&&l.receipt_directory,"incomplete lab contract "+l.id);
  }
  fail(r.independent_qa.owner==="MOD-10"&&r.policy.default_runner_registration===false&&r.policy.automatic_publication===false&&r.policy.production_modifications===false&&r.policy.offline_first===true,"policy violation");
  return {cartridges:r.cartridges.length,runtime_pins:r.runtime_pins.length,labs:r.labs.length};
}
const register=JSON.parse(readFileSync(new URL('./laboratory-register.json',import.meta.url),'utf8'));
const repo=process.argv[2];
if(!repo) throw Error('Usage: node verify-register.mjs /path/to/gridatlas');
const read=p=>execFileSync('git',['-C',repo,'show',register.source.commit+':'+p],{maxBuffer:32*1024*1024});
const m=JSON.parse(read(register.source.current_manifest));
const n=JSON.parse(read(register.source.composition_manifest));
const counts=validate(register,m,n);
for(const pin of [...register.cartridges,...register.runtime_pins]){const b=read(pin.path);if(b.length!==pin.bytes||createHash('sha256').update(b).digest('hex')!==pin.sha256)throw Error('Source bytes mismatch: '+pin.path)}
console.log(JSON.stringify({result:'PASS',scope:'manifest metadata and 31 pinned Git blobs only; no browser or integrated acceptance',commit:register.source.commit,generation:register.source.generation,...counts}));
