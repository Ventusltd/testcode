// Synthetic provenance proof only; no network, maps, routing or product imports.
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export function admit(receipt, bytes) {
  if (!receipt || typeof receipt !== 'object' || !Buffer.isBuffer(bytes)) return false;
  if (receipt.schema !== 'synthetic-receipt.v1' || receipt.status !== 'success') return false;
  if (typeof receipt.revision !== 'string' || !/^[a-f0-9]{40}$/.test(receipt.revision)) return false;
  if (receipt.licence !== 'ODbL-1.0' || receipt.attribution !== 'OpenStreetMap contributors') return false;
  if (!Number.isSafeInteger(receipt.byteLength) || receipt.byteLength < 1 || receipt.byteLength !== bytes.length) return false;
  return typeof receipt.sha256 === 'string' && receipt.sha256 === digest(bytes);
}
const bytes = Buffer.from('fictional fixture\n');
const receipt = Object.freeze({schema:'synthetic-receipt.v1', status:'success', revision:'a'.repeat(40), licence:'ODbL-1.0', attribution:'OpenStreetMap contributors', byteLength:bytes.length, sha256:digest(bytes)});
test('matching receipt admits synthetic bytes only', () => assert.equal(admit(receipt, bytes), true));
for (const [name, patch] of Object.entries({
  'failed status':{status:'failure'}, 'skipped status':{status:'skipped'},
  'missing status':{status:undefined}, 'unknown schema':{schema:'v2'},
  'missing revision':{revision:undefined}, 'mutable revision':{revision:'main'},
  'missing licence':{licence:undefined}, 'missing attribution':{attribution:''},
  'wrong length':{byteLength:bytes.length+1}, 'fractional length':{byteLength:1.5},
  'NaN length':{byteLength:NaN}, 'wrong digest':{sha256:'0'.repeat(64)},
  'missing digest':{sha256:undefined}
})) test(name, () => assert.equal(admit({...receipt,...patch},bytes),false));
test('same-length corruption rejects', () => { const changed=Buffer.from(bytes); changed[0]^=1; assert.equal(admit(receipt,changed),false); });
test('truncation rejects', () => assert.equal(admit(receipt,bytes.subarray(1)),false));
test('null receipt rejects', () => assert.equal(admit(null,bytes),false));
test('non-buffer rejects', () => assert.equal(admit(receipt,bytes.toString()),false));
