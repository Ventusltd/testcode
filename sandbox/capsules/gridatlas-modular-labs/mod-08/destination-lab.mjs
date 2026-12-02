import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
const start=performance.now();
const commit='1059f8ca9ecc36242c2f55e29cc3a3cca754d004';
const path='atlas/modules/unified-destination-contract.mjs';
const sha='66884efa77ab4760d3ce0816fe6258ec36315da45da957195bc5d52799adfabd';
const blob='ba1cc05ae1b2bbd9e53881dabd504fe1c64e0183';
const [mode,location]=process.argv.slice(2);
if (!location || !['--gridatlas','--verified-blob'].includes(mode)) throw Error('Supply --gridatlas CLONE or --verified-blob FILE');
const git=(...args)=>execFileSync('git',['-C',location,...args]);
const bytes=mode==='--gridatlas'?git('show',commit+':'+path):readFileSync(location);
if(mode==='--gridatlas') {
 const m=JSON.parse(git('show',commit+':atlas/v/202612020930/current.json'));
 assert.equal(m.generation,'202612020930');
 const pins=m.runtime_dependency_pins.filter(p=>p.path===path);
 assert.equal(pins.length,1); assert.equal(pins[0].bytes,3335); assert.equal(pins[0].sha256,sha);
}
function verify(b){assert.equal(b.length,3335);assert.equal(createHash('sha256').update(b).digest('hex'),sha);assert.equal(createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'),blob);}
verify(bytes);
const {createDestinationGate,validDestinationCoordinate,validateDestinationLeg}=await import('data:text/javascript;base64,'+bytes.toString('base64'));
const results=[];
function test(name,fn){const t=performance.now();try{fn();results.push({name,status:'PASS',ms:performance.now()-t});}catch(e){results.push({name,status:'FAIL',error:String(e),ms:performance.now()-t});}}
const item=()=>({id:'synthetic:1',at:[-0.4,51.5],label:'Fixture',provider:'synthetic',precision:'point'});
function setup(){const g=createDestinationGate();const t=g.beginRequest(g.onInput(' fixture '));return [g,t,g.publish(t,[item()])[0]];}
const accept=()=>({ok:true});
test('corrupt blob rejected',()=>{const b=Buffer.from(bytes);b[0]^=1;assert.throws(()=>verify(b));});
test('identity, coordinate, metadata and immutability',()=>{const [g,t]=setup();const a=item();const h=g.publish(t,[a])[0];a.at[0]=99;assert.deepEqual(h.at,[-0.4,51.5]);assert.equal(h.id,a.id);assert.equal(h.provider,'synthetic');assert.equal(h.label,'Fixture');assert.equal(h.precision,'point');assert.ok(Object.isFrozen(h)&&Object.isFrozen(h.at));});
test('blank query and forged ticket rejected',()=>{const g=createDestinationGate();assert.equal(g.beginRequest(g.onInput(' ')),null);const t=g.onInput('a');assert.equal(g.beginRequest({...t}),null);});
test('late response after new query ignored',()=>{const [g,t,h]=setup();g.onInput('new');assert.equal(g.publish(t,[item()]),null);assert.equal(g.transfer(h,()=>assert.fail('stale callback')).reason,'stale-result');});
test('same query retry invalidates previous request',()=>{const g=createDestinationGate();const i=g.onInput('a');const t=g.beginRequest(i);const u=g.beginRequest(i);assert.equal(g.publish(t,[item()]),null);assert.equal(g.publish(u,[item()]).length,1);});
test('forged handle cannot commit',()=>{const [g,,h]=setup();assert.equal(g.transfer({...h},()=>assert.fail('forged callback')).ok,false);});
test('duplicate identity rejected',()=>{const [g,t]=setup();assert.throws(()=>g.publish(t,[item(),item()]),TypeError);});
test('malformed coordinate rejected',()=>{const [g,t]=setup();assert.throws(()=>g.publish(t,[{...item(),at:[181,0]}]),RangeError);});
test('rejected transfer permits retry',()=>{const [g,,h]=setup();assert.deepEqual(g.transfer(h,()=>({ok:false,reason:'busy'})),{ok:false,reason:'busy'});assert.deepEqual(g.transfer(h,accept),{ok:true});});
test('successful transfer invalidates handle and request',()=>{const [g,t,h]=setup();let count=0;assert.equal(g.transfer(h,x=>{assert.equal(x,h);count++;return accept();}).ok,true);assert.equal(g.transfer(h,()=>assert.fail('duplicate commit')).ok,false);assert.equal(g.publish(t,[item()]),null);assert.equal(count,1);});
test('async result rejected',()=>{const [g,,h]=setup();assert.throws(()=>g.transfer(h,async()=>accept()),TypeError);});
test('coordinate boundary and malformed cases',()=>{for(const a of [[180,90],[-180,-90],[0,0]])assert.equal(validDestinationCoordinate(a),true);for(const a of [[181,0],[0,91],[NaN,0],[Infinity,0],['0',0],[0,0,0],null])assert.equal(validDestinationCoordinate(a),false);});
test('2 km boundary and invalid distances',()=>{const a=[0,0],b=[0,0.01];for(const km of [0,1.999,2])assert.equal(validateDestinationLeg(a,b,()=>km).ok,true);assert.equal(validateDestinationLeg(a,b,()=>2.001).reason,'over-limit');for(const km of [-1,NaN,Infinity])assert.equal(validateDestinationLeg(a,b,()=>km).reason,'invalid-distance');assert.deepEqual(validateDestinationLeg(null,b,()=>assert.fail('unneeded distance')),{ok:true,km:null});assert.equal(validateDestinationLeg(a,[181,0],()=>assert.fail('invalid coordinate')).reason,'invalid-coordinate');});
// Deliberate contract-boundary probes: unsafe caller can mutate before rejection.
let state=0;const [g,,h]=setup();g.transfer(h,()=>{state++;return {ok:false};});const observations=[{name:'rejected callback can mutate external state',observed:state===1,classification:'caller atomicity obligation, not integrated defect'}];
const [j,t,k]=setup();try{j.publish(t,[{...item(),at:[181,0]}]);}catch{}observations.push({name:'old handle remains after malformed replacement',observed:j.transfer(k,accept).ok,classification:'needs product contract decision'});
console.log(JSON.stringify({commit,path,sha,blob,bytes:bytes.length,mode,node:process.version,scope:'isolated production module; synthetic controller and distance callbacks',results,observations,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,elapsed_ms:performance.now()-start,rss_bytes:process.memoryUsage().rss},null,2));
if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
