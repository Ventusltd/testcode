// CC-001 / W20-A12. Independent synthetic junction-vs-bend controls.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {nextTurn} from '../satnav-composed-public-walk/compose.mjs';
import {junctionInstructions} from '../satnav-composed-public-walk/chatgpt-junction-proof.mjs';
import * as maths from '../satnav-composed-public-walk/vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
const pts=[[0,0],[0,.001],[.001,.001],[-.001,.001]];
function graph(choice){
  const edges=[{id:'ab',from:'a',to:'b'},{id:'ba',from:'b',to:'a'},{id:'bc',from:'b',to:'c'},{id:'cb',from:'c',to:'b'}];
  if(choice)edges.push({id:'bd',from:'b',to:'d'},{id:'db',from:'d',to:'b'});
  return {issues:[],edges,sourceVertices:new Map(pts.map(([lon,lat],i)=>['abcd'[i],{lon,lat}])),
    adj:new Map([... 'abcd'].map(id=>[id,edges.filter(e=>e.from===id)])),turnAllowed:()=>true};
}
for(const choice of [false,true])for(const reverse of [false,true]){
  const ids=reverse?['cb','ba']:['ab','bc'];
  const coords=reverse?pts.slice(0,3).reverse():pts.slice(0,3);
  const label=reverse?'Turn left':'Turn right';
  const name=(choice?'junction':'bend')+' '+label;
  test('PR49 reference: '+name,()=>{
    const result=junctionInstructions(graph(choice),ids,maths);
    assert.equal(result.status,'candidate');
    assert.deepEqual(result.maneuvers.map(x=>x.instruction),choice?[label]:[]);
    assert.equal(result.totalMm,222638);
  });
  test('runtime acceptance: '+name,()=>{
    const runtime=nextTurn(coords,0);
    if(choice)assert.equal(runtime.label,label);
    else assert.ok(!['Turn left','Turn right'].includes(runtime.label),'false junction instruction on degree-two bend: '+runtime.label);
  });
}
