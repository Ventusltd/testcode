// Independent synthetic output contract; no routing, GPS, geographic or production data.
export function checkResult(result, expected) {
  const errors = [];
  const check = (ok, key) => { if (!ok) errors.push(key); };
  if (!result || typeof result !== 'object') return ['result'];
  check(result.status === expected.status, 'status');
  if (expected.status === 'unavailable') {
    check(result.route == null, 'no-fallback-route');
    check(result.remainingM == null, 'no-false-distance');
    check(result.instruction == null, 'no-false-instruction');
    return errors;
  }
  check(result.source === 'mapped-fixture', 'source');
  check(result.revision === expected.revision, 'revision');
  check(Array.isArray(result.route) && JSON.stringify(result.route) === JSON.stringify(expected.route), 'route');
  check(Number.isFinite(result.remainingM) && Math.abs(result.remainingM - expected.remainingM) <= 0.01, 'remaining');
  check(result.instruction === expected.instruction, 'instruction');
  return errors;
}
