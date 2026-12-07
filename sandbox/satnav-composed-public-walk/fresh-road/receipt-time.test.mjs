import assert from 'node:assert/strict';
import {test} from 'node:test';
import {verifyFreshness,makeFreshProof,verifyReplayProof} from './receipt-time.mjs';
const receipt={acquired_utc:'2026-12-07T16:27:58.604Z'};
const t=Date.parse(receipt.acquired_utc);
const ctx={runId:'42',runAttempt:'1',receiptSha256:'a'.repeat(64)};
test('strict hour boundary, future and invalid timestamps',()=>{
  assert.equal(verifyFreshness(receipt.acquired_utc,t),0);
  assert.equal(verifyFreshness(receipt.acquired_utc,t+3599999),3599999);
  for(const n of [t-1,t+3600000,t+3793315,NaN]) assert.throws(()=>verifyFreshness(receipt.acquired_utc,n));
  assert.throws(()=>verifyFreshness('invalid',t));
});
test('same-attempt replay retains original verified time, not a new freshness claim',()=>{
  const p=makeFreshProof(receipt,ctx,t+1000);
  assert.equal(verifyReplayProof(receipt,p,ctx,t+7200000),1000);
  for(const change of [{runId:'43'},{runAttempt:'2'},{receiptSha256:'b'.repeat(64)}]) assert.throws(()=>verifyReplayProof(receipt,p,{...ctx,...change},t+7200000));
  assert.throws(()=>verifyReplayProof(receipt,{...p,ageMs:0},ctx,t+7200000));
  assert.throws(()=>verifyReplayProof(receipt,{...p,verifiedMs:t+3600000,ageMs:3600000},ctx,t+7200000));
  assert.throws(()=>verifyReplayProof(receipt,p,ctx,t));
  assert.throws(()=>makeFreshProof(receipt,ctx,t+3600000));
});
