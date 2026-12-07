import assert from 'node:assert/strict';

const hourMs = 3600000;
export function verifyFreshness(acquiredUtc, verifiedMs) {
  const acquiredMs = Date.parse(acquiredUtc);
  const ageMs = verifiedMs - acquiredMs;
  assert.ok(Number.isFinite(acquiredMs) && Number.isSafeInteger(verifiedMs) && ageMs >= 0 && ageMs < hourMs,
    `acquisition freshness failed: acquired=${acquiredUtc} verifiedMs=${verifiedMs} ageMs=${ageMs}`);
  return ageMs;
}
function identity(context) {
  const {runId, runAttempt, receiptSha256} = context;
  assert.match(runId, /^[1-9]\d*$/);
  assert.match(runAttempt, /^[1-9]\d*$/);
  assert.match(receiptSha256, /^[0-9a-f]{64}$/);
  return {runId, runAttempt, receiptSha256};
}
export function makeFreshProof(receipt, context, nowMs) {
  const ageMs = verifyFreshness(receipt.acquired_utc, nowMs);
  return {version:1, ...identity(context), verifiedMs:nowMs, ageMs};
}
export function verifyReplayProof(receipt, proof, context, nowMs) {
  assert.equal(proof.version, 1);
  for (const [key,value] of Object.entries(identity(context))) assert.equal(proof[key], value, `proof ${key} mismatch; rerun all jobs to acquire fresh data`);
  assert.ok(Number.isSafeInteger(nowMs) && proof.verifiedMs <= nowMs, 'verification timestamp is in the future');
  const ageMs = verifyFreshness(receipt.acquired_utc, proof.verifiedMs);
  assert.equal(proof.ageMs, ageMs);
  return ageMs;
}
