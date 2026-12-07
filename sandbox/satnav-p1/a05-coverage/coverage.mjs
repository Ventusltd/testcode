// Generic synthetic data-availability contract, independent of any map or controller.
// Required and available identities must be exact immutable content identities.
export function coverageStatus(input = {}) {
  function keys(items) {
    if (!Array.isArray(items) || items.some(k => typeof k !== 'string' || !k || k.trim() !== k) || new Set(items).size !== items.length) throw new TypeError('invalid identities');
    return new Set(items);
  }
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('invalid input');
    const {required, available, pending = [], failed = []} = input;
    const need = keys(required), have = keys(available), wait = keys(pending), errors = keys(failed);
    if (!need.size) return {state:'unavailable', required:0, present:0, missing:0, pending:0, failed:0};
    for (const k of need) if (Number(have.has(k)) + Number(wait.has(k)) + Number(errors.has(k)) > 1) throw new TypeError('contradictory identity state');
    const count = set => [...need].filter(k => set.has(k)).length;
    const present = count(have), inFlight = count(wait), failure = count(errors), missing = need.size - present;
    const state = missing === 0 ? 'complete' : inFlight ? 'loading' : failure ? 'failed' : present ? 'partial' : 'unavailable';
    return {state, required:need.size, present, missing, pending:inFlight, failed:failure};
  } catch {
    return {state:'invalid', required:null, present:null, missing:null, pending:null, failed:null};
  }
}
