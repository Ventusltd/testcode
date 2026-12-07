import assert from 'node:assert/strict';
import {coverageStatus} from './coverage.mjs';
let checks = 0;
const eq = (a,b) => {assert.deepEqual(a,b); checks++;};
const state = (required,available,pending=[],failed=[]) => coverageStatus({required,available,pending,failed});
eq(state(['a','b','c','d'],['a','b']),{state:'partial',required:4,present:2,missing:2,pending:0,failed:0});
eq(state(['a'],['a-old']).state,'unavailable');
eq(state(['a'],['a','cached-old']).state,'complete');
eq(state([],[]).state,'unavailable');
eq(state(['a','a'],[]).state,'invalid');
eq(state(['a'],['a'],['a']).state,'invalid');
eq(state(['a'],[],['a'],['a']).state,'invalid');
eq(state(['a'],null).state,'invalid');
eq(state([' a'],[]).state,'invalid');
eq(coverageStatus().state,'invalid');
eq(coverageStatus(null).state,'invalid');
eq(coverageStatus([]).state,'invalid');
// Enumerate every assignment of four mutually exclusive states to six identities.
const ids = ['a','b','c','d','e','f'];
for(let n=0;n<4**ids.length;n++) {
  const groups=[[],[],[],[]]; let x=n;
  for(const k of ids){groups[x%4].push(k);x=Math.floor(x/4);}
  const [have,wait,failed,missing]=groups;
  const expected=have.length===ids.length?'complete':wait.length?'loading':failed.length?'failed':have.length?'partial':'unavailable';
  eq(state(ids,have,wait,failed),{state:expected,required:6,present:have.length,missing:6-have.length,pending:wait.length,failed:failed.length});
  eq(state([...ids].reverse(),[...have].reverse(),wait,failed).state,expected);
}
console.log(`${checks} coverage assertions passed (synthetic identities only)`);
